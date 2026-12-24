import { say } from "./netlist.js"

const GRID = "#2c424d"
const AXIS = "#57727c"
const LABEL = "#a9bec9"
const LETTERING = "'Farad Lettering', sans-serif"

const steps = [1, 2, 2.5, 5, 10]
const project = (log) => (log ? Math.log10 : (value) => value)

function ticks(low, high, count) {
  const raw = (high - low) / count
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = steps.find((value) => value >= raw / power - 1e-9) * power
  const first = Math.ceil(low / step - 1e-9)
  return Array.from({ length: Math.floor(high / step + 1e-9) - first + 1 }, (_, k) => (first + k) * step)
}

function turns(low, high, count) {
  const step = [15, 45, 90, 180, 360].find((value) => (high - low) / value <= count) ?? 720
  const first = Math.ceil(low / step)
  return Array.from({ length: Math.floor(high / step) - first + 1 }, (_, k) => (first + k) * step)
}

function decades(low, high) {
  const all = []
  for (let power = Math.floor(Math.log10(low)); power <= Math.ceil(Math.log10(high)); power++) {
    for (const digit of [1, 2, 3, 4, 5, 6, 7, 8, 9]) all.push({ value: digit * 10 ** power, major: digit === 1 })
  }
  return all.filter(({ value }) => value > low * 0.999 && value < high * 1.001)
}

function marksOf(lane, [low, high], count) {
  if (lane.log) return decades(low, high).filter((mark) => mark.major).map((mark) => mark.value)
  return (lane.unit === "°" ? turns : ticks)(low, high, count)
}

function rangeOf(lane, before) {
  let [low, high] = [Infinity, -Infinity]
  for (const { y } of lane.series) {
    for (const value of y) {
      if (!Number.isFinite(value) || (lane.log && value <= 0)) continue
      low = Math.min(low, value)
      high = Math.max(high, value)
    }
  }
  if (low > high) return before ?? [lane.log ? 1e-9 : -1, 1]
  if (lane.log) return [10 ** Math.floor(Math.log10(low) + 0.02), 10 ** Math.ceil(Math.log10(high) - 0.02)]
  if (lane.floor) low = Math.max(low, high - lane.floor)
  const reach = Math.max(Math.abs(low), Math.abs(high))
  const span = high - low > 1e-4 * reach ? high - low : reach || 1
  if (before && low >= before[0] - span * 0.002 && high <= before[1] + span * 0.002 && span > 0.4 * (before[1] - before[0])) return before
  const [from, to] = [low >= 0 && low < span * 0.05 ? 0 : low - span * 0.04, high + span * 0.04]
  if (lane.unit === "°") return [45 * Math.floor(low / 45), 45 * Math.ceil(high / 45)]
  const marks = ticks(from, to, 8)
  const size = marks[1] - marks[0]
  return [Math.floor(from / size) * size, Math.ceil(to / size) * size]
}

