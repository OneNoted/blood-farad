import { circuits } from "./circuits.js"
import { draw, nearest, spotOf } from "./drawing.js"
import { connect } from "./engine.js"
import { parse, readNumber, replace, say, shapeOf, stops, writeNumber } from "./netlist.js"
import { Screen } from "./screen.js"

const $ = (selector) => document.querySelector(selector)
const bench = $("#bench")
const sheet = $("#drawing")
const ink = $("#ink")
const cables = $("#cables")
const editor = $("#netlist")
const TRACES = ["#ffb65c", "#55ebc7", "#c3a2ff"]
const CABLES = ["#c96a12", "#00836d", "#7a52cf"]
const WINDOWS = [-5, -4, -3, -2, -1, 0].flatMap((power) => [1, 1.5, 2, 3, 4, 5, 6, 8].map((digit) => Number(`${digit}e${power}`)))
const VIEWS = ["time", "frequency", "spectrum", "noise"]
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches

const state = { circuit: circuits[0], text: "", view: "time", window: 3e-3, probes: [], fault: null }
let parsed = parse("")
let drawing
let ghost = { key: "", answer: null }
let ready = false
let touched = false
const centres = new Map()
const moving = new Map()

const channelsOf = (outcome) => outcome.curves.channels
const id = (item) => circuits.find((circuit) => circuit.id === item)

const engine = connect({
  ready() {
    ready = true
    $("#reading").textContent = ""
    bench.classList.add("ready")
    simulate()
    if (!location.hash && !calm) setTimeout(rehearse, 900)
  },
  broken() {
    $("#reading").textContent = ""
    complain({ error: "This browser could not start the simulator. It needs WebAssembly and module workers." })
  },
})
const screen = new Screen($("#plot"), (text) => ($("#spoken").textContent = text ?? ""))

function numbers() {
  const window = state.window
  const from = 10 ** Math.floor(Math.log10(0.3 / window))
  return {
    window: writeNumber(window), step: writeNumber(window / 1000), from: writeNumber(from), to: writeNumber(from * 1000),
    knob: (name) => parsed.knobs.find((item) => item.id === name)?.value,
  }
}

function plansFor(view, signals) {
  const { window, step, from, to } = numbers()
  const list = signals.join(" ")
  if (view === "frequency") return [`ac ${from} ${to} 201 ${list}`]
  if (view === "spectrum") return signals.map((signal) => `spectrum ${writeNumber(state.window / 1024, 9)} 1024 ${signal}`)
  if (view === "noise") return signals.filter((signal) => signal.startsWith("v")).map((signal) => `noise ${from} ${to} 121 ${signal}`)
  return [`tran ${step} ${window} ${list}`]
}

const signalsNow = () => [...new Set(state.probes.map((probe) => probe.signal))]
const familiar = () => state.circuit.layout && shapeOf(parsed) === shapeOf(parse(state.circuit.text))

function command() {
  const name = `${parsed.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "circuit"}.cir`
  const [plan] = plansFor(state.view, signalsNow())
  if (!plan) return { name, line: "" }
  const [verb, ...rest] = plan.split(" ")
  const quoted = rest.map((word) => (word.includes("(") ? `'${word}'` : word)).join(" ")
  return { name, line: `farad ${verb} ${name} ${quoted}` }
}

