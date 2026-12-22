from html import unescape
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from session import embedded, invoke


def run_browser(chrome, folder, page, width, height):
    args = [
        chrome, "--headless", "--no-first-run", "--no-default-browser-check",
        "--disable-background-networking", "--disable-component-update", "--disable-sync",
        "--disable-gpu", "--disable-extensions", "--disable-dev-shm-usage",
        f"--user-data-dir={folder / 'profile'}", f"--window-size={width},{height}",
        "--virtual-time-budget=3000", "--dump-dom", page.as_uri(),
    ]
    completed = subprocess.run(args, text=True, capture_output=True, timeout=30)
    match = re.search(r'<pre id="test-results">(.*?)</pre>', completed.stdout, re.S)
    if not match or completed.returncode:
        raise AssertionError((completed.stderr[-500:], completed.stdout[-200:]))
    result = json.loads(unescape(match.group(1)))
    if result["errors"] or result["checks"] < 200:
        raise AssertionError((width, height, result["checks"], result["errors"][:8]))
    print(f"{width} × {height}   {result['checks']} browser checks")
    return result["checks"]


def main():
    chrome = os.getenv("CHROMIUM") or shutil.which("chromium") or shutil.which("google-chrome")
    if not chrome:
        raise SystemExit("Install Chromium or set CHROMIUM to a browser executable")
    html = Path(sys.argv[1]).read_text()
    assert embedded(html) == json.loads(invoke("scope", "examples/lab.scope", "--json"))
    script = Path(__file__).with_name("scope-check.js").read_text()
    with TemporaryDirectory() as work:
        folder = Path(work)
        page = folder / "test.html"
        page.write_text(html.replace("</body>", f"<script>{script}</script></body>"))
        sizes = [(1366, 850), (1024, 768), (390, 844), (320, 680)]
        checks = sum(run_browser(chrome, folder, page, w, h) for w, h in sizes)
        print(f"{checks} checks passed with local HTML and a temporary browser profile")


if __name__ == "__main__":
    main()
