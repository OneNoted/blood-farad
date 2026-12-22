import argparse
import cmath
import csv
import io
import json
import math
from random import Random

from reference import ROOT, analyze, close, invoke, spice


def example(name):
    lines = (ROOT / f"examples/{name}.cir").read_text().splitlines()
    return "\n".join(line for line in lines if not line.startswith("."))


def generated(rng):
    return "\n".join([
        f"Vin input 0 DC 1.5 AC {rng.uniform(.01, 3):.12g} {rng.uniform(-180, 180):.12g}",
        f"Rin input a {10 ** rng.uniform(1, 4):.12g}",
        f"L1 a b {10 ** rng.uniform(-5, -2):.12g}",
        f"C1 b 0 {10 ** rng.uniform(-10, -5):.12g}",
        f"R2 b c {10 ** rng.uniform(2, 5):.12g}",
        f"C2 c input {10 ** rng.uniform(-10, -6):.12g}",
        f"Icouple 0 c AC {10 ** rng.uniform(-7, -4):.12g} {rng.uniform(-180, 180):.12g}",
        f"Eg out 0 c b {rng.uniform(-10, 10):.12g}",
        f"Rg out 0 {rng.uniform(100, 100000):.12g}",
    ])


def check_sweep(deck, signals, ref=None):
    references = signals if ref is None else [f"{s}/{ref}" for s in signals]
    terminal_pair = ["v(a)", "v(b)"] if "v(a,b)" in references else []
    expected = spice(deck, "ac dec 6 10 100000", references + terminal_pair)
    options = [] if ref is None else ["--ref", ref]
    observed = analyze("ac", deck, "10", "100k", "25", *options, *signals)
    assert len(expected) == len(observed["rows"]) == 25
    for row, sample in zip(observed["rows"], expected, strict=True):
        assert len(row) == 1 + 3 * len(signals)
        assert len(sample) == 1 + 2 * (len(signals) + len(terminal_pair))
        close(row[0], sample[0], "axis")
        for i, label in enumerate(references):
            value = complex(*sample[1 + 2 * i:3 + 2 * i])
            mag, db, degrees = row[1 + 3 * i:4 + 3 * i]
            rounding = 0.0
            if label == "v(a,b)":
                terminals = [complex(*sample[-4:-2]), complex(*sample[-2:])]
                rounding = 16 * math.ulp(max(map(abs, terminals)))
            relative_floor = rounding / abs(value)
            error = abs(cmath.rect(mag, math.radians(degrees)) - value)
            close(error, 0, label + " complex error", absolute=2e-8 * abs(value) + rounding + 1e-14)
            close(mag, abs(value), label + " magnitude", absolute=rounding + 1e-14)
            close(db, 20 * math.log10(abs(value)), label + " dB", absolute=2e-7 + 9 * relative_floor)
            phase_error = math.remainder(degrees - math.degrees(cmath.phase(value)), 360)
            close(phase_error, 0, label + " phase", absolute=2e-6 + math.degrees(relative_floor))
    return len(expected) * len(signals)


def check_delay(deck, signal, reference, hz):
    step = hz * 4e-4
    rows = spice(deck, f"ac lin 7 {hz - 3 * step:.14g} {hz + 3 * step:.14g}", [signal + "/" + reference])
    estimates = []
    for span in (1, 2, 3):
        early, late = rows[3 - span], rows[3 + span]
        relative = complex(*late[1:]) / complex(*early[1:])
        estimates.append(-cmath.phase(relative) / (math.tau * (late[0] - early[0])))
    expected = (15 * estimates[0] - 6 * estimates[1] + estimates[2]) / 10
    result = analyze("ac", deck, str(hz), str(hz * 2), "2", signal, "--ref", reference, "--delay")
    close(result["rows"][0][4], expected, "group delay", rel=3e-6, absolute=2e-12)


def check_bands():
    deck = example("bandpass")
    band = analyze("band", deck, "100", "100k", "43", "v(out)", "--ref", "v(input)")
    [region] = band["bands"]
    for side in ["lower_hz", "upper_hz"]:
        hz = region[side]
        [sample] = spice(deck, f"ac lin 1 {hz} {hz}", ["v(out)/v(input)"])
        close(abs(complex(*sample[1:])), band["threshold"], "half-power crossing")
    args = ["ac", "examples/notch.cir", str(10000 / math.tau), "2k", "2", "v(out)", "--delay"]
    assert json.loads(invoke(*args, "--json"))["rows"][0][1:] == [0, None, None, None]
    assert list(csv.reader(io.StringIO(invoke(*args, "--csv"))))[1][2:] == ["", "", ""]
    assert "zero reference" in invoke(*args, "--ref", "v(out)", fail=True)
    assert "voltage or current" in invoke("ac", "examples/bandpass.cir", "1", "2", "3", "p(rs)", fail=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=10)
    parser.add_argument("--seed", type=int, default=90493)
    args = parser.parse_args()
    rng = Random(args.seed)
    count = 0
    for name, reference in [("lowpass", "v(in)"), ("active-lowpass", "v(input)"),
                            ("resonator", "v(in)"), ("notch", "v(input)"), ("bandpass", "v(input)")]:
        deck = example(name)
        count += check_sweep(deck, ["v(out)"], reference)
        for hz in [79, 1595, 12500]:
            check_delay(deck, "v(out)", reference, hz)
    for i in range(args.cases):
        deck = generated(rng)
        try:
            count += check_sweep(deck, ["v(out)", "v(a,b)", "i(vin)", "i(l1)"])
            check_delay(deck, "v(out)", "v(input)", 975)
        except Exception as err:
            raise AssertionError(f"case {i} seed {args.seed}\n{deck}") from err
    check_bands()
    print(f"AC matched {count} complex ngspice responses, {15 + args.cases} phase slopes and both RLC band edges")


if __name__ == "__main__":
    main()