function simulate() {
  const { line } = command()
  $("#command").textContent = line
  if (!ready) return
  const signals = signalsNow()
  const plans = plansFor(state.view, signals)
  if (!plans.length) return complain({ error: "Noise needs a probe on a wire. Put one on a node." })
  const live = replace(state.text, [...moving].flatMap(([key, value]) => {
    const knob = parsed.knobs.find((item) => item.id === key)
    return knob ? [{ knob, word: writeNumber(value, 5) }] : []
  }))
  const runs = plans.map((plan) => ({ netlist: live, plan }))
  const { measure } = state.circuit
  const measured = measure && familiar()
  if (measured) runs.push({ netlist: live, plan: measure.plan(numbers()) })
  const base = plansFor(state.view, signals.slice(0, 1))[0]
  const key = `${state.circuit.id} ${base}`
  const fresh = ghost.key !== key && state.circuit.id !== "own"
  if (fresh) runs.push({ netlist: state.circuit.text, plan: base })
  const [view, window] = [state.view, state.window]
  engine.ask(runs, (answers) => {
    if (fresh) ghost = { key, answer: answers.pop() }
    const reading = measured ? answers.pop() : null
    const failed = answers.find((answer) => answer.error)
    if (failed) return complain(failed)
    praise()
    present({ view, window, answers, old: ghost.key === key ? ghost.answer : null })
    tell(view, reading, answers)
  })
}

function present({ view, window, answers, old }) {
  const [first] = answers
  const { from, to } = numbers()
  const lanes = new Map()
  const add = (channel, x, unit, options) => {
    const key = `${view} ${unit} ${options.kind ?? ""}`
    if (!lanes.has(key)) lanes.set(key, { key, unit, weight: 2, series: [], ...options })
    const slot = state.probes.findIndex((probe) => probe.signal === channel.signal.name)
    if (slot < 0) return
    lanes.get(key).series.push({ name: channel.signal.name, x, y: channel.values, colour: options.before ? "#c4dbe6" : TRACES[slot], before: options.before })
  }
  const collect = (outcome, before) => {
    if (!outcome || outcome.error) return
    const { x } = outcome.curves
    for (const channel of channelsOf(outcome)) {
      const unit = channel.signal.unit.replace("ohm", "Ω")
      if (view === "time") add(channel, x, unit, { before })
      if (view === "frequency" && channel.view === "db") add(channel, x, unit, { before })
      if (view === "frequency" && channel.view === "phase") add(channel, x, "°", { before, weight: 1 })
      if (view === "spectrum" && channel.view === "db") add(channel, x, unit, { before, floor: 100, bins: true })
      if (view === "noise" && channel.view === "output_density") add(channel, x, unit, { before, log: true })
    }
  }
  for (const answer of answers) collect(answer, false)
  const same = state.text === state.circuit.text && moving.size === 0
  if (!same) collect(old, true)
  const axis = {
    time: { unit: "s", range: [0, window] },
    spectrum: { unit: "Hz", range: [0, 80 / window] },
  }[view] ?? { unit: "Hz", log: true, range: [readNumber(from), readNumber(to)] }
  screen.show({ axis, lanes: [...lanes.values()].filter((lane) => lane.series.some((series) => !series.before)) })
  bench.classList.toggle("changed", !same && old !== null)
  const total = answers.reduce((sum, answer) => sum + answer.ms, 0)
  $("#speed").textContent = `${first.curves.x.length} points in ${total < 10 ? total.toFixed(1) : Math.round(total)} ms`
}

function tell(view, reading, answers) {
  const output = $("#reading")
  if (view === "noise") {
    const { noise, curves } = answers[0]
    const total = curves.channels.find((channel) => channel.view === "output_rms").values.at(-1)
    const [top] = [...noise].sort((a, b) => b.variance_share - a.variance_share)
    output.textContent = `Noise ${say(total, "V", 2)} RMS, ${Math.round(100 * top.variance_share)} % of it from ${top.name}`
    return
  }
  if (reading && !reading.error && (view !== "frequency" || state.circuit.view === view)) {
    output.textContent = state.circuit.measure.say(reading.curves, numbers().knob)
    return
  }
  const channel = channelsOf(answers[0]).find((item) => view !== "frequency" || item.view === "db")
  const values = channel.values.filter(Number.isFinite)
  if (view === "frequency") {
    const top = Math.max(...values)
    const { x } = answers[0].curves
    output.textContent = `${channel.signal.name} is highest at ${say(x[channel.values.indexOf(top)], "Hz")}, ${say(top, "dB")}`
    return
  }
  const unit = channel.signal.unit
  const [low, high] = [say(Math.min(...values), unit), say(Math.max(...values), unit)]
  output.textContent = low === high ? `${channel.signal.name} stays at ${low}` : `${channel.signal.name} from ${low} to ${high}`
}

