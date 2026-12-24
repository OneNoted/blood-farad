import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { browse, serve } from "./browser.mjs"

const site = await serve(fileURLToPath(new URL("../../build/site", import.meta.url)), "/blood-farad/")
const text = (selector) => `document.querySelector("${selector}").textContent`
const line = (word) => `document.querySelector("#netlist").value.split("\\n").find((line) => line.startsWith("${word}"))`

try {
  await browse(async (page) => {
    const { run, until, drag, middle } = page
    const reads = (pattern) => until(`${pattern}.test(${text("#reading")})`)
    for (const [width, height] of [[1280, 800], [768, 1024], [390, 844], [360, 640]]) {
      await page.size(width, height)
      await page.open(`${site.url}#coil`)
      await reads("/^Overshoot 62 %/")

      await drag(await middle("#knob-rcoil input[type=range]"), width < 700 ? 26 : 45, 0)
      await reads("/^No overshoot/")
      assert.match(await run(line("Rcoil")), /tap (2\d\d|300)$/)
      await run(`document.querySelector("#reset").click()`)
      await reads("/^Overshoot 62 %/")

      const [x, y] = await middle("#probe-0")
      const [left, top] = await run(`(({ left, top }) => [left, top])(document.querySelector("#ink").getBoundingClientRect())`)
      await drag([x, y], left + 20 - x, top + 200 - y)
      await until(`document.querySelector("#channel-0 select").value === "i(vin)"`)

      await run(`document.querySelector("#netlist").value += "\\nRx out"; document.querySelector("#netlist").dispatchEvent(new Event("input"))`)
      await until(`${text("#fault")}.startsWith("Line 6:")`)
      await run(`document.querySelector("#netlist").value += " 0 1k"; document.querySelector("#netlist").dispatchEvent(new Event("input"))`)
      await until(`${text("#fault")} === "" && document.querySelector("#knob-rx") !== null`)

      for (const [circuit, reading] of [["clipper", "/^Distortion/"], ["doubler", "/^Output 7/"], ["filter", "/^Corner at 1.12 kHz/"], ["amplifier", "/^Gain 4.7/"], ["own", "/^v.out. from 0 V/"]]) {
        await run(`document.querySelector("[data-id=${circuit}]").click()`)
        await reads(reading)
        for (const view of ["frequency", "spectrum", "noise", "time"]) {
          await run(`document.querySelector("[data-view=${view}]").click()`)
          await page.sleep(150)
          assert.equal(await run(text("#fault")), "", `${circuit} ${view}`)
        }
        await reads(circuit === "filter" ? "/./" : reading)
      }
      assert(await run("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), "the page is too wide")
      console.log(`${width} × ${height}: circuits, sliders, probes, mistakes and views work`)
    }
    const hostile = 'x"><img/src/onerror=document.title=1>'
    const saved = { n: `V1 ${hostile} 0 1\nR1 ${hostile} 0 1k`, v: "time", w: 1e-3, p: [`v(${hostile})`] }
    await page.open(`${site.url}#own=${Buffer.from(JSON.stringify(saved)).toString("base64url")}`)
    await until(`${text("#fault")}.includes("is not a name")`)
    assert.equal(await run(`document.querySelectorAll("img[onerror]").length + document.title`), "0Farad: analog circuit simulator in your browser")

    for (const odd of [{ v: "constructor" }, { w: -1 }, { w: 1e300 }, { p: Array(9).fill("v(out)") }, { p: 1 }, { n: 5 }, null]) {
      await page.open(`${site.url}#coil=${Buffer.from(JSON.stringify(odd && { n: "V1 out 0 1", ...odd })).toString("base64url")}`)
      await until(`/^(v.out. stays at 1 V|Overshoot 62 %)/.test(${text("#reading")})`)
      assert(await run(`document.querySelectorAll(".probe").length <= 3`), JSON.stringify(odd))
    }

    await page.open(`${site.url}lab/`)
    await until(`document.querySelectorAll("#studies button").length === 16`)
    assert.deepEqual(page.faults, [])
    assert.deepEqual([...page.hosts].filter(Boolean), [new URL(site.url).host])
  })
} finally {
  site.close()
}
