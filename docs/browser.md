# Simulate in your own page

The [website](https://onenoted.github.io/blood-farad/) runs on two files that you can use too: `farad.wasm`, and `farad.js`, which loads it.

```sh
mise run wasm
```

This writes `build/farad.wasm`. Without mise, run the command that [mise.toml](../mise.toml) lists for `wasm`. The script is [wasm/farad.js](../wasm/farad.js). Put both on your server and leave the module compressed there: it has 0.9 MB, and 360 KB with gzip.

```js
import { load, FaradError } from "./farad.js"

const farad = await load(fetch("farad.wasm"))
const netlist = `V1 in 0 AC 1 PULSE(0 5 0 1u 1u 1m 2m)
R1 in out 1k
C1 out 0 100n`

const { curves } = farad.run(netlist, "tran 5u 2m v(out)")
console.log(curves.x, curves.channels[0].values)
```

`load` also takes a `Uint8Array`, for example from a file in Node.

## What you can ask

| Call | Answer |
|---|---|
| `farad.run(netlist, analysis, changes)` | The curves of one analysis |
| `farad.operate(netlist, changes)` | The DC operating point: nodes, parts, currents and power |
| `farad.describe(netlist)` | Nodes and parts, with every value that can be changed, its unit and its line |
| `farad.session(text, files)` | All studies of a [session](scope.md), the same data that a scope page holds |

`files` is a list of `{ name, text }` with every circuit, CSV and design that the session names.

The analysis is the text you would type after the file name in a terminal: `dc`, `vary`, `ac`, `tran`, `spectrum`, `impedance` or `noise` with its arguments.

```js
farad.run(netlist, "ac 10 100k 201 v(out) --ref v(in)")
farad.run(netlist, "noise 10 100k 121 v(out)")
```

`changes` sets values without touching the netlist, which is handy for sliders:

```js
farad.run(netlist, "tran 5u 2m v(out)", "R1=4.7k C1=220n")
```

## Curves

`curves` has a `title`, an `axis` with name and unit, `log`, the positions `x`, and `channels`. Each channel has a `signal` with name and unit, a `view` and as many `values` as there are positions. An AC sweep returns three channels for each signal, with the views `magnitude`, `db` and `phase`. A value that does not exist, such as the phase of nothing, is `null`. All numbers are in SI units.

After a noise analysis, `noise` lists the sources with their share of the variance, the largest first.

## Mistakes

A mistake in a netlist or an analysis throws a `FaradError`. Its `message` says what is wrong, and `line` is the line of the netlist, if there is one.

```js
try {
  farad.operate("V1 a 0 5\nR1 a 0 1x")
} catch (error) {
  if (error instanceof FaradError) console.log(error.line, error.message)
}
```

This prints `2 line 2: r1: '1x' is not a value in ohm`.

## Use a worker

A thousand samples of a small circuit take a few milliseconds, and circuits with many diodes take a second or more. A call cannot be interrupted, so run the module in a worker and end the worker if an answer takes too long. [site/engine.js](../site/engine.js) and [site/worker.js](../site/worker.js) do that in about 70 lines, and skip questions that are out of date while somebody drags a slider.
