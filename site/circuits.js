import { say } from "./netlist.js"

const db = (curves) => curves.channels.find((channel) => channel.view === "db").values
const lines = (text) => text.trim().replace(/^ +/gm, "")

export const circuits = [
  {
    id: "coil",
    name: "Ringing coil",
    hint: "A step of 1 V sets off a coil and a capacitor. Raise Rcoil: at 200 Ω the ringing is gone.",
    text: lines(`
      .title Ringing coil
      Vin input 0 AC 1 PWL(0 0 100u 0 110u 1)
      Rcoil input tap 30
      Lcoil tap out 10m
      Cout out 0 1u`),
    window: 3e-3,
    probes: ["v(out)", "v(input)"],
    height: 270,
    layout: ({ x, top, foot }) => ({
      parts: {
        vin: [x(0), top, x(0), foot],
        rcoil: [x(0), top, x(0.46), top],
        lcoil: [x(0.46), top, x(1), top],
        cout: [x(1), top, x(1), foot],
      },
      wires: [["0", x(0), foot, x(1), foot]],
      ground: [x(0.5), foot],
      spots: { "v(input)": [x(0.23) - 40, top, 1] },
    }),
    measure: {
      plan: ({ step, window }) => `tran ${step} ${window} v(out)`,
      say({ x, channels: [{ values }] }, knob) {
        const goal = knob("vin.level")
        const over = Math.max(...values) / goal - 1
        const late = values.findLastIndex((value) => Math.abs(value / goal - 1) > 0.02)
        const rest = late === x.length - 1 ? "still moving at the end" : `within 2 % after ${say(x[late + 1] - 100e-6, "s", 2)}`
        return `${over > 0.005 ? `Overshoot ${say(100 * over, "%", 2)}` : "No overshoot"}, ${rest}`
      },
    },
  },
  {
    id: "clipper",
    name: "Diode clipper",
    hint: "Two diodes cut the tops off a sine, as in a fuzz pedal. Turn Vin down and it passes nearly clean.",
    text: lines(`
      .title Diode clipper
      Vin input 0 AC 1 SIN(0 2 1k)
      Rdrive input out 2.2k
      Dplus out 0 silicon
      Dminus 0 out silicon
      Ctone out 0 10n
      .model silicon D(IS=2p N=1.1)`),
    window: 4e-3,
    probes: ["v(out)", "v(input)"],
    height: 270,
    layout: ({ x, top, foot }) => ({
      parts: {
        vin: [x(0), top, x(0), foot],
        rdrive: [x(0), top, x(0.52), top],
        dplus: [x(0.6), top, x(0.6), foot],
        dminus: [x(0.79), foot, x(0.79), top],
        ctone: [x(1), top, x(1), foot],
      },
      wires: [["out", x(0.52), top, x(1), top], ["0", x(0), foot, x(1), foot]],
      ground: [x(0.4), foot],
      spots: { "v(input)": [x(0.26) - 40, top, 1] },
    }),
    measure: {
      plan: ({ knob }) => `spectrum ${4 / knob("vin.pitch") / 512} 512 v(out) --window rect --remove-dc`,
      say({ channels }) {
        const peaks = channels.find((channel) => channel.view === "peak").values
        const rest = Math.hypot(...Array.from({ length: 14 }, (_, k) => peaks[4 * (k + 2)]))
        return `Distortion ${say((100 * rest) / peaks[4], "%", 2)}`
      },
    },
  },
  {
    id: "doubler",
    name: "Voltage doubler",
    hint: "Two diodes and two capacitors turn a 5 V sine into about 8 V DC. A smaller Rload pulls it down.",
    text: lines(`
      .title Voltage doubler
      Vac input 0 AC 1 SIN(0 5 1k)
      Cpump input a 1u
      Dcharge 0 a switching
      Dlift a out switching
      Cstore out 0 1u
      Rload out 0 10k
      .model switching D(IS=2n N=1.7)`),
    window: 10e-3,
    probes: ["v(out)", "v(input)"],
    height: 270,
    layout: ({ x, top, foot }) => ({
      parts: {
        vac: [x(0), top, x(0), foot],
        cpump: [x(0), top, x(0.36), top],
        dcharge: [x(0.36), foot, x(0.36), top],
        dlift: [x(0.36), top, x(0.62), top],
        cstore: [x(0.62), top, x(0.62), foot],
        rload: [x(1), top, x(1), foot],
      },
      wires: [["out", x(0.62), top, x(1), top], ["0", x(0), foot, x(1), foot]],
      ground: [x(0.8), foot],
      spots: { "v(input)": [x(0.18) - 40, top, 1], "v(out)": [x(1) - 16, top, 0] },
    }),
    measure: {
      plan: ({ step, window }) => `tran ${step} ${window} v(out)`,
      say({ x, channels: [{ values }] }, knob) {
        const last = values.slice(x.findIndex((time) => time > x.at(-1) - 1 / knob("vac.pitch")))
        const [low, high] = [Math.min(...last), Math.max(...last)]
        return `Output ${say((low + high) / 2, "V", 2)}, ripple ${say(high - low, "V", 2)}`
      },
    },
  },
  {
    id: "filter",
    name: "Low-pass filter",
    hint: "The amplifier hands part of its output back through Cloop, which keeps the bend of the curve sharp.",
    text: lines(`
      .title Low-pass filter
      Vin input 0 AC 1 SIN(0 1 1k)
      R1 input tap 10k
      R2 tap sense 10k
      Cloop tap out 22n
      Cground sense 0 10n
      Ebuffer out 0 sense out 100k`),
    window: 4e-3,
    view: "frequency",
    probes: ["v(out)"],
    height: 294,
    top: 102,
    layout: ({ x, top, foot, edge }) => ({
      parts: {
        vin: [x(0), top, x(0), foot],
        r1: [x(0), top, x(0.34), top],
        r2: [x(0.42), top, x(0.7), top],
        cloop: [x(0.34), top, x(0.34), 26],
        cground: [x(0.7), top, x(0.7), foot],
      },
      amplifier: { part: "ebuffer", x: x(0.7) + 30, y: top + 13, out: edge },
      wires: [
        ["tap", x(0.34), top, x(0.42), top],
        ["sense", x(0.7), top, x(0.7) + 30, top],
        ["out", x(0.34), 26, edge, 26],
        ["out", edge, 26, edge, top + 13],
        ["out", edge, top + 13, edge, top + 50],
        ["out", edge, top + 50, x(0.7) + 16, top + 50],
        ["out", x(0.7) + 16, top + 50, x(0.7) + 16, top + 26],
        ["out", x(0.7) + 16, top + 26, x(0.7) + 30, top + 26],
        ["0", x(0), foot, x(0.7), foot],
      ],
      ground: [x(0.42), foot],
      below: ["r2"],
      nudge: { cground: 10 },
      spots: { "v(out)": [edge - 0.3 * (edge - x(0.7) - 30), top + 50, -1] },
    }),
    measure: {
      plan: ({ from, to }) => `ac ${from} ${to} 201 v(out)`,
      say(curves) {
        const level = db(curves)
        const cut = level.findIndex((value) => value < level[0] - 3.0103)
        if (cut < 1) return "The corner lies outside this range"
        const part = (level[cut - 1] - level[0] + 3.0103) / (level[cut - 1] - level[cut])
        const corner = curves.x[cut - 1] * (curves.x[cut] / curves.x[cut - 1]) ** part
        const bump = Math.max(...level) - level[0]
        return `Corner at ${say(corner, "Hz")}${bump > 0.1 ? `, peak of ${say(bump, "dB")} before it` : ""}`
      },
    },
  },
  {
    id: "amplifier",
    name: "Transistor amplifier",
    hint: "One transistor makes a signal about five times larger, upside down. Move Rbias either way until it clips.",
    text: lines(`
      .title Amplifier
      Vrail rail 0 9
      Vin signal 0 AC 1 SIN(0 200m 1k)
      Cin signal base 1u
      Rtop rail base 47k
      Rbias base 0 10k
      Rc rail collector 3.3k
      Re emitter 0 680
      Qgain collector base emitter small
      .model small NPN(IS=5e-15 BF=150 BR=3)`),
    window: 4e-3,
    probes: ["v(collector)", "v(base)"],
    height: 296,
    layout: ({ x, edge, foot }) => ({
      parts: {
        vin: [x(0), 148, x(0), foot],
        cin: [x(0), 148, x(0.4), 148],
        rtop: [x(0.4), 32, x(0.4), 148],
        rbias: [x(0.4), 148, x(0.4), foot],
        rc: [x(0.78), 32, x(0.78), 114],
        re: [x(0.78), 182, x(0.78), foot],
      },
      transistor: { part: "qgain", x: x(0.78), y: 148 },
      nudge: { vin: 7 },
      rail: { part: "vrail", x: x(0.4), y: 32 },
      wires: [
        ["base", x(0.4), 148, x(0.78) - 22, 148],
        ["rail", x(0.4), 32, x(0.78), 32],
        ["collector", x(0.78), 114, edge, 114],
        ["0", x(0), foot, x(0.78), foot],
      ],
      ground: [x(0.56), foot],
      spots: { "v(collector)": [edge - 14, 114, 0] },
    }),
    measure: {
      plan: ({ step, window }) => `tran ${step} ${window} v(collector) v(signal)`,
      say({ channels: [collector, signal] }) {
        const swing = ({ values }) => Math.max(...values) - Math.min(...values)
        return `Gain ${say(swing(collector) / swing(signal), "", 2)}, resting at ${say(collector.values[0], "V", 2)}`
      },
    },
  },
  {
    id: "own",
    name: "Your own",
    hint: "Change the text or paste a netlist. Every part gets a slider, and lines with the same name are connected.",
    text: lines(`
      .title My circuit
      Vin in 0 AC 1 PULSE(0 5 200u 1u 1u 1m 2m)
      R1 in out 1k
      C1 out 0 100n
      R2 out 0 10k`),
    window: 4e-3,
    probes: ["v(out)", "v(in)"],
  },
]
