import argparse
import cmath
import math
from random import Random

from diode import OPTIONS
from reference import ROOT, analyze, close, spice
from transient import compare


def example(name):
    lines = (ROOT / f"examples/{name}.cir").read_text().splitlines()
    return "\n".join(s for s in lines if not s.startswith((".title", ".end")))


def check_bias(deck, names):
    fields = ("ic", "ib", "ie", "p")
    vectors = [f"@{name}[{field}]" for name in names for field in fields]
    [row] = spice(deck + "\n" + OPTIONS, "op", vectors)
    point = analyze("op", deck)
    assert point["max_kcl_amps"] < 1e-11 and abs(point["balance_watts"]) < 1e-11
    parts = {p["name"]: p for p in point["parts"]}
    devices = {q["name"]: q for q in point["transistors"]}
    assert set(devices) == set(names)
    for i, name in enumerate(names):
        q = devices[name]
        data = [q["collector_amps"], q["base_amps"], q["emitter_amps"], parts[name]["watts"]]
        for field, measured, expected in zip(fields, data, row[4*i+1:4*i+5], strict=True):
            close(measured, expected, name + " " + field, rel=3e-5, absolute=2e-12)


def check_transfer(deck, source):
    labels = ["transfer_function", source + "#input_impedance", "output_impedance_at_v(out)"]
    [ref] = spice(deck + "\n" + OPTIONS, "tf v(out) " + source, labels)
    result = analyze("transfer", deck, source, "v(out)")
    for index, key in enumerate(("gain", "input_ohms", "output_ohms"), 1):
        tolerance = 5e-6 if key == "gain" else 1e-9
        close(result[key], ref[index], key, rel=4e-5, absolute=tolerance)
    value = next(float(line.split()[3]) for line in deck.lower().splitlines() if line.startswith(source + " "))
    delta = 1e-6
    sweep = analyze("dc", deck, source, str(value - delta), str(value + delta), "2", "v(out)", f"i({source})")
    lo, hi = sweep["rows"]
    close(result["gain"], (hi[1] - lo[1]) / (2 * delta), "local gain", rel=3e-6, absolute=2e-7)
    close(1 / result["input_ohms"], (lo[2] - hi[2]) / (2 * delta), "input slope", rel=3e-6, absolute=2e-12)


def check_preamp():
    deck = example("preamp")
    signals = ["v(out)", "v(collector)", "v(emitter)"]
    reference = spice(deck + "\n" + OPTIONS, "ac dec 8 1 100000", signals)
    data = analyze("ac", deck, "1", "100k", "41", *signals)
    for sample, row in zip(reference, data["rows"], strict=True):
        close(row[0], sample[0], "axis")
        for i, signal in enumerate(signals):
            mag, db, degrees = row[3*i+1:3*i+4]
            predicted = cmath.rect(mag, math.radians(degrees))
            expected = complex(*sample[2*i+1:2*i+3])
            close(abs(predicted - expected), 0.0, signal, absolute=abs(expected) * 5e-6 + 1e-10)
    return compare(deck, ["v(out)", "v(emitter)", "i(vrail)"], 0.0015, 2.5e-5, bound=0.00015)[0]


def generate(rng, index):
    sign = 1 if index % 2 else -1
    family = "NPN" if sign == 1 else "PNP"
    return "\n".join([
        f"Vrail rail 0 {5 * sign}",
        f"Vs signal 0 {sign * rng.uniform(.7, 3.8):.12g}",
        f"Rb signal b {10 ** rng.uniform(2, 5):.12g}",
        f"Re e 0 {10 ** rng.uniform(2.5, 4):.12g}",
        f"Rc rail out {10 ** rng.uniform(2, 4):.12g}",
        "Q1 out b e model1",
        f".model model1 {family}(IS={10 ** rng.uniform(-17, -13):.12g} "
        f"BF={rng.uniform(40, 350):.12g} BR={rng.uniform(.5, 10):.12g})",
    ])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=16)
    parser.add_argument("--seed", type=int, default=73402)
    args = parser.parse_args()
    rng = Random(args.seed)
    for name, devices in [("mirror", ["qref", "qcopy"]), ("preamp", ["qgain"]),
                          ("switch", ["qswitch"]), ("follower", ["qbuffer"])]:
        check_bias(example(name), devices)
    check_transfer(example("follower"), "vsense")
    for i in range(args.cases):
        deck = generate(rng, i)
        try:
            check_bias(deck, ["q1"])
            check_transfer(deck, "vs")
        except Exception as err:
            raise AssertionError(f"case {i} seed {args.seed}\n{deck}") from err
    count = check_preamp()
    print(f"Bipolar bias matched ngspice on {args.cases + 5} transistors, {args.cases + 1} transfers, "
          f"123 AC phasors and {count} transient samples")


if __name__ == "__main__":
    main()