function complain({ error, line }) {
  state.fault = line ?? 0
  $("#fault").textContent = error.replace(/^line \d+: /, line ? `Line ${line}: ` : "")
  bench.classList.add("wrong")
  mark(line ? line - 1 : null, true)
}

function praise() {
  if (state.fault === null) return
  state.fault = null
  $("#fault").textContent = ""
  bench.classList.remove("wrong")
  mark(null)
}

function mark(row, wrong = false) {
  const bar = $("#mark")
  bar.hidden = row === null
  bar.classList.toggle("bad", wrong)
  bar.style.setProperty("--row", row ?? 0)
  bar.style.setProperty("--scroll", `${editor.scrollTop}px`)
}

function measureSheet() {
  const width = sheet.clientWidth
  const chip = width < 520 ? 56 : 104
  sheet.style.setProperty("--chip", `${chip}px`)
  drawing = draw(parsed, familiar() ? state.circuit : null, width, chip)
  sheet.style.height = `${drawing.height}px`
  ink.setAttribute("viewBox", `0 0 ${width} ${drawing.height}`)
  ink.innerHTML = drawing.markup
  placeKnobs()
  for (const probe of state.probes) probe.at = null
  placeProbes()
}

function knobField(knob) {
  const field = document.createElement("div")
  field.className = "field"
  field.innerHTML = `<button type="button" class="value" title="Click to type a value"></button><input type="range" step="1" min="0">`
  const [value, slider] = field.children
  const list = () => stops(knob.unit, centres.get(knob.id))
  slider.addEventListener("input", () => {
    stopRehearsal()
    turn(knob.id, list()[slider.value])
  })
  slider.addEventListener("focus", () => mark(parsed.knobs.find((item) => item.id === knob.id)?.row ?? null))
  slider.addEventListener("blur", () => state.fault === null && mark(null))
  let from = null
  value.addEventListener("pointerdown", (event) => {
    from = { x: event.clientX, index: Number(slider.value), moved: false }
    value.setPointerCapture(event.pointerId)
  })
  value.addEventListener("pointermove", (event) => {
    if (!from) return
    const shift = event.clientX - from.x
    from.moved ||= Math.abs(shift) > 3
    if (!from.moved) return
    stopRehearsal()
    const all = list()
    const index = Math.round(from.index + (shift / slider.clientWidth) * (all.length - 1))
    turn(knob.id, all[Math.min(all.length - 1, Math.max(0, index))])
  })
  value.addEventListener("pointercancel", () => (from = null))
  value.addEventListener("click", () => {
    const moved = from?.moved
    from = null
    if (!moved) type(knob.id, value)
  })
  return field
}

function type(key, value) {
  stopRehearsal()
  const knob = parsed.knobs.find((item) => item.id === key)
  const input = document.createElement("input")
  input.className = "typed"
  input.value = knob.word.text
  input.setAttribute("aria-label", `${knob.name}, new value`)
  value.after(input)
  value.hidden = true
  input.select()
  let open = true
  const done = (keep) => {
    if (!open) return
    open = false
    const next = readNumber(input.value.trim().replace(/\s+/g, ""))
    input.remove()
    value.hidden = false
    if (keep && next > 0) {
      centres.set(key, next)
      turn(key, next)
    }
    value.focus()
  }
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") done(true)
    if (event.key === "Escape") done(false)
  })
  input.addEventListener("blur", () => done(true))
}

