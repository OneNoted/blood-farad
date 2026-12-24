import { load, FaradError } from "./farad.js"

const start = () => load(fetch("farad.wasm"))
let engine = start()

const attempt = (farad, { netlist, plan }) => {
  const began = performance.now()
  try {
    return { ...farad.run(netlist, plan), ms: performance.now() - began }
  } catch (error) {
    if (error instanceof FaradError) return { error: error.message, line: error.line }
    engine = start()
    return { error: "The simulator stopped. It has been started again." }
  }
}

engine.then(() => postMessage({ ready: true }))
addEventListener("message", async ({ data }) => {
  const farad = await engine
  postMessage({ id: data.id, answers: data.runs.map((run) => attempt(farad, run)) })
})
