const REACH = 24
const SYMBOLS = {
  r: "M-24 0l4-8 8 16 8-16 8 16 8-16 8 16 4-8",
  l: "M-24 0a6 8 0 0 1 12 0a6 8 0 0 1 12 0a6 8 0 0 1 12 0a6 8 0 0 1 12 0",
  c: "M-24 0H-4M-4-13V13M4-13V13M4 0H24",
  d: "M-24 0H-9M-9-11V11L9 0ZM9-11V11M9 0H24",
  source: "M-24 0H-17M17 0H24M-17 0a17 17 0 1 0 34 0a17 17 0 1 0-34 0",
  controlled: "M-24 0H-19M19 0H24M-19 0L0-15 19 0 0 15Z",
}
const FACES = {
  sin: "M-10 0C-7-11-3-11 0 0S7 11 10 0",
  pwl: "M-10 6H-4L2-6H10",
  pulse: "M-10 5H-5V-6H2V5H7V-6H10",
  level: "M-4-7H4M0-11V-3M-4 8H4",
  arrow: "M0 9V-9M-4-4L0-9 4-4",
}
const GROUND = "M0 0V8M-11 8H11M-7 13H7M-3 18H3"
const TRANSISTOR = {
  npn: "M-22 0H-8M-8-15V15M-8-6L0-14V-34M-8 6L0 14V34M-6 14.500L0 14-1 7.500",
  pnp: "M-22 0H-8M-8-15V15M-8-6L0-14V-34M-8 6L0 14V34M-1.500 5L-8 6-6 12.500",
}