export class Screen {
  constructor(canvas, readout) {
    this.canvas = canvas
    this.pen = canvas.getContext("2d")
    this.readout = readout
    this.ranges = new Map()
    this.model = null
    this.at = null
    canvas.addEventListener("pointermove", (event) => this.point(event.offsetX))
    canvas.addEventListener("pointerdown", (event) => this.point(event.offsetX))
    canvas.addEventListener("pointerleave", () => this.point(null))
    canvas.addEventListener("blur", () => this.point(null))
    canvas.addEventListener("keydown", (event) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!move || !this.frame) return
      event.preventDefault()
      const { left, right } = this.frame
      const next = (this.at ?? (left + right) / 2) + move * (event.shiftKey ? 40 : 6)
      this.point(Math.min(right, Math.max(left, next)))
    })
    new ResizeObserver(() => this.draw()).observe(canvas)
  }

  forget() {
    this.ranges.clear()
  }

  show(model) {
    this.model = model
    this.draw()
  }

  point(x) {
    this.at = x
    this.draw()
  }

  draw() {
    const { canvas, pen, model } = this
    const [width, height] = [canvas.clientWidth, canvas.clientHeight]
    const ratio = Math.min(3, devicePixelRatio || 1)
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.clearRect(0, 0, width, height)
    if (!model) return
    const small = width < 560
    const size = small ? 12 : 13.5
    pen.font = `${size}px ${LETTERING}`
    const lanes = model.lanes
    const ranges = lanes.map((lane) => {
      const range = rangeOf(lane, this.ranges.get(lane.key))
      this.ranges.set(lane.key, range)
      return range
    })
    const [top, bottom] = [14, height - 26]
    const gap = 16
    const weight = lanes.reduce((sum, lane) => sum + lane.weight, 0)
    const [from, to] = model.axis.range
    const texts = lanes.flatMap((lane, k) => marksOf(lane, ranges[k], 6).map((value) => say(value, lane.unit)))
    const widest = Math.max(...texts.map((text) => pen.measureText(text).width))
    const [left, right] = [Math.max(small ? 54 : 78, 12 * Math.ceil((widest + 14) / 12)), width - (small ? 4 : 2)]
    const place = project(model.axis.log)
    const px = (value) => left + ((place(value) - place(from)) / (place(to) - place(from))) * (right - left)
    const across = (x) => {
      const t = (x - left) / (right - left)
      return model.axis.log ? from * (to / from) ** t : from + t * (to - from)
    }
    this.frame = { left, right }

    pen.lineWidth = 1
    pen.textBaseline = "top"
    pen.textAlign = "center"
    const line = (x1, y1, x2, y2, colour) => {
      pen.strokeStyle = colour
      pen.beginPath()
      pen.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5)
      pen.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5)
      pen.stroke()
    }
    const marks = model.axis.log
      ? decades(from, to)
      : ticks(from, to, small ? 4 : 8).map((value) => ({ value, major: true }))
    const frames = []
    let y = top
    for (const [k, lane] of lanes.entries()) {
      const tall = ((bottom - top - gap * (lanes.length - 1)) * lane.weight) / weight
      frames.push({ lane, range: ranges[k], top: y, bottom: y + tall })
      y += tall + gap
    }
    for (const frame of frames) {
      for (const { value, major } of marks) line(px(value), frame.top, px(value), frame.bottom, major ? GRID : "#1c313b")
    }
    pen.fillStyle = LABEL
    let after = -Infinity
    for (const { value } of marks.filter((mark) => mark.major)) {
      const text = say(value, model.axis.unit)
      const half = pen.measureText(text).width / 2
      const x = Math.min(width - half - 4, Math.max(half + 4, px(value)))
      if (x - half < after + 8) continue
      pen.fillText(text, x, bottom + 8)
      after = x + half
    }
    pen.textBaseline = "middle"
    pen.textAlign = "right"
    for (const frame of frames) this.lane(frame, { px, line, left, right, size })
    this.cursor(frames, { px, line, left, right, bottom, across, size, width })
  }

  lane(frame, { px, line, left, right, size }) {
    const { pen } = this
    const { lane, range: [low, high], top, bottom } = frame
    const place = project(lane.log)
    frame.py = (value) => bottom - ((place(value) - place(low)) / (place(high) - place(low))) * (bottom - top)
    const count = Math.max(2, Math.floor((bottom - top) / 36))
    const marks = marksOf(lane, [low, high], count)
    const thin = Math.ceil(marks.length / (count + 2))
    for (const [k, value] of marks.entries()) {
      line(left, frame.py(value), right, frame.py(value), value === 0 ? AXIS : GRID)
      if (k % thin === 0) pen.fillText(say(value, lane.unit), left - 9, Math.min(bottom - size / 3, Math.max(top + size / 3, frame.py(value))))
    }
    pen.save()
    pen.beginPath()
    pen.rect(left, top - 3, right - left, bottom - top + 6)
    pen.clip()
    pen.lineJoin = "round"
    pen.lineCap = "round"
    if (lane.bins) this.bins(lane, frame, px)
    for (const { x, y, colour, before } of lane.bins ? [] : [...lane.series].reverse()) {
      pen.strokeStyle = colour
      pen.lineWidth = before ? 1.5 : 2.25
      pen.globalAlpha = before ? 0.6 : 1
      pen.setLineDash(before ? [2, 6] : [])
      pen.beginPath()
      let lifted = true
      for (let k = 0; k < x.length; k++) {
        if (!Number.isFinite(y[k]) || (lane.log && y[k] <= 0)) {
          lifted = true
          continue
        }
        const [a, b] = [px(x[k]), frame.py(lane.floor ? Math.max(y[k], low) : y[k])]
        if (lifted) pen.moveTo(a, b)
        else pen.lineTo(a, b)
        lifted = false
      }
      pen.stroke()
    }
    pen.restore()
    pen.globalAlpha = 1
    pen.setLineDash([])
    pen.lineWidth = 1
  }

  bins({ series }, { py, range: [low] }, px) {
    const { pen } = this
    const [first] = series
    const pitch = px(first.x[1]) - px(first.x[0])
    const live = series.filter((item) => !item.before)
    const thick = Math.max(1, Math.min(5, (pitch * 0.7) / live.length))
    pen.lineCap = "butt"
    for (const { x, y, colour, before } of [...series].sort((a, b) => Number(b.before) - Number(a.before))) {
      const slot = live.findIndex((item) => item.colour === colour)
      pen.strokeStyle = colour
      pen.globalAlpha = before ? 0.28 : 1
      pen.lineWidth = before ? pitch * 0.85 : thick
      pen.beginPath()
      for (let k = 0; k < x.length && px(x[k]) < pen.canvas.width; k++) {
        if (!(y[k] > low)) continue
        const at = px(x[k]) + (before ? 0 : (slot - (live.length - 1) / 2) * thick)
        pen.moveTo(at, py(low))
        pen.lineTo(at, py(y[k]))
      }
      pen.stroke()
    }
  }

  cursor(frames, { px, line, left, right, bottom, across, size, width }) {
    const { pen, at } = this
    if (at === null || at < left - 6 || at > right + 6) return this.readout(null)
    const x = Math.min(right, Math.max(left, at))
    const here = across(x)
    line(x, frames[0].top, x, bottom, "#d9e8ee")
    const rows = [{ text: say(here, this.model.axis.unit), colour: "#f0f7f8" }]
    for (const { lane, py } of frames) {
      for (const series of lane.series.filter((item) => !item.before)) {
        const k = series.x.findIndex((value) => value >= here)
        if (k < 0 || !Number.isFinite(series.y[k])) continue
        const near = k === 0 ? 1 : (here - series.x[k - 1]) / (series.x[k] - series.x[k - 1])
        const t = lane.bins ? Math.round(near) : near
        const value = k === 0 ? series.y[0] : series.y[k - 1] * (1 - t) + series.y[k] * t
        pen.fillStyle = series.colour
        pen.beginPath()
        pen.arc(px(here), py(lane.floor ? Math.max(value, this.ranges.get(lane.key)[0]) : value), 4.5, 0, 7)
        pen.fill()
        rows.push({ text: `${series.name}  ${say(value, lane.unit)}`, colour: series.colour })
      }
    }
    const wide = Math.max(...rows.map((row) => pen.measureText(row.text).width)) + 20
    const tall = rows.length * (size + 6) + 12
    const box = x + 14 + wide > width - 4 ? x - 14 - wide : x + 14
    pen.fillStyle = "#07151aee"
    pen.beginPath()
    pen.roundRect(box, frames[0].top + 4, wide, tall, 4)
    pen.fill()
    pen.textAlign = "left"
    for (const [k, row] of rows.entries()) {
      pen.fillStyle = row.colour
      pen.fillText(row.text, box + 10, frames[0].top + 4 + 12 + k * (size + 6) + size / 4)
    }
    this.readout(rows.map((row) => row.text).join(", "))
  }
}
