import json
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory

from reference import ROOT, analyze, invoke


def embedded(html):
    matches = re.findall(r'<script id="data" type="application/json">(.*?)</script>', html, re.S)
    assert len(matches) == 1 and "<" not in matches[0]
    return json.loads(matches[0])


def apply_settings(deck, changes):
    for change in changes:
        component, value = change["key"], change["raw"]
        if component.endswith("[peak]"):
            pattern = rf"^({component[:-6]} .*?SIN\(\S+ )\S+"
        else:
            pattern = rf"^({component} \S+ \S+ )\S+$"
        deck, n = re.subn(pattern, lambda m: m[1] + value, deck, flags=re.M | re.I)
        assert n == 1, change
    return deck


def check_runs(session):
    cells = runs = 0
    for study in session["studies"]:
        deck = (ROOT / "examples" / study["file"]).read_text()
        assert study["source"] == deck
        command, *args = study["analysis"].split()
        design = study["design"]
        if design:
            path = ROOT / "examples" / design["file"]
            assert design["source"] == path.read_text()
            report = json.loads(invoke("design", ROOT / "examples" / study["file"], path, "--top", "1", "--json"))
            assert design["report"] == report
            selected = study["runs"][design["selected_run"]]
            assert [float(c["raw"]) for c in selected["changes"]] == report["results"][0]["values"]
        measured = study["measured"]
        if measured:
            cells += 2 * len(measured["x"]) + len(measured["sigma"])
        for index, case in enumerate(study["runs"]):
            adjusted = apply_settings(deck, case["changes"])
            run = analyze(command, adjusted, *args)
            if measured:
                check = analyze("compare", adjusted, ROOT / "examples" / measured["file"])
                reference = check["readings"]["rows"]
                errors = measured["residuals"][index]
                assert measured["x"] == [r[0] for r in reference]
                assert measured["y"] == [r[1] for r in reference]
                assert errors["predictions"] == [r[2] for r in reference]
                assert errors["errors"] == [r[3] for r in reference] and errors["stats"] == check["stats"]
                assert measured["sigma"] == [r[4] for r in reference if len(r) == 6]
                cells += 2 * len(reference)
            if command == "noise":
                rows = run["spectrum"]["rows"]
                assert case["noise"] == run["sources"]
            elif command == "spectrum":
                rows = [[b["frequency_hz"], b["peak"], b["db"], b["phase_deg"]]
                        for b in run["spectrum"]["bins"]]
            else:
                rows = run["rows"]
            columns = [case["x"], *(c["values"] for c in case["channels"])]
            assert rows == [list(row) for row in zip(*columns, strict=True)], (command, case["label"])
            cells += len(rows) * len(columns)
            runs += 1
    assert (runs, cells) == (session["runs"], session["values"])
    print(f"All {cells:,} captured values match {runs} separate circuit runs")


def check_bundle(work):
    nested = work / "folder"
    nested.mkdir()
    deck = nested / "sweep.cir"
    attack = "</ScRiPt><img src=x> {{SCOPE_STYLE}} & α"
    deck.write_text(f".title {attack}\nVin in 0 1\nR1 in 0 1k\n.end\n")
    recipe = work / "demo.scope"
    recipe.write_text(
        f"title {attack}\nstudy descending Tap\ncircuit folder/sweep.cir\n"
        f"note {attack}\ndc Vin 5 0 6 i(r1)\ncompare {attack} | R1=2k\n"
    )
    target = nested / "reports" / "report.html"
    invoke("scope", recipe, target)
    saved = target.read_text()
    assert attack not in saved and saved.count("</script>") == 3 and "<script src=" not in saved
    restored = embedded(saved)
    assert restored == json.loads(invoke("scope", recipe, "--json"))
    assert restored["title"] == attack and restored["studies"][0]["source"] == deck.read_text()
    assert "already exists" in invoke("scope", recipe, target, fail=True)
    invoke("scope", recipe, target, "--assets", "web", "--replace")
    assert target.read_text() == saved
    bad = work / "assets"
    shutil.copytree(ROOT / "web", bad)
    path = bad / "scope.html"
    path.write_text(path.read_text().replace("{{SCOPE_DATA}}", ""))
    assert "SCOPE_DATA" in invoke("scope", recipe, target, "--assets", bad, "--replace", fail=True)
    assert "cannot read viewer" in invoke("scope", recipe, target, "--assets", nested, "--replace", fail=True)
    assert target.read_text() == saved
    target.write_text("preexisting")
    assert "already exists" in invoke("scope", recipe, target, fail=True)
    deck.write_text("Vin in 0 1\nRbroken in missing -1\n")
    message = invoke("scope", recipe, target, "--replace", fail=True)
    assert "study 'descending'" in message and "folder/sweep.cir" in message
    assert target.read_text() == "preexisting"
    print("Markup, missing assets, invalid templates and existing report checks passed")


def main():
    check_runs(json.loads(invoke("scope", "examples/lab.scope", "--json")))
    with TemporaryDirectory() as work:
        check_bundle(Path(work))


if __name__ == "__main__":
    main()