const mid = (a, b) => (a + b) / 2
const escaped = (text) => text.replace(/[&<>"]/g, (mark) => `&#${mark.charCodeAt(0)};`)
const angle = ([x1, y1, x2, y2]) => (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI

function symbolOf(part, line) {
  const [x, y] = [mid(line[0], line[2]), mid(line[1], line[3])]
  const source = part.kind === "v" || part.kind === "i"
  const controlled = "efgh".includes(part.kind)
  const body = SYMBOLS[source ? "source" : controlled ? "controlled" : part.kind]
  const face = source ? FACES[part.kind === "i" ? "arrow" : part.shape] : controlled ? FACES.level : ""
  const turned = `<path transform="translate(${x} ${y}) rotate(${angle(line)})" d="${body}"/>`
  return turned + (face ? `<path transform="translate(${x} ${y})${controlled ? "scale(.8)" : ""}" d="${face}"/>` : "")
}

function leadsOf(line) {
  const [x1, y1, x2, y2] = line
  const length = Math.hypot(x2 - x1, y2 - y1)
  const cut = length < 2 * REACH ? 0.5 : 0.5 - REACH / length
  const at = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
  return [[x1, y1, ...at(cut)], [...at(1 - cut), x2, y2]]
}

class Sheet {
  constructor() {
    this.ink = ""
    this.wires = []
    this.bodies = []
    this.knobs = []
    this.labels = []
    this.spots = {}
  }

  wire(net, ...line) {
    this.wires.push({ net, line })
  }

  place(part, line, { below = false, nudge = 0 } = {}) {
    const leads = leadsOf(line)
    this.wire(part.nodes[0], ...leads[0])
    this.wire(part.nodes[1], ...leads[1])
    this.ink += symbolOf(part, line)
    const [x, y] = [mid(line[0], line[2]), mid(line[1], line[3])]
    this.bodies.push({ part: part.id, x, y })
    if (!part.knobs.length) return
    const upright = line[0] === line[2]
    if (upright) this.knobs.push({ part, x: x + (part.kind === "v" || part.kind === "i" ? 25 : 18), y: y + nudge, side: "right" })
    else this.knobs.push({ part, x, y: below ? y + 13 : y - 13, side: below ? "below" : "above" })
  }

  ground(x, y) {
    this.ink += `<path transform="translate(${x} ${y})" d="${GROUND}"/>`
  }

  transistor(part, x, y) {
    this.ink += `<path transform="translate(${x} ${y})" d="${TRANSISTOR[part.falling ? "pnp" : "npn"]}"/>`
    this.bodies.push({ part: part.id, x: x - 4, y })
  }

  amplifier(part, { x, y, out }) {
    this.ink += `<path d="M${x} ${y - 27}V${y + 27}L${x + 42} ${y}ZM${x + 5} ${y - 13}h8m-4-4v8M${x + 5} ${y + 13}h8"/>`
    this.bodies.push({ part: part.id, x: x + 16, y })
    this.wire(part.nodes[0], x + 42, y, out, y)
  }

  dots() {
    const ends = new Map()
    for (const { net, line } of this.wires) {
      for (const [x, y] of [line.slice(0, 2), line.slice(2)]) {
        const key = `${net} ${x.toFixed(1)} ${y.toFixed(1)}`
        ends.set(key, { x, y, count: (ends.get(key)?.count ?? 0) + 1 })
      }
    }
    return [...ends.values()].filter((end) => end.count > 2)
  }
}

function drawn(circuit, layout, width, chip) {
  const sheet = new Sheet()
  const right = chip + 24
  const x = (t) => 20 + t * (width - 20 - right)
  const foot = layout.height - 26
  const plan = layout.layout({ x, top: layout.top ?? 92, foot, edge: width - 12 })
  const part = (id) => circuit.parts.find((item) => item.id === id)
  for (const [id, line] of Object.entries(plan.parts)) sheet.place(part(id), line, { below: plan.below?.includes(id), nudge: plan.nudge?.[id] })
  for (const [net, ...line] of plan.wires) sheet.wire(net, ...line)
  if (plan.transistor) sheet.transistor(part(plan.transistor.part), plan.transistor.x, plan.transistor.y)
  if (plan.amplifier) sheet.amplifier(part(plan.amplifier.part), plan.amplifier)
  if (plan.rail) {
    const { x: end, y } = plan.rail
    sheet.wire("rail", chip + 14, y, end, y)
    sheet.ink += `<path d="M${chip + 14} ${y - 9}V${y + 9}"/>`
    sheet.knobs.push({ part: part(plan.rail.part), x: 0, y: y + 2, side: "right" })
    sheet.bodies.push({ part: plan.rail.part, x: chip + 14, y })
  }
  sheet.ground(...plan.ground)
  sheet.spots = plan.spots ?? {}
  return { sheet, height: layout.height }
}

function listed(circuit, width, chip) {
  const sheet = new Sheet()
  const columns = Math.max(2, Math.floor(width / 152))
  const step = Math.min(200, width / columns)
  const rows = Math.ceil(circuit.parts.length / columns)
  const tall = 138
  const height = Math.max(270, rows * tall + 14)
  const above = 22 + (height - rows * tall - 14) / 3
  const name = (net, x, y, under) => {
    if (net === "0" && under) return sheet.ground(x, y)
    sheet.labels.push({ text: net, x: x + 8, y: under ? y + 8 : y + 4, start: true })
    if (net !== "0") sheet.spots[`v(${net})`] ??= [x, under ? y - 4 : y + 4, -1.8]
  }
  for (const [k, part] of circuit.parts.entries()) {
    const x = 26 + (k % columns) * step
    const y = above + Math.floor(k / columns) * tall
    if (part.kind === "q") {
      const [collector, base, emitter] = part.nodes
      sheet.transistor(part, x + 24, y + 44)
      sheet.wire(collector, x + 24, y, x + 24, y + 10)
      sheet.wire(emitter, x + 24, y + 78, x + 24, y + 88)
      sheet.wire(base, x - 6, y + 44, x + 2, y + 44)
      name(collector, x + 24, y)
      name(emitter, x + 24, y + 88, true)
      sheet.labels.push({ text: base, x: x - 8, y: y + 36, start: true }, { text: part.name, x: x + 34, y: y + 49, start: true })
      continue
    }
    sheet.place(part, [x, y, x, y + 88], { nudge: part.knobs.length > 1 ? 14 : 0 })
    name(part.nodes[0], x, y)
    name(part.nodes[1], x, y + 88, true)
    if (!part.knobs.length) sheet.labels.push({ text: part.name, x: x + 20, y: y + 49, start: true })
  }
  return { sheet, height }
}

export function draw(circuit, layout, width, chip) {
  const { sheet, height } = layout ? drawn(circuit, layout, width, chip) : listed(circuit, width, chip)
  const wires = sheet.wires.map(({ net, line: [x1, y1, x2, y2] }) => `<path data-net="${escaped(net)}" d="M${x1} ${y1}L${x2} ${y2}"/>`)
  const dots = sheet.dots().map(({ x, y }) => `<circle cx="${x}" cy="${y}" r="3.500"/>`)
  const labels = sheet.labels.map(({ text, x, y, start }) =>
    `<text x="${x}" y="${y}" text-anchor="${start ? "start" : "middle"}">${escaped(text)}</text>`)
  const markup = `<g class="ink">${wires.join("")}${sheet.ink}</g><g class="solid">${dots.join("")}${labels.join("")}</g>`
  return { markup, height, wires: sheet.wires, bodies: sheet.bodies, knobs: sheet.knobs, spots: sheet.spots }
}

export function spotOf(drawing, signal) {
  if (drawing.spots[signal]) return drawing.spots[signal]
  const [, kind, name] = /^(.)\w*\((.+)\)$/.exec(signal) ?? []
  if (kind === "i") {
    const body = drawing.bodies.find((item) => item.part === name)
    return body && [body.x, body.y + 7]
  }
  const own = drawing.wires.filter((wire) => wire.net === name)
  const flat = own.filter(({ line }) => Math.abs(line[1] - line[3]) < 1)
  const length = ({ line }) => Math.hypot(line[2] - line[0], line[3] - line[1])
  const [best] = (flat.length ? flat : own).sort((a, b) => length(b) - length(a))
  return best && [mid(best.line[0], best.line[2]), mid(best.line[1], best.line[3])]
}

export function nearest(drawing, x, y) {
  let best = { gap: Infinity }
  for (const { net, line: [x1, y1, x2, y2] } of drawing.wires) {
    if (net === "0") continue
    const size = (x2 - x1) ** 2 + (y2 - y1) ** 2
    const t = size ? Math.min(1, Math.max(0, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / size)) : 0
    const at = [x1 + t * (x2 - x1), y1 + t * (y2 - y1)]
    const gap = Math.hypot(x - at[0], y - at[1])
    if (gap < best.gap) best = { gap, signal: `v(${net})`, at }
  }
  for (const { part, x: px, y: py } of drawing.bodies) {
    const gap = Math.hypot(x - px, y - py) - 12
    if (gap < best.gap) best = { gap: Math.max(0, gap), signal: `i(${part})`, at: [px, py + 7] }
  }
  return best
}