function placeKnobs() {
  const wanted = new Set(drawing.knobs.map(({ part }) => `knob-${part.id}`))
  for (const old of sheet.querySelectorAll(".knob")) if (!wanted.has(old.id)) old.remove()
  for (const { part, x, y, side } of drawing.knobs) {
    let box = document.getElementById(`knob-${part.id}`)
    if (box && box.querySelectorAll(".field").length !== part.knobs.length) {
      box.remove()
      box = null
    }
    if (!box) {
      box = document.createElement("div")
      box.id = `knob-${part.id}`
      box.append(Object.assign(document.createElement("span"), { className: "part" }), ...part.knobs.map(knobField))
      sheet.append(box)
    }
    box.className = `knob ${side}`
    box.style.left = `${x}px`
    box.style.top = `${y}px`
    box.firstChild.textContent = part.name
  }
  readKnobs()
}

function readKnobs() {
  for (const part of parsed.parts) {
    const fields = document.getElementById(`knob-${part.id}`)?.querySelectorAll(".field") ?? []
    for (const [k, field] of [...fields].entries()) {
      const knob = part.knobs[k]
      if (!knob) continue
      const centre = centres.get(knob.id)
      if (!centre || knob.value > centre * 10.5 || knob.value < centre / 10.5) centres.set(knob.id, knob.value)
      const list = stops(knob.unit, centres.get(knob.id))
      const [value, slider] = [field.querySelector(".value"), field.querySelector("[type=range]")]
      const text = say(knob.value, knob.unit, 4)
      value.textContent = text
      value.setAttribute("aria-label", `${knob.name} ${text}, type another value`)
      slider.max = list.length - 1
      slider.value = list.reduce((best, item, i) => (Math.abs(Math.log(item / knob.value)) < Math.abs(Math.log(list[best] / knob.value)) ? i : best), 0)
      slider.setAttribute("aria-label", `${knob.name}${knob.unit === "Hz" ? " frequency" : ""}`)
      slider.setAttribute("aria-valuetext", text)
    }
  }
}

function turn(key, value) {
  const knob = parsed.knobs.find((item) => item.id === key)
  if (!knob || knob.value === value) return
  if (!moving.has(key)) moving.set(key, knob.value)
  state.text = replace(state.text, [{ knob, word: writeNumber(value) }])
  parsed = parse(state.text)
  editor.value = state.text
  mark(knob.row)
  readKnobs()
  glide()
}

