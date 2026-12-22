import argparse
from bisect import bisect_left
import csv
import io
import json
import math
from random import Random

from reference import ROOT, analyze, invoke, spice


def at_times(samples, targets):
    times = [s[0] for s in samples]
    assert all(t1 < t2 for t1, t2 in zip(times, times[1:]))
    for t in targets:
        i = bisect_left(times, t)
        if i >= len(times):
            assert math.isclose(t, times[-1], rel_tol=1e-12)
            yield samples[-1][1:]
        elif i == 0 or math.isclose(times[i], t, rel_tol=1e-14):
            yield samples[i][1:]
        else:
            assert times[i - 1] < t < times[i]
            w = (t - times[i - 1]) / (times[i] - times[i - 1])
            yield [(1 - w) * a + w * b for a, b in zip(samples[i - 1][1:], samples[i][1:], strict=True)]


def compare(deck, signals, stop, step, *, tolerance=1e-6, bound=0.00035, edges=False,
            settings="reltol=1e-9 abstol=1e-14 vntol=1e-11 method=trap"):
    reference_step = step / 40
    ref = spice(deck + "\n.options " + settings,
                f"tran {reference_step:.14g} {stop:.14g} 0 {reference_step:.14g}", signals)
    assert math.isclose(ref[-1][0], stop, rel_tol=1e-12), (ref[-1][0], stop)
    extra = ["--edges"] if edges else []
    result = analyze("tran", deck, str(step), str(stop), "--tol", str(tolerance), *extra, *signals)
    rows = result["rows"]
    assert rows[0][0] == 0 and rows[-1][0] == stop
    assert all(a[0] < b[0] for a, b in zip(rows, rows[1:]))
    assert [c["name"] for c in result["columns"]] == ["time", *signals]
    assert result["stats"]["max_local_error"] <= tolerance
    if not edges:
        assert len(rows) == math.ceil(stop / step - 1e-12) + 1
    expected = list(at_times(ref, [r[0] for r in rows]))
    peaks = [max(abs(x) for x in signal) for signal in zip(*expected, strict=True)]
    maximum = 0.0
    for row, sample in zip(rows, expected, strict=True):
        for label, x, y, full in zip(signals, row[1:], sample, peaks, strict=True):
            error = abs(x - y)
            if error > bound * full + 1e-11:
                raise AssertionError((label, row[0], x, y, error, full))
            maximum = max(maximum, error / max(full, 1e-11))
    return len(rows) * len(signals), maximum


def random_network(rng, index):
    tau = rng.uniform(0.00004, 0.0005)
    scale = rng.uniform(0.2, 2.5)
    if index % 2:
        drive = f"SIN(0 {scale} {0.25 / tau} {tau / 2} {0.02 / tau})"
    else:
        drive = f"PULSE(0 {scale} {0.4 * tau} {0.05 * tau} {0.1 * tau} {2 * tau} {5 * tau})"
    r = rng.uniform(100, 3000)
    c = tau / r
    deck = "\n".join([
        f"Vin input 0 {drive}",
        f"Rin input a {r}",
        f"C1 a 0 {c}",
        f"Rload a b {r * .7}",
        f"C2 b 0 {c * .25}",
        "Eg out 0 b a 4",
        "Rout out 0 1k",
    ])
    return deck, ["v(a)", "v(b)", "v(out)", "i(vin)"], 8 * tau, tau / 12


def check_capture():
    args = ["tran", "examples/pulse.cir", "100u", "620u", "--edges", "v(in)", "v(out)", "i(cout)"]
    full = json.loads(invoke(*args, "--json"))
    rows = list(csv.reader(io.StringIO(invoke(*args, "--csv"))))
    assert rows[0] == ["time [s]", "v(in) [V]", "v(out) [V]", "i(cout) [A]"]
    assert [list(map(float, s)) for s in rows[1:]] == full["rows"]
    assert len(full["rows"]) == 14 and full["stats"]["breaks"] == 6
    assert "positive" in invoke("tran", "examples/pulse.cir", "0", "10m", "v(out)", fail=True)
    assert "unexpected" in invoke(*args, "--fixed", "--tol", "0.001", fail=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=5)
    parser.add_argument("--seed", type=int, default=177983)
    args = parser.parse_args()
    rng = Random(args.seed)
    suites = []
    for name, signals, stop in [
        ("ring", ["v(out)", "i(lcoil)", "v(tap,out)"], 0.0017),
        ("pulse", ["v(in)", "v(out)", "i(vdrive)"], 0.001),
        ("sensor", ["v(raw)", "v(out)"], 0.0007),
    ]:
        netlist = (ROOT / f"examples/{name}.cir").read_text().splitlines()
        deck = "\n".join(line for line in netlist if not line.startswith("."))
        suites.append((deck, signals, stop, 1e-5))
    suites.extend(random_network(rng, i) for i in range(args.cases))
    count = 0
    largest = 0.0
    for i, (deck, signals, stop, step) in enumerate(suites):
        try:
            n, error = compare(deck, signals, stop, step, edges=i < 3)
        except Exception as err:
            raise AssertionError(f"case {i} seed {args.seed}\n{deck}") from err
        count += n
        largest = max(largest, error)
    bridge = (ROOT / "examples/rectifier.cir").read_text().splitlines()
    deck = "\n".join(s for s in bridge if not s.startswith((".title", ".end")))
    for method in ["gear", "trap"]:
        n, error = compare(deck, ["v(high,low)", "i(vin)"], 0.002, 2e-5, bound=0.0001,
                           settings=f"reltol=1e-6 abstol=1e-12 vntol=1e-8 method={method} maxord=2")
        count += n
        largest = max(largest, error)
    check_capture()
    print(f"Transient matched {count} ngspice samples on {len(suites) + 1} networks, worst error {largest:.3g} of peak")


if __name__ == "__main__":
    main()
