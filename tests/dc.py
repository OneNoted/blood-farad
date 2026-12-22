import argparse
from pathlib import Path
from random import Random

from reference import analyze, close, invoke, spice, ROOT


def generate(rng):
    nodes = ["0", "hi", *[f"n{i}" for i in range(rng.randint(3, 10))]]
    edges = [f"Vs hi 0 {rng.uniform(-5, 5):.9g}"]
    for i, node in enumerate(nodes[2:], 2):
        sink = rng.choice(nodes[:i])
        edges.append(f"Rbias{i} {node} {sink} {10 ** rng.uniform(2, 6):.9g}")
    for i in range(rng.randint(3, 20)):
        a, b = rng.sample(nodes, 2)
        edges.append(f"R{i} {a} {b} {10 ** rng.uniform(1, 6):.9g}")
    for i in range(3):
        a, b = rng.sample(nodes, 2)
        edges.append(f"I{i} {a} {b} {rng.uniform(-1e-4, 1e-4):.9g}")
    for i, node in enumerate(rng.sample(nodes[2:], rng.randint(0, 3))):
        edges.append(f"Vfloat{i} {node} hi {rng.uniform(-1, 1):.9g}")
    a, b = rng.sample(nodes, 2)
    edges.extend([
        f"E1 ea 0 {a} {b} {rng.uniform(-5, 5):.9g}",
        f"G1 ga 0 {b} {a} {rng.uniform(-0.002, 0.002):.9g}",
        f"F1 fa 0 Vs {rng.uniform(-3, 3):.9g}",
        f"H1 ha 0 Vs {rng.uniform(-20, 20):.9g}",
        "Rear ea ga 4700", "Rgout ga 0 2200", "Rfout fa 0 330", "Rhout ha 0 2200",
    ])
    rng.shuffle(edges)
    return "\n".join(edges)


def compare(deck):
    result = analyze("op", deck)
    elements = [s.lower().split() for s in deck.splitlines()]
    names = sorted({s for row in elements for s in row[1:3]} - {"0"})
    vectors = [f"v({n})" for n in names]
    for part, *_ in elements:
        field = "current" if part.startswith("i") else "i"
        vectors.append(f"@{part}[{field}]")
    [row] = spice(deck, "op", vectors)
    assert len(row) == len(vectors) + 1
    volts = dict(zip(names, row[1:1 + len(names)], strict=True), **{"0": 0.0})
    assert len(result["nodes"]) == len(volts)
    for node in result["nodes"]:
        close(node["volts"], volts[node["name"]], node["name"])
    power = 0.0
    peak = 0.0
    for part, ref, spec in zip(result["parts"], row[1 + len(names):], elements, strict=True):
        name, first, second, *_ = spec
        assert name == part["name"]
        drop = volts[first] - volts[second]
        close(part["volts"], drop, name + " drop")
        close(part["amps"], ref, name + " current")
        close(part["watts"], ref * drop, name + " power", absolute=2e-10)
        peak = max(peak, abs(ref))
        power += abs(ref * drop)
    assert abs(result["balance_watts"]) < 1e-11 * max(power, 1.0)
    assert result["max_kcl_amps"] < 1e-11 * max(peak, 1.0)
    assert result["residual"] < 1e-12
    return len(names), len(elements)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=int, default=30)
    parser.add_argument("--seed", type=int, default=14387)
    args = parser.parse_args()
    rng = Random(args.seed)
    count = branches = 0
    bridge = Path(ROOT, "examples/bridge.cir").read_text().splitlines()
    circuits = ["\n".join(s for s in bridge if not s.startswith("."))]
    feedback = Path(ROOT, "examples/feedback.cir").read_text().splitlines()
    circuits.append("\n".join(s for s in feedback if not s.startswith(".")))
    circuits.extend(generate(rng) for _ in range(args.cases))
    for i, deck in enumerate(circuits):
        try:
            n, b = compare(deck)
        except Exception as err:
            raise AssertionError(f"case {i} seed {args.seed}\n{deck}") from err
        count += n
        branches += b
    assert "cannot read" in invoke("op", "no-circuit.cir", fail=True)
    assert "expected op" in invoke("op", "examples/bridge.cir", "--typo", fail=True)
    print(f"DC matched ngspice on {len(circuits)} circuits, {count} node voltages and {branches} branches")


if __name__ == "__main__":
    main()
