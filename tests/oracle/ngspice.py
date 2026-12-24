import cmath
import json
import math
import os
import random
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
PRECISE = ".options reltol=1e-10 abstol=1e-16 vntol=1e-12 gmin=1e-18 temp=27 tnom=27"


def farad(command, deck, *args):
    with TemporaryDirectory() as folder:
        circuit = Path(folder, "deck.cir")
        circuit.write_text(deck + "\n")
        done = subprocess.run([ROOT / "build/farad", command, circuit, *map(str, args), "--json"], capture_output=True, text=True, timeout=60)
        assert done.returncode == 0, (deck, done.stderr)
        return json.loads(done.stdout)


def ngspice(deck, analysis, vectors, options=PRECISE):
    with TemporaryDirectory() as folder:
        lines = ["reference", deck, options, ".control", "set numdgt=17", "set wr_singlescale", "save all " + " ".join(v for v in vectors if v[0] == "@"),
                 analysis, "wrdata result.dat " + " ".join(vectors), "quit", ".endc", ".end", ""]
        Path(folder, "deck.cir").write_text("\n".join(lines))
        done = subprocess.run(["ngspice", "-n", "-b", "deck.cir"], cwd=folder, env={**os.environ, "HOME": folder, "LC_ALL": "C"}, capture_output=True, text=True, timeout=60)
        result = Path(folder, "result.dat")
        assert result.is_file(), (deck, done.stdout, done.stderr)
        return [[float(x) for x in line.split()] for line in result.read_text().splitlines() if line.strip()]


def example(name):
    lines = (ROOT / f"examples/{name}.cir").read_text().splitlines()
    return "\n".join(line for line in lines if not line.startswith((".title", ".op", ".end")))


def close(actual, expected, relative, floor, label):
    assert abs(actual - expected) <= relative * abs(expected) + floor, f"{label}: farad {actual!r}, ngspice {expected!r}"


def network(rng):
    nodes = ["0", "hi", *(f"n{k}" for k in range(rng.randint(3, 10)))]
    parts = [f"Vs hi 0 {rng.uniform(-5, 5):.9g} AC 1"]
    parts += [f"Rb{k} {node} {rng.choice(nodes[:k])} {10 ** rng.uniform(2, 6):.9g}" for k, node in enumerate(nodes[2:], 2)]
    for k in range(rng.randint(3, 14)):
        a, b = rng.sample(nodes, 2)
        parts.append(rng.choice([f"R{k} {a} {b} {10 ** rng.uniform(1, 6):.9g}", f"C{k} {a} {b} {10 ** rng.uniform(-10, -6):.9g}",
                                 f"I{k} {a} {b} {rng.uniform(-1e-4, 1e-4):.9g}", f"Rl{k} {a} l{k} 100\nL{k} l{k} {b} {10 ** rng.uniform(-5, -2):.9g}"]))
    a, b = rng.sample(nodes, 2)
    return "\n".join([*parts, f"E1 ea 0 {a} {b} {rng.uniform(-5, 5):.9g}", f"G1 ga 0 {b} {a} {rng.uniform(-2e-3, 2e-3):.9g}",
                      f"F1 fa 0 Vs {rng.uniform(-3, 3):.9g}", f"H1 ha 0 Vs {rng.uniform(-20, 20):.9g}",
                      "Rea ea ga 4700", "Rga ga 0 2200", "Rfa fa 0 330", "Rha ha 0 2200"])


def check_bias(deck, relative=2e-8):
    point = farad("op", deck)
    names = [node["name"] for node in point["nodes"] if node["name"] != "0"]
    row = ngspice(deck, "op", [f"v({name})" for name in names])[0]
    volts = {node["name"]: node["volts"] for node in point["nodes"]}
    peak = max(map(abs, row[1:]))
    for name, expected in zip(names, row[1:], strict=True):
        close(volts[name], expected, relative, 1e-9 * peak + 1e-12, f"v({name})")
    return len(names)


def check_response(deck, signals, relative):
    curves = farad("ac", deck, 10, "100k", 25, *signals)["rows"]
    reference = ngspice(deck, "ac dec 6 10 100000", signals)
    for row, expected in zip(curves, reference, strict=True):
        for k in range(len(signals)):
            magnitude, degrees = row[1 + 3 * k], row[3 + 3 * k] or 0
            value = complex(*expected[1 + 2 * k:3 + 2 * k])
            close(abs(cmath.rect(magnitude, math.radians(degrees)) - value), 0, 0, relative * abs(value) + 1e-10, f"{signals[k]} at {row[0]} Hz")
    return 25 * len(signals)


