import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile, readdir } from "node:fs/promises"
import { load, FaradError } from "../wasm/farad.js"

const root = new URL("../", import.meta.url)
const read = (path) => readFile(new URL(path, root))
const farad = await load(new Uint8Array(await read("build/farad.wasm")))
const names = (await readdir(new URL("examples/", root))).filter((name) => /\.(cir|csv|design)$/.test(name))
const files = await Promise.all(names.map(async (name) => ({ name, text: String(await read(`examples/${name}`)) })))
const native = (...args) =>
  JSON.parse(execFileSync("build/farad", [...args, "--json"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }))

for (const { name, text } of files.filter((file) => file.name.endsWith(".cir")))
  assert.deepEqual(farad.operate(text), native("op", `examples/${name}`), name)
assert.deepEqual(farad.session(String(await read("examples/lab.scope")), files), native("scope", "examples/lab.scope"))

const ring = files.find((file) => file.name === "ring.cir").text
const began = performance.now()
for (let ohms = 20; ohms < 120; ohms++) farad.run(ring, "tran 4u 3m v(out) i(lcoil) --tol 1e-5", `Rcoil=${ohms}`)
const each = (performance.now() - began) / 100
const { curves } = farad.run(ring, "tran 4u 3m v(out)", "Rcoil=85")
assert.equal(curves.x.length, curves.channels[0].values.length)
assert.throws(() => farad.operate("V1 a 0 1\nR1 a 0 x"), (error) => error instanceof FaradError && error.line === 2)
console.log(`module and program agree on ${names.length} files, one transient takes ${each.toFixed(1)} ms`)