let gliding = false
function glide() {
  if (gliding) return
  gliding = true
  const frame = () => {
    for (const [key, value] of moving) {
      const goal = parsed.knobs.find((item) => item.id === key)?.value
      const left = goal ? Math.log(goal / value) : 0
      if (calm || Math.abs(left) < 0.004) moving.delete(key)
      else moving.set(key, value * Math.exp(left * 0.38))
    }
    simulate()
    gliding = moving.size > 0
    if (gliding) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

let rehearsal = null
function rehearse() {
  if (touched || state.circuit.id !== "coil" || document.hidden) return
  const list = stops("Ω", 30)
  const start = list.indexOf(30)
  const stop = list.indexOf(200)
  const began = performance.now()
  const box = document.getElementById("knob-rcoil")
  box.classList.add("shown")
  const frame = (now) => {
    const t = Math.min(1, (now - began) / 3600)
    const there = t < 0.45 ? t / 0.45 : t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
    const eased = there * there * (3 - 2 * there)
    turn("rcoil.value", list[Math.round(start + (stop - start) * eased)])
    if (t < 1) rehearsal = requestAnimationFrame(frame)
    else stopRehearsal()
  }
  rehearsal = requestAnimationFrame(frame)
}

function stopRehearsal() {
  touched = true
  if (rehearsal === null) return
  cancelAnimationFrame(rehearsal)
  rehearsal = null
  document.getElementById("knob-rcoil")?.classList.remove("shown")
  mark(null)
}
for (const kind of ["pointerdown", "keydown"]) addEventListener(kind, stopRehearsal, { capture: true })

function placeProbes() {
  const area = bench.getBoundingClientRect()
  const paper = sheet.getBoundingClientRect()
  const [ox, oy] = [paper.left - area.left, paper.top - area.top]
  cables.setAttribute("viewBox", `0 0 ${area.width} ${area.height}`)
  let markup = ""
  const taken = []
  for (const [k, probe] of state.probes.entries()) {
    const handle = $(`#probe-${k}`)
    const spot = probe.at ?? spotOf(drawing, probe.signal) ?? [40 + 60 * k, 40]
    let [x, y, lean = spot[0] > sheet.clientWidth / 2 ? -1 : 1] = spot
    if (!probe.at) while (taken.some(([a, b]) => Math.hypot(a - x, b - y) < 16)) x += 18
    taken.push([x, y])
    const [tx, ty] = [ox + x, oy + y]
    const jack = $(`#channel-${k} .jack`).getBoundingClientRect()
    const [jx, jy] = [jack.left - area.left + jack.width / 2, jack.top - area.top + jack.height / 2]
    const tilt = -lean * 24
    const reach = 46
    const [sx, sy] = [tx + Math.sin((-tilt * Math.PI) / 180) * reach, ty + Math.cos((tilt * Math.PI) / 180) * reach]
    const drop = Math.max(24, jy - sy)
    markup += `<g style="--cable:${CABLES[k]}"><path class="cable" d="M${sx} ${sy}C${sx + lean * 12} ${sy + drop * 0.95} ${jx} ${jy - drop * 0.5} ${jx} ${jy}"/>
      <g transform="translate(${tx} ${ty}) rotate(${tilt})"><path class="hook" d="M0 0V14"/><rect class="grip" x="-5.500" y="11" width="11" height="30" rx="4"/><path class="hook" d="M0 41V46"/><circle class="tip" r="4.500"/></g></g>`
    handle.style.left = `${tx + (sx - tx) * 0.55}px`
    handle.style.top = `${ty + (sy - ty) * 0.55}px`
    handle.setAttribute("aria-label", `Probe ${k + 1} on ${probe.signal}. Arrow keys move it to another signal.`)
  }
  cables.innerHTML = markup
}

const everySignal = () => [...parsed.nodes.map((node) => `v(${node})`), ...parsed.parts.map((part) => `i(${part.id})`)]

function plug(k, signal, at = null) {
  const probe = state.probes[k]
  const changed = probe.signal !== signal
  Object.assign(probe, { signal, at })
  if (changed) {
    $(`#channel-${k} select`).value = signal
    simulate()
  }
  placeProbes()
}

function buildChannels() {
  for (const old of bench.querySelectorAll(".probe")) old.remove()
  const strip = $("#channels")
  strip.replaceChildren()
  const all = everySignal()
  for (const [k, probe] of state.probes.entries()) {
    const channel = document.createElement("div")
    channel.className = "channel"
    channel.id = `channel-${k}`
    channel.style.setProperty("--trace", TRACES[k])
    channel.innerHTML = `<i class="jack"></i><select aria-label="Signal of probe ${k + 1}"></select>`
    const select = channel.lastChild
    select.append(...all.map((signal) => new Option(signal, signal, false, signal === probe.signal)))
    select.addEventListener("change", () => plug(k, select.value))
    if (k > 0) {
      const off = Object.assign(document.createElement("button"), { type: "button", className: "off", title: `Take probe ${k + 1} off` })
      off.setAttribute("aria-label", off.title)
      off.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2 10 10M10 2 2 10"/></svg>`
      off.addEventListener("click", () => {
        state.probes.splice(k, 1)
        buildChannels()
        placeProbes()
        simulate()
      })
      channel.append(off)
    }
    strip.append(channel)
    bench.append(probeHandle(k))
  }
  if (state.probes.length < TRACES.length) {
    const more = Object.assign(document.createElement("button"), { type: "button", className: "more", textContent: "Add probe" })
    more.addEventListener("click", () => {
      const used = signalsNow()
      state.probes.push({ signal: everySignal().find((signal) => !used.includes(signal)) ?? used[0], at: null })
      buildChannels()
      placeProbes()
      simulate()
    })
    strip.append(more)
  }
}

function probeHandle(k) {
  const handle = Object.assign(document.createElement("button"), { type: "button", className: "probe", id: `probe-${k}` })
  let hold = null
  handle.addEventListener("pointerdown", (event) => {
    const paper = sheet.getBoundingClientRect()
    const [x, y] = state.probes[k].at ?? spotOf(drawing, state.probes[k].signal) ?? [0, 0]
    hold = { x: event.clientX - paper.left - x, y: event.clientY - paper.top - y, best: null }
    handle.setPointerCapture(event.pointerId)
  })
  handle.addEventListener("pointermove", (event) => {
    if (!hold) return
    const paper = sheet.getBoundingClientRect()
    const [x, y] = [event.clientX - paper.left - hold.x, event.clientY - paper.top - hold.y]
    const best = nearest(drawing, x, y)
    hold.best = best.gap < 60 ? best : hold.best
    light(best.gap < 60 ? best.signal : null, k)
    plug(k, hold.best?.signal ?? state.probes[k].signal, [x, y])
  })
  const release = () => {
    if (!hold) return
    const { best } = hold
    hold = null
    light(null)
    plug(k, best?.signal ?? state.probes[k].signal, best?.at ?? null)
  }
  handle.addEventListener("pointerup", release)
  handle.addEventListener("pointercancel", release)
  handle.addEventListener("keydown", (event) => {
    const move = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
    if (!move) return
    event.preventDefault()
    const all = everySignal()
    plug(k, all[(all.indexOf(state.probes[k].signal) + move + all.length) % all.length])
  })
  return handle
}

function light(signal, k = 0) {
  const net = signal?.startsWith("v(") ? signal.slice(2, -1) : null
  ink.style.setProperty("--lit", CABLES[k])
  for (const wire of ink.querySelectorAll("[data-net]")) wire.classList.toggle("lit", wire.dataset.net === net)
}

function readText(text) {
  state.text = text
  moving.clear()
  const [nodes, parts] = [parsed.nodes.join(), shapeOf(parsed)]
  parsed = parse(text)
  if (parts !== shapeOf(parsed) || nodes !== parsed.nodes.join() || !drawing) {
    const all = everySignal()
    if (!all.length) return simulate()
    const kept = state.probes.filter((probe) => all.includes(probe.signal))
    const best = all.includes("v(out)") ? "v(out)" : `v(${parsed.nodes.at(-1)})`
    state.probes = kept.length ? kept : [{ signal: best, at: null }]
    buildChannels()
    measureSheet()
  } else {
    const other = parsed.parts.some((part) => {
      const fields = document.getElementById(`knob-${part.id}`)?.querySelectorAll(".field").length ?? 0
      return part.knobs.length > 0 && part.knobs.length !== fields
    })
    if (other) measureSheet()
    else readKnobs()
  }
  simulate()
}

function open(circuit, { text = circuit.text, view = circuit.view ?? "time", window = circuit.window, probes = circuit.probes.slice(0, sheet.clientWidth < 520 ? 1 : 2) } = {}) {
  Object.assign(state, { circuit, view, window, probes: probes.map((signal) => ({ signal, at: null })) })
  drawing = null
  centres.clear()
  for (const old of sheet.querySelectorAll(".knob")) old.remove()
  screen.forget()
  editor.value = text
  editor.scrollTop = 0
  mark(null)
  $("#hint").textContent = circuit.hint
  for (const tab of document.querySelectorAll("#circuits button")) {
    const own = tab.dataset.id === circuit.id
    tab.setAttribute("aria-pressed", own)
    if (own) tab.parentElement.scrollTo({ left: tab.offsetLeft - 60 })
  }
  parsed = parse(circuit.text)
  for (const knob of parsed.knobs) centres.set(knob.id, knob.value)
  for (const choice of document.querySelectorAll("#views button")) choice.setAttribute("aria-pressed", choice.dataset.view === view)
  showWindow()
  readText(text)
}

function showWindow() {
  const slider = $("#window")
  slider.max = WINDOWS.length - 1
  slider.value = WINDOWS.reduce((best, value, i) => (Math.abs(Math.log(value / state.window)) < Math.abs(Math.log(WINDOWS[best] / state.window)) ? i : best), 0)
  const { from, to } = numbers()
  const text = state.view === "frequency" || state.view === "noise" ? `${say(readNumber(from), "Hz")} to ${say(readNumber(to), "Hz")}` : say(state.window, "s")
  $("#window-value").textContent = text
  slider.setAttribute("aria-valuetext", text)
}

const encode = (value) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const decode = (value) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))))

