import csv
import io
import json
import math
import re

from reference import ROOT, close, invoke, spice


def compare(name, component, first, last, step, probes, vectors):
    path = ROOT / f"examples/{name}.cir"
    deck = "\n".join(s for s in path.read_text().splitlines() if not s.startswith("."))
    settings = "save all " + " ".join(x for x in vectors if x.startswith("@"))
    reference = spice(deck, f"dc {component} {first} {last} {step}", vectors, settings=settings)
    count = round((last - first) / step) + 1
    args = ["dc", path, component, str(first), str(last), str(count), *probes]
    result = json.loads(invoke(*args, "--json"))
    rows = result["rows"]
    assert len(rows) == count == len(reference)
    assert [c["name"] for c in result["columns"]] == [component, *probes]
    csv_rows = list(csv.reader(io.StringIO(invoke(*args, "--csv"))))
    assert csv_rows[0] == [f'{c["name"]} [{c["unit"]}]' for c in result["columns"]]
    for i, (row, fields, expected) in enumerate(zip(rows, csv_rows[1:], reference, strict=True)):
        assert row == list(map(float, fields))
        for col, value, ref in zip(result["columns"], row, expected, strict=True):
            close(value, ref, f"{name} sample {i} {col['name']}")
    return count


def main():
    version = re.search(r'version: "([^"]+)"', (ROOT / "package.blood").read_text()).group(1)
    assert invoke("--version").strip() == f"farad {version}"
    count = compare("bridge", "rprobe", 8000, 12000, 25,
                    ["v(sense,ref)", "i(rmeter)", "i(vrail)"], ["v(sense,ref)", "@rmeter[i]", "i(vrail)"])
    count += compare("feedback", "vin", 0.3, -0.3, -0.005,
                     ["v(out)", "i(eamp)", "p(rload)"], ["v(out)", "i(eamp)", "@rload[p]"])
    deck = "examples/feedback.cir"
    table = json.loads(invoke("dc", deck, "Eamp", "10", "1Meg", "41", "--log", "v(out)", "--json"))
    for i, (setting, result) in enumerate(table["rows"]):
        assert math.isclose(setting, 10 ** (1 + i / 8))
        assert math.isclose(result, 0.2 * setting / (1.01 + 0.1 * setting), rel_tol=1e-10)
    for args, why in [
        (["dc", deck, "Rout", "0", "1k", "10", "v(out)"], "positive"),
        (["dc", deck, "Vin", "0", "1", "1", "v(out)"], "point count"),
        (["dc", deck, "Vin", "0", "1", "201", "--log", "v(out)"], "logarithmic"),
        (["probe", deck, "v(out)", "v(OUT,0)"], "duplicate"),
        (["probe", deck, "i(eamp)", "--csv", "--json"], "one output"),
    ]:
        assert why in invoke(*args, fail=True)
    print(f"DC sweep matched {count} ngspice rows in CSV and JSON plus 41 closed-form feedback gains")


if __name__ == "__main__":
    main()
