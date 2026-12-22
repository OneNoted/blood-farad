import argparse
import csv
import io
import json
import math
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

from diode import OPTIONS
from reference import ROOT, close, invoke, spice
from transistor import example


def minimum(fn, lo, hi):
    ratio = (math.sqrt(5) - 1) / 2
    for _ in range(80):
        a = hi - ratio * (hi - lo)
        b = lo + ratio * (hi - lo)
        if fn(a) < fn(b):
            hi = b
        else:
            lo = a
    return (lo + hi) / 2


def measurements(name):
    with (ROOT / f"examples/{name}.csv").open() as source:
        rows = csv.reader(source)
        next(rows)
        return [list(map(float, row)) for row in rows]


def fit(name, *args):
    return json.loads(invoke("fit", f"examples/{name}.cir", f"examples/{name}.csv", *args, "--json"))


def check_filter():
    data = measurements("lowpass")

    def gain(f, cap):
        return 1 / math.hypot(1, math.tau * 1000 * cap * f)

    def loss(cap):
        return math.fsum(((gain(f, cap) - y) / sigma) ** 2 for f, y, sigma in data)

    ref = minimum(loss, 40e-9, 200e-9)
    result = fit("lowpass", "C1", "40n", "200n")
    item = result["estimates"][0]
    close(item["fitted"], ref, "capacitance", rel=1e-8, absolute=0)
    slope_norm = math.hypot(*((gain(f, ref + 1e-12) - gain(f, ref - 1e-12)) / (2e-12 * sigma)
                              for f, y, sigma in data))
    close(item["standard_error"], 1 / slope_norm, "capacitance error", rel=1e-8, absolute=0)
    close(result["final"]["stats"]["standardized_rms"], math.sqrt(loss(ref) / len(data)), "standardized RMS")
    cap = fit("lowpass", "C1", "90n", "102n")["estimates"][0]
    assert cap["bound"] == "upper" and cap["standard_error"] is None
    assert "cannot distinguish" in invoke("fit", "examples/lowpass.cir", "examples/lowpass.csv", "C1", "10n", "1u",
                                            "R1", "500", "2k", fail=True)


def bridge(x, meter, upper):
    unloaded = 3.3 * (x / (x + upper) - 0.5)
    source = 5000 + x * upper / (x + upper)
    return unloaded * meter / (meter + source)


def check_bridge():
    data = measurements("bridge")

    def loss(meter, upper):
        return math.fsum(((bridge(x, meter, upper) - y) / sigma) ** 2 for x, y, sigma in data)

    def best_upper(meter):
        return minimum(lambda r: loss(meter, r), 9000, 11000)

    meter = minimum(lambda r: loss(r, best_upper(r)), 50000, 150000)
    upper = best_upper(meter)
    result = fit("bridge", "Rmeter", "50k", "150k", "Rbias", "9k", "11k")
    a, b = result["estimates"]
    close(a["fitted"], meter, "meter resistance", rel=1e-7)
    close(b["fitted"], upper, "bridge offset")
    dx, dy = [], []
    for x, _, sigma in data:
        dx.append((bridge(x, meter + 1, upper) - bridge(x, meter - 1, upper)) / (2 * sigma))
        dy.append((bridge(x, meter, upper + .1) - bridge(x, meter, upper - .1)) / (.2 * sigma))
    corr = -math.fsum(x * y for x, y in zip(dx, dy)) / (math.hypot(*dx) * math.hypot(*dy))
    close(result["correlation"], corr, "parameter correlation", rel=2e-7)
    for item, column in [(a, dx), (b, dy)]:
        expected = 1 / (math.hypot(*column) * math.sqrt(1 - corr * corr))
        close(item["standard_error"], expected, "standard error", rel=2e-7)
    args = ("compare", "examples/bridge.cir", "examples/bridge.csv")
    comparison = json.loads(invoke(*args, "--json"))
    rows = csv.reader(io.StringIO(invoke(*args, "--csv")))
    assert next(rows) == [c["name"] + (f" [{c['unit']}]" if c["unit"] else "") for c in comparison["readings"]["columns"]]
    assert [list(map(float, row)) for row in rows] == comparison["readings"]["rows"]
    for row, (x, y, sigma) in zip(comparison["readings"]["rows"], data, strict=True):
        expected = bridge(x, 100000, 10000)
        for actual, ref in zip(row, [x, y, expected, expected - y, sigma, (expected - y) / sigma], strict=True):
            close(actual, ref, "comparison value")


def check_networks(path, rng, count):
    for _ in range(count):
        meter = rng.uniform(50000, 180000)
        upper = rng.uniform(8500, 12000)
        with path.open("w", newline="") as out:
            writer = csv.writer(out)
            writer.writerow(["rprobe [ohm]", "v(sense,ref) [V]"])
            for x in sorted(rng.sample(range(4000, 22000), 9), reverse=True):
                writer.writerow([x, bridge(x, meter, upper)])
        result = json.loads(invoke("fit", "examples/bridge.cir", path, "Rbias", "7k", "13k", "Rmeter", "30k", "250k", "--json"))
        a, b = result["estimates"]
        close(a["fitted"], upper, "seeded bridge upper")
        close(b["fitted"], meter, "seeded bridge meter")
        assert result["final"]["stats"]["rms"] < 1e-10


def check_spice(path):
    deck = example("preamp").replace("base 1u", "base 780n").replace("0 680", "0 705")
    traces = spice(deck + "\n" + OPTIONS, "ac dec 4 1 1k", ["v(out)"])
    with path.open("w", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["frequency [Hz]", "mag(v(out)/v(signal))"])
        for f, re, im in traces:
            writer.writerow([f, math.hypot(re, im)])
    preamp = json.loads(invoke("fit", "examples/preamp.cir", path, "Cin", "200n", "5u", "Re", "500", "900", "--json"))
    a, b = preamp["estimates"]
    close(a["fitted"], 780e-9, "coupling capacitor", rel=1e-5, absolute=0)
    close(b["fitted"], 705, "emitter resistance", rel=1e-5)
    deck = example("indicator").replace("2e-20", "3e-20").replace("N=1.8", "N=1.78")
    points = spice(deck + "\n" + OPTIONS, "dc vin 1.4 4.8 0.2", ["v(led)"])
    with path.open("w", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["Vin [V]", "v(led) [V]"])
        writer.writerows(points)
    led = json.loads(invoke("fit", "examples/indicator.cir", path, "Dlight[is]", "1e-22", "1e-18",
                            "Dlight[n]", "1.5", "2.1", "--json"))
    a, b = led["estimates"]
    close(a["fitted"], 3e-20, "saturation current", rel=1e-4, absolute=0)
    close(b["fitted"], 1.78, "ideality factor", rel=1e-5)
    return len(traces), len(points)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=8)
    args = parser.parse_args()
    check_filter()
    check_bridge()
    with TemporaryDirectory() as work:
        path = Path(work) / "measurements.csv"
        check_networks(path, Random(748), args.cases)
        ac, dc = check_spice(path)
    print(f"Fits matched separate interval searches, uncertainty propagation, {args.cases} seeded bridges, "
          f"{ac} AC and {dc} DC measurements from ngspice")


if __name__ == "__main__":
    main()