function openAddress() {
  const [name, packed] = location.hash.slice(1).split("=")
  const circuit = id(name)
  if (!circuit) return false
  try {
    const { n: text, v: view, w: window, p: probes } = packed ? decode(packed) : {}
    open(circuit, {
      text,
      view: VIEWS.includes(view) ? view : undefined,
      window: window >= WINDOWS[0] && window <= WINDOWS.at(-1) ? window : undefined,
      probes: probes?.length ? probes.slice(0, TRACES.length) : undefined,
    })
  } catch {
    open(circuit)
  }
  return true
}

for (const circuit of circuits) {
  const tab = Object.assign(document.createElement("button"), { type: "button", textContent: circuit.name })
  tab.dataset.id = circuit.id
  tab.addEventListener("click", () => {
    history.replaceState(null, "", `#${circuit.id}`)
    open(circuit)
  })
  $("#circuits").append(tab)
}
for (const choice of document.querySelectorAll("#views button")) {
  choice.addEventListener("click", () => {
    state.view = choice.dataset.view
    for (const other of document.querySelectorAll("#views button")) other.setAttribute("aria-pressed", other === choice)
    showWindow()
    simulate()
  })
}
$("#window").addEventListener("input", (event) => {
  state.window = WINDOWS[event.target.value]
  screen.forget()
  showWindow()
  simulate()
})
$("#reset").addEventListener("click", () => {
  const { circuit } = state
  open(circuit, { view: state.view })
})
editor.addEventListener("input", () => {
  mark(null)
  readText(editor.value)
})
editor.addEventListener("scroll", () => $("#mark").style.setProperty("--scroll", `${editor.scrollTop}px`))
$("#save").addEventListener("click", () => {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([`${state.text.trimEnd()}\n`], { type: "text/plain" }))
  link.download = command().name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
})
$("#share").addEventListener("click", async (event) => {
  const packed = encode({ n: state.text, v: state.view, w: state.window, p: signalsNow() })
  history.replaceState(null, "", `#${state.circuit.id}=${packed}`)
  const button = event.currentTarget
  try {
    await navigator.clipboard.writeText(location.href)
    button.textContent = "Link copied"
  } catch {
    button.textContent = "Link is in the address bar"
  }
  setTimeout(() => (button.textContent = "Copy link"), 2000)
})
addEventListener("hashchange", () => openAddress())
for (const link of document.querySelectorAll("a[data-circuit]")) {
  link.addEventListener("click", (event) => {
    event.preventDefault()
    history.replaceState(null, "", link.hash)
    openAddress()
    bench.scrollIntoView({ behavior: calm ? "auto" : "smooth" })
  })
}

if (!openAddress()) open(circuits[0])
let wide = sheet.clientWidth
new ResizeObserver(() => {
  if (sheet.clientWidth !== wide) {
    wide = sheet.clientWidth
    measureSheet()
  } else placeProbes()
}).observe(bench)
document.fonts.load("14px 'Farad Lettering'").then(() => {
  placeProbes()
  screen.draw()
})
