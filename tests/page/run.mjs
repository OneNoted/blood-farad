import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const root = new URL("../../", import.meta.url)
const page = await readFile(new URL("build/farad.html", root), "utf8")
const checks = await readFile(new URL("tests/page/checks.js", root), "utf8")
const embedded = JSON.parse(/<script id="data" type="application\/json">(.*?)<\/script>/s.exec(page)[1])
const printed = execFileSync("build/farad", ["scope", "examples/lab.scope", "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 })
assert.deepEqual(embedded, JSON.parse(printed))

const folder = await mkdtemp(join(tmpdir(), "farad-"))
try {
  const file = join(folder, "page.html")
  await writeFile(file, page.replace("</body>", () => `<script>${checks}</script></body>`))
  for (const [width, height] of [[1366, 850], [1024, 768], [390, 844], [320, 680]]) {
    const dom = execFileSync(
      process.env.CHROME ?? "chromium",
      [
        "--headless=new", "--no-first-run", "--disable-gpu", "--disable-extensions", "--disable-background-networking",
        `--user-data-dir=${join(folder, "profile")}`, `--window-size=${width},${height}`,
        "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(file).href,
      ],
      { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"], timeout: 60000 },
    )
    const found = /<pre id="test-results">(.*?)<\/pre>/s.exec(dom)
    assert(found, "the page never finished its checks")
    const result = JSON.parse(found[1].replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"))
    assert.deepEqual(result.errors, [], `at ${width} × ${height}`)
    assert(result.checks > 200)
    console.log(`${width} × ${height}: ${result.checks} checks`)
  }
} finally {
  await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
