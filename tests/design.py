import csv
from io import StringIO
from itertools import product
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

from diode import OPTIONS
from reference import close, invoke, spice
from transistor import example


def divider(supply, upper, lower):
    load = 1 / (1 / lower + 1 / 100000)
    current = supply / (upper + load)
    return current * load, current


def lowpass(resistor, capacitor):
    return tuple(1 / math.hypot(1, math.tau * frequency * resistor * capacitor)
                 for frequency in [200, 1000, 5000])


def amplifier(gain, collector):
    circuit = example("preamp").replace("BF=150", f"BF={gain}").replace("3.3k", str(collector))
    circuit += "\n" + OPTIONS
    [dc] = spice(circuit, "op", ["v(collector)"])
    lo, _, hi = spice(circuit, "ac lin 3 50 1000", ["v(out)"])
    assert lo[0] == 50 and hi[0] == 1000
    return dc[1], abs(complex(*hi[1:])), abs(complex(*lo[1:]))


def expected(nominal, tolerances, goals, measure):
    readings = []
    for factors in [(0,) * len(nominal), *product((-1, 1), repeat=len(nominal))]:
        parts = [value * (1 + sign * width)
                 for value, sign, width in zip(nominal, factors, tolerances, strict=True)]
        values = measure(*parts)
        score = max(abs(2 * value - lo - hi) / (hi - lo)
                    for value, (lo, hi) in zip(values, goals, strict=True))
        readings.append((score, parts, values))
    return readings


def near(value, expected, tolerance):
    close(value, expected, "design", rel=tolerance, absolute=1e-14)


def vector(printed, expected, tolerance):
    for value, reference in zip(printed, expected, strict=True):
        near(value, reference, tolerance)


def check(name, bins, fixed, widths, goals, measure, tolerance=2e-12):
    args = ["design", f"examples/{name}.cir", f"examples/{name}.design"]
    data = json.loads(invoke(*args, "--top", "100", "--json"))
    rows = data["results"]
    assert data["combinations"] == len(rows) == math.prod(map(len, bins))
    assert data["corners_per_combination"] == 2 ** len(widths)
    assert len(data["varied"]) == len(fixed) + len(bins) == len(widths)
    vector(data["fractions"], widths[len(fixed):], 1e-14)
    for goal, (lo, hi) in zip(data["goals"], goals, strict=True):
        vector([goal["low"], goal["high"]], [lo, hi], 1e-14)
    reference = {parts: expected(fixed + parts, widths, goals, measure) for parts in product(*bins)}
    scores = []
    csv_rows = list(csv.reader(StringIO(invoke(*args, "--top", "100", "--csv"))))
    assert len(set(csv_rows[0])) == 4 + len(bins) + 3 * len(goals)
    passed = 0
    for rank, (item, csv_row) in enumerate(zip(rows, csv_rows[1:], strict=True), 1):
        chosen = tuple(min(choices, key=lambda x: abs(x - value))
                       for choices, value in zip(bins, item["values"], strict=True))
        vector(item["values"], chosen, tolerance)
        trials = reference.pop(chosen)
        columns = list(zip(*(values for _, _, values in trials), strict=True))
        vector(item["nominal"], trials[0][2], tolerance)
        vector(item["minimum"], map(min, columns), tolerance)
        vector(item["maximum"], map(max, columns), tolerance)
        worst = max(score for score, _, _ in trials)
        near(item["score"], worst, tolerance * 100)
        near(item["nominal_score"], trials[0][0], tolerance * 100)
        assert item["passed"] == (worst <= 1)
        passed += int(worst <= 1)
        point = item["limiting"]
        index = point["goal"]
        matches = [(score, values) for score, parts, values in trials
                   if all(math.isclose(x, y, rel_tol=1e-14)
                          for x, y in zip(point["settings"], parts, strict=True))]
        [(score, values)] = matches
        near(score, worst, tolerance * 100)
        near(point["reading"], values[index], tolerance)
        assert 0 <= point["corner"] <= data["corners_per_combination"]
        assert bool(point["corner"]) == (trials[0][2] != values)
        scores.append(worst)
        row = [rank, int(item["passed"]), item["score"], item["nominal_score"], *item["values"]]
        for triple in zip(item["nominal"], item["minimum"], item["maximum"], strict=True):
            row.extend(triple)
        assert list(map(float, csv_row)) == row
    assert not reference
    assert data["passed"] == passed
    vector(scores, sorted(scores), tolerance * 100)
    short = json.loads(invoke(*args, "--json", "--top", "2"))
    assert short["results"] == rows[:2] and short["passed"] == passed
    print(f"{name} matched {len(rows)} choices and {len(rows) * (1 + 2 ** len(widths))} operating cases, "
          f"{passed} pass")


def negative_cases(path):
    args = ["design", "examples/bias.cir", path]
    path.write_text("stock Rlower 1% E6 10k 33k\ndc v(tap) 10V 20V\n")
    assert "No combination" in invoke(*args)
    assert json.loads(invoke(*args, "--json"))["passed"] == 0
    for bad in ["stock Rlower 10% list 10k 10000", "vary Rupper 5%",
                "dc i(rupper) 0 2V", "dc v(tap) 2 1", "ac 0 v(tap) 1 2"]:
        path.write_text("stock Rupper 1% E12 6k 33k\n" + bad + "\ndc v(rail) 1 5\n")
        assert "line 2" in invoke(*args, fail=True)
    path.write_text("stock Rlower 1% E6 10k 33k\nac 100 v(tap) 0.1 2\n")
    message = invoke(*args, fail=True)
    assert "combination 1" in message and "nominal" in message and "AC excitation" in message


def main():
    e24 = [6800, 7500, 8200, 9100, 10000, 11000, 12000, 13000, 15000]
    check("bias", [e24, e24 + [16000, 18000]], (3.3,), [.01, .01, .01],
          [(1.56, 1.74), (80e-6, 240e-6)], divider)
    check("lowpass", [[1000, 1200, 1500, 1800, 2200, 2700, 3300],
                      [47e-9, 68e-9, 82e-9, 100e-9, 150e-9]], (), [.01, .05],
          [(.955, 1.015), (.66, .75), (.14, .25)], lowpass)
    check("preamp", [[2700, 3300, 3900]], (150,), [.20, .01],
          [(2.2, 3.0), (3.7, 4.3), (3.5, 4.1)], amplifier, 4e-6)
    with TemporaryDirectory() as work:
        negative_cases(Path(work, "test.design"))


if __name__ == "__main__":
    main()
