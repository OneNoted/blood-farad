import csv
import io
import json
import math
from random import Random
import re

from diode import OPTIONS
from reference import analyze, close, invoke, spice
from transistor import example


def sample_rms(samples, index):
    terms = [(b[0] - a[0]) * (a[index] ** 2 + b[index] ** 2) / 2 for a, b in zip(samples, samples[1:])]
    return math.sqrt(math.fsum(terms))


def check_noise(name, voltage, input_name):
    deck = example(name).replace("AC 0.1 20", "AC 1")
    if name == "bridge":
        deck = deck.replace("DC 3.3", "DC 3.3 AC 1")
    setup = f"noise {voltage} {input_name} dec 800 10 100k\nsetplot noise1"
    samples = spice(deck + "\n" + OPTIONS, setup, ["onoise_spectrum", "inoise_spectrum"])
    args = ("noise", f"examples/{name}.cir", "10", "100k", "401", voltage, "--input", input_name)
    report = json.loads(invoke(*args, "--json"))
    rows = report["spectrum"]["rows"]
    assert len(rows) == 401 and len(samples) == 3201
    assert rows[-1][2] == report["output_rms"] and rows[-1][5] == report["input_rms"]
    for row, (hz, output, referred) in zip(rows, samples[::8], strict=True):
        close(row[0], hz, name + " axis")
        close(row[1], output, name + " output density", rel=2e-6, absolute=0)
        close(row[4], referred, name + " input density", rel=2e-6, absolute=0)
        close(row[3], output / referred, name + " unit gain", rel=2e-6, absolute=0)
    for k in (2, 5):
        assert all(a[k] <= b[k] for a, b in zip(rows, rows[1:]))
    for k, key in [(1, "output_rms"), (2, "input_rms")]:
        close(report[key], sample_rms(samples, k), name + " integrated " + key, rel=5e-5, absolute=0)
    shares = report["sources"]
    levels = [s["output_rms"] for s in shares]
    assert levels == sorted(levels, reverse=True)
    close(math.hypot(*levels), report["output_rms"], "RSS", rel=1e-13, absolute=0)
    close(math.fsum(s["variance_share"] for s in shares), 1.0, "noise shares", rel=1e-12, absolute=0)
    if name == "lowpass":
        expected = math.sqrt(4 * 1.380649e-23 * 300.15 * 1000 * (100000 - 10))
        close(report["input_rms"], expected, "white input noise", rel=1e-12, absolute=0)
        reader = csv.reader(io.StringIO(invoke(*args, "--csv")))
        assert next(reader)[4] == "input_density [V/√Hz]"
        assert [list(map(float, r)) for r in reader] == rows
    return len(rows)


def direct_injection(deck, output, injection):
    quiet = re.sub(r" AC \S+(?: [+-]?[0-9.]+)?", "", deck)
    a, b = injection
    positive, negative = output
    driven = f"{quiet}\nItest {b} {a} DC 0 AC 1\n{OPTIONS}"
    select = f"v({positive},{negative})" if negative != "0" else f"v({positive})"
    source = f"v({a},{b})" if b != "0" else f"v({a})"
    reference = spice(driven, "ac dec 10 10 10Meg", [select])
    result = analyze("impedance", deck, "10", "10Meg", "61", select, "--inject", source)
    for (hz, real, imag), row in zip(reference, result["rows"], strict=True):
        close(row[0], hz, "frequency")
        z = complex(real, imag)
        close(abs(z - complex(*row[1:3])), 0, "test current", absolute=abs(z) * 1e-5 + 2e-10)
        close(row[3], abs(z), "impedance magnitude", rel=1e-5, absolute=2e-10)
    return len(reference)


def check_impedance():
    count = 0
    for name, terminals in [
        ("bypass", ("load", "0")),
        ("preamp", ("out", "0")),
        ("bridge", ("sense", "ref")),
        ("clamp", ("out", "0")),
    ]:
        count += direct_injection(example(name), terminals, terminals)
    rng = Random(9833)
    for _ in range(10):
        deck = "\n".join([
            f"Ra a 0 {rng.uniform(1e3, 5e3)}",
            f"Rb b 0 {rng.uniform(500, 3000)}",
            f"Ca a 0 {rng.uniform(1e-9, 1e-8)}",
            f"Cb b c {rng.uniform(5e-9, 2e-7)}",
            f"Rc c 0 {rng.uniform(1e3, 2e3)}",
            f"Ga b 0 a 0 {rng.uniform(1e-4, .005)}",
            f"Gb c 0 b 0 {rng.uniform(1e-5, .001)}",
        ])
        count += direct_injection(deck, ("b", "c"), ("a", "0"))
    return count


def main():
    samples = sum(check_noise(*case) for case in [
        ("lowpass", "v(out)", "Vsig"),
        ("bridge", "v(sense,ref)", "Vrail"),
        ("active-lowpass", "v(out)", "Vin"),
        ("receiver", "v(out)", "Isense"),
        ("clamp", "v(out)", "Vdrive"),
        ("preamp", "v(out)", "Vin"),
    ])
    count = check_impedance()
    print(f"Matched {count} complex ngspice injections and {samples} input/output density pairs "
          "plus 12 RMS values integrated from dense spectra")


if __name__ == "__main__":
    main()
