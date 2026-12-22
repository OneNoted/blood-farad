import argparse
import cmath
import csv
import io
import json
import math
from random import Random

from diode import OPTIONS
from reference import ROOT, analyze, close, invoke, spice
from transient import at_times


def transform(data, window, detrend):
    size = len(data)
    weights = []
    terms = {"rect": [1], "hann": [.5, -.5], "blackman-harris": [.35875, -.48829, .14128, -.01168]}
    for i in range(size):
        weights.append(sum(v * math.cos(math.tau * i * j / size) for j, v in enumerate(terms[window])))
    dc = math.fsum(data) / size if detrend else 0
    signal = [(x - dc) * w for x, w in zip(data, weights, strict=True)]
    scale = math.fsum(weights)
    bins = []
    for k in range(size // 2 + 1):
        phasor = sum(x * cmath.exp(-1j * math.tau * k * i / size) for i, x in enumerate(signal))
        bins.append(phasor * (1 if k in [0, size // 2] else 2) / scale)
    return bins


def check_transform(rng, index):
    count = 64 if index % 2 == 0 else 128
    window = ["rect", "hann", "blackman-harris"][index % 3]
    detrend = index % 4 < 2
    step = rng.uniform(8e-6, 26e-6)
    start = rng.uniform(0, .0005)
    frequency = rng.uniform(320, 4200)
    amplitude = rng.uniform(.002, 2.4)
    angle = rng.uniform(-180, 180)
    deck = f"V1 out 0 SIN(1.23 {amplitude} {frequency} 0 0 {angle})\nR1 out 0 3k"
    flags = ["--remove-dc"] if detrend else []
    output = analyze("spectrum", deck, str(step), str(count), "v(out)", "--from", str(start), "--window", window, *flags)
    values = [1.23 + amplitude * math.sin(math.tau * frequency * (start + i * step) + math.radians(angle))
              for i in range(count)]
    reference = transform(values, window, detrend)
    for k, (expected, item) in enumerate(zip(reference, output["spectrum"]["bins"], strict=True)):
        close(item["frequency_hz"], k / (step * count), "bin")
        value = cmath.rect(item["peak"], math.radians(item["phase_deg"] or 0))
        assert abs(expected - value) < 3e-13, (index, k, expected, value)
        if item["peak"] > 0:
            close(item["db"], 20 * math.log10(item["peak"]), "decibels")
    return len(reference)


def check_limiter():
    circuit = "examples/limiter.cir"
    base = (ROOT / circuit).read_text().splitlines()
    deck = "\n".join(line for line in base if not line.startswith((".title", ".end")))
    count = 256
    interval = 0.002 / count
    for level in [.2, .75, 1.8]:
        replacement = deck.replace("SIN(0 1.8", f"SIN(0 {level}")
        samples = spice(replacement + "\n" + OPTIONS, "tran 0.1u 2m 0 0.1u", ["v(out)"])
        times = [interval * i for i in range(count)]
        expected = transform([v for v, in at_times(samples, times)], "rect", True)
        result = json.loads(invoke("distortion", circuit, "1k", "v(out)", "--cycles", "2", "--samples", "256",
                                   "--harmonics", "9", "--drive", "Vin", str(level), "--json"))
        assert len(result["harmonics"]) == 9
        for row in result["harmonics"]:
            value = cmath.rect(row["peak"], math.radians(row["phase_deg"] or 0))
            assert abs(value - expected[2 * row["order"]]) < 5e-7
        thd = math.hypot(*(abs(x) for x in expected[4:20:2])) / abs(expected[2])
        close(result["thd"], thd, "limiter distortion", rel=3e-5, absolute=2e-7)


def check_metrics():
    steps = ["step", "examples/ring.cir", "2u", "4m", "v(out)", "0", "1", "--band", "2%", "--tol", "1e-6"]
    ring = json.loads(invoke(*steps, "--json"))
    deck = "\n".join(line for line in (ROOT / "examples/ring.cir").read_text().splitlines() if not line.startswith("."))
    trace = spice(deck + "\n" + OPTIONS, "tran 0.25u 4m 0 0.25u", ["v(out)"])
    t_peak, peak = max(trace, key=lambda x: x[1])
    last_outside = max(t for t, value in trace if abs(value - 1) > .02)
    close(ring["peak"], peak, "ring peak", absolute=8e-5)
    close(ring["peak_s"], t_peak, "peak time", absolute=1.1e-6)
    close(ring["settled_s"], last_outside, "settling", absolute=1e-6)
    on = json.loads(invoke("timing", "examples/pulse.cir", "130u", "3m", "v(in)", "0", "3.3", "--edges", "--json"))
    assert len(on["cycles"]) == 5 and len(on["edges"]) == 12
    close(on["frequency_hz"], 2000, "pulse frequency")
    close(on["duty"], .504, "pulse duty")
    for edge in on["edges"]:
        close(edge["duration_s"], 1.6e-6, "10 to 90 percent edge")
    report = json.loads(invoke("measure", "examples/tones.cir", "1u", "1m", "v(out)", "p(rload)", "--json"))
    signal, power = report["signals"]
    energy = 1.5**2 + (1 + .03**2 + .04**2) / 2
    close(signal["mean"], 1.5, "DC")
    close(signal["rms"], math.sqrt(energy), "tone RMS", absolute=2e-6)
    close(power["integral"], energy / 10000 * .001, "energy", absolute=1e-16)
    args = ["spectrum", "examples/tones.cir", "15.625u", "256", "v(out)", "--window", "rect"]
    header, *rows = csv.reader(io.StringIO(invoke(*args, "--csv")))
    assert header == ["frequency [Hz]", "peak(v(out)) [V]", "db [dBV]", "phase [deg]"]
    assert len(rows) == 129 and [float(rows[k][0]) for k in [4, 8, 12]] == [1000, 2000, 3000]
    assert "THD 5%" in invoke("distortion", "examples/tones.cir", "1k", "v(out)", "--harmonics", "3")
    for bad in [["--edges"], ["--window", "rect"], ["--remove-dc", "--remove-dc"]]:
        invoke(*args, *bad, fail=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=9)
    parser.add_argument("--seed", type=int, default=74211)
    args = parser.parse_args()
    rng = Random(args.seed)
    bins = sum(check_transform(rng, i) for i in range(args.cases))
    check_metrics()
    check_limiter()
    print(f"Waveforms matched {bins} independent complex DFT bins, 27 ngspice harmonics, "
          "ring settling, pulse timing, RMS and energy")


if __name__ == "__main__":
    main()
