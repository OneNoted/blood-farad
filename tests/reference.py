import json
import math
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
FARAD = ["transfusion", "run", "--"]


def invoke(*args, fail=False):
    run = subprocess.run([*FARAD, *args], cwd=ROOT, text=True, capture_output=True, timeout=60)
    if fail:
        if run.returncode != 2 or run.stdout or "farad:" not in run.stderr:
            raise AssertionError((args, run.returncode, run.stdout, run.stderr))
        return run.stderr
    if run.returncode or run.stderr:
        raise AssertionError((args, run.returncode, run.stdout, run.stderr))
    return run.stdout


def analyze(command, deck, *args):
    with TemporaryDirectory() as work:
        circuit = Path(work, "test.cir")
        circuit.write_text(deck + "\n")
        return json.loads(invoke(command, circuit, *args, "--json"))


def spice(deck, analysis, vectors, *, settings=""):
    with TemporaryDirectory() as work:
        source = "\n".join([
            "Independent numerical check",
            deck,
            ".control",
            "set numdgt=17",
            "set wr_singlescale",
            settings,
            analysis,
            "wrdata result.dat " + " ".join(vectors),
            "quit",
            ".endc",
            ".end",
            "",
        ])
        Path(work, "test.cir").write_text(source)
        env = dict(os.environ, HOME=work, LC_ALL="C")
        result = subprocess.run(["ngspice", "-n", "-b", "test.cir"], text=True, cwd=work,
                                capture_output=True, env=env, timeout=30)
        path = Path(work, "result.dat")
        if result.returncode or not path.is_file() or "Error:" in result.stderr or "aborted" in result.stderr:
            raise AssertionError((source, result.stdout, result.stderr))
        rows = [list(map(float, s.split())) for s in path.read_text().splitlines() if s.strip()]
        if not rows or any(not math.isfinite(x) for row in rows for x in row):
            raise AssertionError(("invalid reference data", source))
        return rows


def close(got, expected, label, *, rel=2e-8, absolute=2e-11):
    if not math.isclose(got, expected, rel_tol=rel, abs_tol=absolute):
        raise AssertionError(f"{label} measured {got:.15g}, ngspice {expected:.15g}")
