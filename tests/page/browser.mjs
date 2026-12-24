import { spawn } from "node:child_process"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml" }

export async function serve(folder, prefix) {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname)
    const file = path.startsWith(prefix) ? path.slice(prefix.length) : ".."
    try {
      const body = await readFile(join(folder, file.endsWith("/") || file === "" ? `${file}index.html` : file))
      response.setHeader("content-type", TYPES[extname(file) || ".html"] ?? "application/octet-stream")
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  return { url: `http://127.0.0.1:${server.address().port}${prefix}`, close: () => server.close() }
}

export async function browse(use) {
  const folder = await mkdtemp(join(tmpdir(), "farad-"))
  const flags = ["--headless=new", "--no-first-run", "--disable-gpu", "--disable-extensions", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
  const browser = spawn(process.env.CHROME ?? "chromium", [...flags, "--remote-debugging-port=0", `--user-data-dir=${folder}/profile`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] })
  try {
    const address = await new Promise((done, fail) => {
      let text = ""
      browser.stderr.on("data", (part) => {
        text += part
        const found = /ws:\/\/\S+/.exec(text)
        if (found) done(found[0])
      })
      setTimeout(() => fail(new Error(`the browser did not start: ${text}`)), 20000).unref()
    })
    const socket = new WebSocket(address)
    await new Promise((done) => (socket.onopen = done))
    const waiting = new Map()
    const faults = []
    const hosts = new Set()
    socket.onmessage = ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data)
      if (id) waiting.get(id)(error ? Promise.reject(new Error(error.message)) : result)
      if (method === "Runtime.exceptionThrown") faults.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
      if (method === "Log.entryAdded" && params.entry.level === "error") faults.push(`${params.entry.text} ${params.entry.url ?? ""}`)
      if (method === "Network.requestWillBeSent") hosts.add(new URL(params.request.url).host)
    }
    let count = 0
    const ask = (method, params = {}, sessionId) =>
      new Promise((done) => {
        waiting.set(++count, done)
        socket.send(JSON.stringify({ id: count, method, params, sessionId }))
      })
    const { targetId } = await ask("Target.createTarget", { url: "about:blank" })
    const { sessionId } = await ask("Target.attachToTarget", { targetId, flatten: true })
    const send = (method, params) => ask(method, params, sessionId)
    for (const domain of ["Page", "Runtime", "Log", "Network"]) await send(`${domain}.enable`)
    const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
    const run = async (expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    }
    const mouse = (type, x, y) =>
      send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 })
    const middle = (selector) =>
      run(`(({ left, top, width, height }) => [left + width / 2, top + height / 2])(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`)
    return await use({
      faults, hosts, send, sleep, run, middle,
      size: (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 }),
      async open(url) {
        await send("Page.navigate", { url: "about:blank" })
        await send("Page.navigate", { url })
        await sleep(300)
      },
      async until(expression) {
        for (let turn = 0; turn < 200; turn++) {
          if (await run(expression).catch(() => false)) return
          await sleep(50)
        }
        throw new Error(`never became true: ${expression}`)
      },
      async drag([x, y], dx, dy) {
        await mouse("mouseMoved", x, y)
        await mouse("mousePressed", x, y)
        for (let step = 1; step <= 10; step++) {
          await mouse("mouseMoved", x + (dx * step) / 10, y + (dy * step) / 10)
          await sleep(16)
        }
        await mouse("mouseReleased", x + dx, y + dy)
      },
    })
  } finally {
    browser.kill()
    await new Promise((done) => browser.once("exit", done))
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
