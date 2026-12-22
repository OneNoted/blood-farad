import argparse
import csv
import io
import itertools
import json
import math
import statistics

from diode import OPTIONS
from reference import close, invoke, spice


def rows_for(*args):
    rows = csv.reader(io.StringIO(invoke(*args, "--csv")))
    return next(rows), [list(map(float, row)) for row in rows]


def compare_summary(data, rows, check_limits):
    values = [row[-2] if check_limits else row[-1] for row in rows]
    assert data["count"] == len(rows)
    if check_limits:
        assert data["passed"] == sum(row[-1] for row in rows)
    else:
        assert data["passed"] is None
    samples = statistics.quantiles(values, n=20, method="inclusive")
    for key, actual in [("p05", samples[0]), ("median", statistics.median(values)), ("p95", samples[-1]),
                        ("mean", statistics.mean(values)), ("deviation", statistics.pstdev(values))]:
        close(data["summary"][key], actual, key, absolute=1e-14)
    for endpoint, fn in [("minimum", min), ("maximum", max)]:
        item = data[endpoint]
        index = values.index(fn(values))
        assert item["trial"] == index + 1 and item["value"] == values[index]
        width = len(data["parameters"])
        assert item["settings"] == rows[index][1:1+width]


def check_bridge(matched, count, seed):
    spec = "examples/matched.tol" if matched else "examples/bridge.tol"
    args = ["tolerance", "examples/thermistor.cir", spec, "v(sense,ref)", "--min", "120mV", "--max", "180mV"]
    if count:
        args += ["--samples", str(count), "--seed", str(seed)]
    header, rows = rows_for(*args)
    expected_columns = ["rbias [ohm]", "rprobe [ohm]", "rtop [ohm]", "rbottom [ohm]", "vrail [V]"]
    assert header == ["trial", *expected_columns, "v(sense,ref) [V]", "pass"]
    data = json.loads(invoke(*args, "--json"))
    compare_summary(data, rows, True)
    assert data["method"] == ("uniform" if count else "corners")
    assert data["seed"] == (seed if count else None)
    if count:
        rng = seed
        assert len(rows) == count
    else:
        expected = set(itertools.product([-1, 1], repeat=4 if matched else 5))
        observed = set()
    for i, (trial, bias, probe, top, bottom, rail, reading, valid) in enumerate(rows, 1):
        assert trial == i
        close(reading, rail * (probe / (probe + bias) - bottom / (top + bottom)), "bridge", absolute=2e-15)
        assert bool(valid) == (0.12 <= reading <= 0.18)
        offsets = [(bias - 1e4) / 100, (probe - 12e3) / 240, (top - 1e4) / 100]
        if matched:
            assert top == bottom
        else:
            offsets.append((bottom - 1e4) / 100)
        offsets.append((rail - 3.3) / .05)
        if count:
            for offset in offsets:
                rng = (rng * 48271) % 2147483647
                close(offset, (2 * rng - 2147483647) / 2147483647, "seed draw", rel=0, absolute=2e-14)
        else:
            assert all(math.isclose(abs(x), 1.0, abs_tol=1e-14) for x in offsets)
            observed.add(tuple(map(round, offsets)))
    if not count:
        assert observed == expected and len(rows) == len(expected)
    return len(rows)


def filter_gain(r1, r2, feedback, ground):
    deck = "\n".join(["Vin input 0 AC 0.1 20", f"R1 input tap {r1}", f"R2 tap sense {r2}",
                      f"Cfeedback tap out {feedback}", f"Cground sense 0 {ground}",
                      "Ebuffer out 0 sense out 100k", "Rload out 0 47k", OPTIONS])
    [row] = spice(deck, "ac lin 1 1k 1k", ["v(input)", "v(out)"])
    return abs(complex(*row[3:5]) / complex(*row[1:3]))


def check_filter():
    options = ["examples/active-lowpass.cir", "examples/active-lowpass.tol", "v(out)", "--at", "1k", "--ref", "v(input)"]
    _, rows = rows_for("tolerance", *options)
    assert len(rows) == 16
    compare_summary(json.loads(invoke("tolerance", *options, "--json")), rows, False)
    for row in rows:
        close(row[-1], filter_gain(*row[1:-1]), "filter gain")
    budget = json.loads(invoke("sensitivity", *options, "--json"))
    names = ["r1", "r2", "cfeedback", "cground"]
    nominal = [10000.0, 10000.0, 22e-9, 10e-9]
    fractions = [.01, .01, .05, .05]
    close(budget["nominal"], filter_gain(*nominal), "nominal")
    assert {row["group"] for row in budget["groups"]} == {"@" + name for name in names}
    h = .001
    for item in budget["groups"]:
        i = names.index(item["group"][1:])
        def point(offset):
            parts = nominal.copy()
            parts[i] *= 1 + fractions[i] * offset
            return filter_gain(*parts)
        close(item["minus"], point(-1), "lower")
        close(item["plus"], point(1), "upper")
        close(item["slope"], (point(h) - point(-h)) / (2 * h), "filter sensitivity", rel=5e-6, absolute=5e-10)


def check_device():
    args = ["examples/preamp.cir", "examples/preamp.tol", "v(collector)"]
    data = json.loads(invoke("tolerance", *args, "--json"))
    assert data["count"] == 64
    for key in ["minimum", "maximum"]:
        beta, supply, rc, re, upper, lower = data[key]["settings"]
        deck = "\n".join([f"Vrail r 0 {supply}", f"Rc r c {rc}", f"Re e 0 {re}",
                          f"Rtop r b {upper}", f"Rbias b 0 {lower}", "Qgain c b e test",
                          f".model test npn(is=5e-15 bf={beta} br=3)", OPTIONS])
        [row] = spice(deck, "op", ["v(c)"])
        close(data[key]["value"], row[1], key + " bias", rel=2e-6)
    _, swept = rows_for("dc", "examples/preamp.cir", "Qgain[bf]", "50", "250", "11", "v(collector)")
    assert len(swept) == 11 and all(a[1] > b[1] for a, b in zip(swept, swept[1:]))
    _, ac = rows_for("vary", "examples/lowpass.cir", "C1", "1nF", "1uF", "91", "--log", "--at", "1k", "v(out)")
    assert len(ac) == 91
    for cap, voltage in ac:
        close(voltage, 1 / math.hypot(1, math.tau * 1e6 * cap), "RC sweep")
    for bad in [["--max", "2A"], ["--seed", "0"], ["--samples", "1"], ["--min", "1V", "--max", "0V"]]:
        invoke("tolerance", *args, *bad, fail=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--seed", type=int, default=29087)
    args = parser.parse_args()
    checks = sum(check_bridge(matched, count, args.seed) for matched in [True, False] for count in [0, args.samples])
    check_filter()
    check_device()
    print(f"Tolerances matched {checks} direct bridge readings, 16 ngspice filter corners, "
          "four slopes, two transistor extremes and 91 RC gains")


if __name__ == "__main__":
    main()