def check_transient(name, step, stop, signals, relative, settings="reltol=1e-9 abstol=1e-14 vntol=1e-11 method=trap"):
    record = farad("tran", example(name), step, stop, *signals, "--tol", 1e-6)["rows"]
    fine = step / 40
    reference = ngspice(example(name), f"tran {fine:.14g} {stop:.14g} 0 {fine:.14g}", signals, f".options temp=27 tnom=27 {settings}")
    assert math.isclose(reference[-1][0], stop, rel_tol=1e-9), f"ngspice stopped {name} at {reference[-1][0]} s"
    peaks = [max(abs(row[k]) for row in reference) for k in range(1, len(signals) + 1)]
    at = 0
    for row in record:
        while at + 1 < len(reference) - 1 and reference[at + 1][0] < row[0]:
            at += 1
        left, right = reference[at], reference[at + 1]
        t = min(max((row[0] - left[0]) / (right[0] - left[0]), 0), 1)
        for k in range(1, len(signals) + 1):
            close(row[k], left[k] * (1 - t) + right[k] * t, 0, relative * peaks[k - 1] + 1e-11, f"{name} {signals[k - 1]} at {row[0]} s")
    return len(record) * len(signals)


def check_impedance(name, port, drive):
    deck = example(name)
    quiet = re.sub(r" AC \S+(?: [+-]?[0-9.]+)?", "", deck)
    rows = farad("impedance", deck, 10, "10Meg", 61, f"v({port})", "--inject", f"v({drive})")["rows"]
    reference = ngspice(f"{quiet}\nItest 0 {drive} DC 0 AC 1", "ac dec 10 10 10Meg", [f"v({port})"])
    for row, (hz, real, imaginary) in zip(rows, reference, strict=True):
        close(abs(complex(*row[1:3]) - complex(real, imaginary)), 0, 0, 1e-5 * abs(complex(real, imaginary)) + 2e-10, f"{name} impedance at {hz} Hz")
    return len(rows)


def check_noise(name, source):
    deck = example(name).replace("AC 0.1 20", "AC 1")
    rows = farad("noise", deck, 10, "100k", 41, "v(out)", "--input", source)["spectrum"]["rows"]
    reference = ngspice(deck, f"noise v(out) {source} dec 10 10 100k\nsetplot noise1", ["onoise_spectrum", "inoise_spectrum"])
    for row, (hz, output, referred) in zip(rows, reference, strict=True):
        close(row[1], output, 2e-6, 0, f"{name} output noise at {hz} Hz")
        close(row[4], referred, 2e-6, 0, f"{name} input noise at {hz} Hz")
    return 2 * len(rows)


def main():
    rng = random.Random(int(sys.argv[1]) if len(sys.argv) > 1 else 14387)
    decks = [network(rng) for _ in range(30)]
    print(sum(check_bias(deck) for deck in decks), "bias voltages of 30 random networks agree with ngspice")
    names = sorted(path.stem for path in (ROOT / "examples").glob("*.cir"))
    print(sum(check_bias(example(name), 1e-6) for name in names), f"bias voltages of {len(names)} examples agree")
    count = sum(check_response(deck, ["v(ga)", "v(n0)"], 1e-7) for deck in decks)
    driven = {"lowpass": "out", "active-lowpass": "out", "resonator": "out", "bandpass": "out", "notch": "out", "clamp": "out", "preamp": "out", "receiver": "out"}
    print(count + sum(check_response(example(name), [f"v({node})"], 2e-5) for name, node in driven.items()), "AC phasors agree")
    print(check_transient("pulse", 1e-5, 6e-4, ["v(out)"], 2e-4) + check_transient("ring", 1e-5, 2e-3, ["v(out)", "i(lcoil)"], 4e-4)
          + check_transient("detector", 1e-5, 1.5e-3, ["v(envelope)", "v(anode)"], 4e-4) + check_transient("rectifier", 1e-5, 1.5e-3, ["v(high,low)", "v(high)", "i(vin)"], 1e-3, "reltol=1e-6 abstol=1e-12 vntol=1e-8 method=gear maxord=2")
          + check_transient("preamp", 1e-5, 3e-3, ["v(out)", "v(collector)"], 4e-4), "transient samples agree")
    ports = [("bypass", "load", "load"), ("lowpass", "out", "out"), ("preamp", "out", "out"), ("preamp", "out", "base"), ("receiver", "out", "tap")]
    print(sum(check_impedance(*port) for port in ports), "impedances agree")
    print(sum(check_noise(name, source) for name, source in [("lowpass", "vsig"), ("preamp", "vin"), ("receiver", "isense"), ("active-lowpass", "vin")]), "noise densities agree")


main()
