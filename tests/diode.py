import argparse
import cmath
import math
from random import Random

from reference import ROOT, analyze, close, spice
from transient import compare

OPTIONS = ".options reltol=1e-10 abstol=1e-16 vntol=1e-12 gmin=1e-18 temp=27 tnom=27"
VT = 1.380649e-23 * 300.15 / 1.602176634e-19


def bisect_bias(drive, resistor, leakage, factor):
    lo, hi = 0.0, drive
    for _ in range(75):
        v = (lo + hi) / 2
        if leakage * math.expm1(v / (factor * VT)) < (drive - v) / resistor:
            lo = v
        else:
            hi = v
    return (lo + hi) / 2


def check_limiter(rng):
    resistance = 10 ** rng.uniform(2, 5)
    leakage = 10 ** rng.uniform(-20, -9)
    factor = rng.uniform(1, 2.2)
    deck = "\n".join([
        "V1 rail 0 DC 3 AC 1",
        f"Rlim rail tap {resistance}",
        "D1 tap 0 j",
        f".model j D(IS={leakage} N={factor})",
        f"C1 tap 0 {10 ** rng.uniform(-10, -5)}",
    ])
    levels = analyze("dc", deck, "v1", "0", "5", "21", "v(tap)", "i(d1)", "p(d1)")
    reference = spice(deck + "\n" + OPTIONS, "dc v1 0 5 0.25", ["v(tap)", "@d1[id]"], settings="save all @d1[id]")
    assert len(reference) == len(levels["rows"]) == 21
    for row, expected in zip(levels["rows"], reference, strict=True):
        drive, volts, amps, watts = row
        solved = bisect_bias(drive, resistance, leakage, factor)
        close(volts, solved, "bisection voltage", absolute=2e-12, rel=1e-10)
        close(amps, (drive - solved) / resistance, "resistor current", absolute=1e-14)
        close(watts, volts * amps, "diode dissipation")
        close(drive, expected[0], "supply")
        close(volts, expected[1], "junction bias", absolute=1e-9, rel=1e-6)
        close(amps, expected[2], "junction current", absolute=2e-14, rel=3e-5)
    small = analyze("ac", deck, "10", "1Meg", "13", "--linear", "v(tap)")
    reference = spice(deck + "\n" + OPTIONS, "ac lin 13 10 1000000", ["v(tap)"])
    for row, expected in zip(small["rows"], reference, strict=True):
        voltage = cmath.rect(row[1], math.radians(row[3]))
        target = complex(*expected[1:])
        close(abs(voltage - target), 0.0, "incremental gain", absolute=abs(target) * 2e-5 + 1e-12)
    return 21


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=14)
    parser.add_argument("--seed", type=int, default=1912)
    args = parser.parse_args()
    rng = Random(args.seed)
    count = 0
    for i in range(args.cases):
        try:
            count += check_limiter(rng)
        except Exception as err:
            raise AssertionError(f"diode case {i} seed {args.seed}") from err
    source = (ROOT / "examples/detector.cir").read_text()
    deck = "\n".join(s for s in source.splitlines() if not s.startswith((".title", ".end")))
    n, _ = compare(deck, ["v(envelope)", "v(anode)", "i(vin)"], 0.0015, 1e-5, bound=0.0001)
    print(f"Junctions matched {count} bisection and ngspice biases, {13 * args.cases} AC gains and {n} detector samples")


if __name__ == "__main__":
    main()
