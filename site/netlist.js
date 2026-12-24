const POWERS = { t: 12, g: 9, meg: 6, k: 3, m: -3, u: -6, µ: -6, μ: -6, n: -9, p: -12, f: -15 }
const LETTERS = new Map(Object.entries({ T: 12, G: 9, Meg: 6, k: 3, "": 0, m: -3, u: -6, n: -9, p: -12, f: -15 }).map(([letter, power]) => [power, letter]))
const PINS = { r: 2, c: 2, l: 2, v: 2, i: 2, d: 2, q: 3, e: 4, g: 4, f: 2, h: 2 }
const UNITS = { r: "Ω", c: "F", l: "H", v: "V", i: "A", e: "", g: "S", f: "", h: "Ω" }
const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpfµμ])?(?:ohm|Ω|hz|[fhvas])?$/i
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91]
const E12 = E24.filter((_, i) => i % 2 === 0)

export function readNumber(word) {
  const found = NUMBER.exec(word)
  if (!found) return NaN
  if (/[\d.]F$/.test(word)) return Number(found[1])
  return Number(found[1]) * 10 ** (POWERS[found[2]?.toLowerCase()] ?? 0)
}

function scaled(value, digits) {
  const size = Math.abs(Number(value.toPrecision(digits)))
  const power = size === 0 ? 0 : Math.min(12, Math.max(-15, 3 * Math.floor(Math.log10(size) / 3 + 1e-9)))
  return [Number((value / 10 ** power).toPrecision(digits)), power]
}

export function writeNumber(value, digits = 4) {
  const [number, power] = scaled(value, digits)
  return `${number}${LETTERS.get(power)}`
}

const signed = (number) => String(Number(number)).replace("-", "−")

export function say(value, unit, digits = 3) {
  if (!Number.isFinite(value)) return "none"
  if (unit === "°" || unit === "%") return `${signed(value.toPrecision(digits))}${unit === "%" ? " %" : unit}`
  if (unit.startsWith("dB")) return `${signed(value.toFixed(1))} dB`
  const [number, power] = scaled(value, digits)
  const letter = { u: "µ", Meg: "M" }[LETTERS.get(power)] ?? LETTERS.get(power)
  return `${signed(number)}${unit ? " " : ""}${letter}${unit}`
}

export function stops(unit, centre) {
  const series = unit === "F" || unit === "H" ? E12 : E24
  const from = Math.floor(Math.log10(centre)) - 3
  const all = Array.from({ length: 5 }, (_, k) => series.map((step) => Number(`${step}e${from + k}`))).flat()
  return all.filter((value) => value > centre / 10.5 && value < centre * 10.5)
}

function knobsOf(kind, words) {
  const wave = words.findIndex((word) => /^(sin|pulse|pwl)$/i.test(word.text))
  if (kind === "v" || kind === "i") {
    const level = UNITS[kind]
    if (wave < 0) return [{ key: "level", unit: level, word: words[/^dc$/i.test(words[3]?.text) ? 4 : 3] }]
    const shape = words[wave].text.toLowerCase()
    if (shape === "pwl") return [{ key: "level", unit: level, word: words.at(-1) }]
    const height = { key: "peak", unit: level, word: words[wave + 2] }
    return shape === "sin" ? [height, { key: "pitch", unit: "Hz", word: words[wave + 3] }] : [height]
  }
  const at = { e: 5, g: 5, f: 4, h: 4, r: 3, c: 3, l: 3 }[kind]
  return at ? [{ key: "value", unit: UNITS[kind], word: words[at] }] : []
}

const node = (word) => word.text.toLowerCase().replace(/^gnd$/, "0")

export function parse(text) {
  const circuit = { title: "", parts: [], rows: 0 }
  for (const [row, raw] of text.split("\n").entries()) {
    const line = raw.replace(/[;$].*/, "")
    if (/^\s*\.title\s/i.test(line)) circuit.title = line.trim().slice(6).trim()
    if (/^\s*\.end\s*$/i.test(line)) break
    const words = [...line.matchAll(/[^\s(),]+/g)].map((found) => ({ text: found[0], at: found.index }))
    const kind = words[0]?.text[0].toLowerCase()
    if (!PINS[kind] || words.length <= PINS[kind]) continue
    const name = words[0].text
    const knobs = knobsOf(kind, words)
      .filter(({ word }) => word && readNumber(word.text) > 0)
      .map(({ key, unit, word }) => ({ id: `${name}.${key}`.toLowerCase(), name, unit, row, word, value: readNumber(word.text) }))
    const shape = words.find((word) => /^(sin|pulse|pwl)$/i.test(word.text))?.text.toLowerCase() ?? "level"
    const last = kind === "q" ? words[4]?.text.toLowerCase() : ""
    circuit.parts.push({ name, kind, id: name.toLowerCase(), nodes: words.slice(1, 1 + PINS[kind]).map(node), knobs, shape, model: last })
  }
  const falling = [...text.matchAll(/^\s*\.model\s+(\S+)\s+pnp/gim)].map((found) => found[1].toLowerCase())
  for (const part of circuit.parts) part.falling = falling.includes(part.model)
  circuit.nodes = [...new Set(circuit.parts.flatMap((part) => part.nodes))].filter((name) => name !== "0")
  circuit.knobs = circuit.parts.flatMap((part) => part.knobs)
  return circuit
}

export const shapeOf = (circuit) => circuit.parts.map((part) => [part.id, ...part.nodes].join(" ")).sort().join("|")

export function replace(text, changes) {
  const lines = text.split("\n")
  const inOrder = [...changes].sort((a, b) => b.knob.word.at - a.knob.word.at)
  for (const { knob, word } of inOrder) {
    const line = lines[knob.row]
    lines[knob.row] = line.slice(0, knob.word.at) + word + line.slice(knob.word.at + knob.word.text.length)
  }
  return lines.join("\n")
}
