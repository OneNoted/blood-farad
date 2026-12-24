# Farad

[![CI](https://github.com/OneNoted/blood-farad/actions/workflows/ci.yml/badge.svg)](https://github.com/OneNoted/blood-farad/actions/workflows/ci.yml)

Farad is an analog circuit simulator: describe a small circuit in a text netlist and get its voltages, waveforms, frequency response and noise, in your browser or in a terminal.

[**Try it in the browser**](https://onenoted.github.io/blood-farad/) · [Guides](docs) · [Downloads](https://github.com/OneNoted/blood-farad/releases/latest)

[![Farad in the browser: a drawn circuit with a slider on every part, its netlist, and two probe cables that lead to a scope screen with a damped step response](docs/farad.webp)](https://onenoted.github.io/blood-farad/)

## What you can do with it

- **Drag a value and see the waveform move.** [Open the page](https://onenoted.github.io/blood-farad/), pull a slider, or put a probe on another wire. It runs on your device, and your own netlist works there too.
- **Measure a circuit.** `farad step ring.cir 2u 4m 'v(out)' 0 1` finds 62 % overshoot. There are commands for rise time, passbands, harmonics, impedance and [more](docs/instruments.md).
- **Choose parts you can buy.** `farad design bias.cir bias.design` tries 99 pairs of E24 resistors at every corner of their tolerance and ranks the eleven that pass. See [Choosing parts](docs/design.md).
- **Find the value of a part from readings.** `farad fit lowpass.cir lowpass.csv C1 40n 200n` finds a capacitor of 107 nF in eleven measured gains. See [Measurements and fitting](docs/calibration.md).
- **Find the noisy part.** `farad noise receiver.cir 10 20k 161 'v(out)'` says that the feedback resistor makes 99.5 % of it. See [Impedance and noise](docs/noise.md).
- **Send the result to somebody.** `farad scope lab.scope lab.html` saves a list of studies as one page with cursors that works offline, like [this lab](https://onenoted.github.io/blood-farad/lab/). See [Scope pages](docs/scope.md).

The files are in [examples](examples).

## Install

**In the browser:** open <https://onenoted.github.io/blood-farad/>.

**As a program:** download it from the [latest release](https://github.com/OneNoted/blood-farad/releases/latest) for Linux (`farad-linux-x86_64.tar.gz`, `farad-linux-arm64.tar.gz`) or macOS (`farad-macos-arm64.tar.gz`), and unpack it. It is a single file.

**From source:** install [Blood](https://blood-lang.org), which needs Clang 16 or newer.

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh && sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
git clone https://github.com/OneNoted/blood-farad
cd blood-farad
blood pkg update
mkdir -p build
blood build -o build/farad
```

## A first session

```sh
export PATH="$PWD/build:$PATH"
cd examples
```

A netlist has one part per line: its name, the nodes it connects and its value. Node 0 is ground. This is [indicator.cir](examples/indicator.cir), an LED on 3.3 V:

```text
.title Current-limited indicator with a simplified junction
Vin rail 0 DC 3.3
Rlimit rail led 330
Dlight led 0 indicator
.model indicator D(IS=2e-20 N=1.8)
.end
```

What are its voltages and currents?

```
$ farad op indicator.cir
Current-limited indicator with a simplified junction
Newton steps  16
Node voltages
  0            0 V
  rail       3.3 V
  led   1.858781 V
Branch drop, current and absorbed power
  vin          3.3 V  -4.367331 mA  -14.412194 mW
  rlimit  1.441219 V   4.367331 mA    6.294283 mW
  dlight  1.858781 V   4.367331 mA    8.117911 mW
Max current imbalance  0.022551 fA
Net absorbed power  0.041633 fW
```

What does another resistor do to the current?

```
$ farad dc indicator.cir Rlimit 100 1k 4 --log 'i(dlight)' 'v(led)'
Current-limited indicator with a simplified junction
      rlimit     i(dlight)      v(led)
       100 Ω  13.874057 mA  1.912594 V
215.443469 Ω   6.600307 mA  1.878007 V
464.158883 Ω   3.138165 mA  1.843393 V
        1 kΩ   1.491247 mA  1.808753 V
```

How much does a 100 kΩ meter change the reading of a sensor bridge?

```
$ farad port thermistor.cir sense ref 100k
Port  sense to ref
Open circuit  150 mV
Source resistance  10.454545 kΩ
With 100 kΩ  135.802469 mV  1.358025 µA  184.423106 nW
```

`--csv` and `--json` print numbers for other programs. `M` and `m` both mean milli, as in SPICE; mega is `Meg`.

## How it works

| Folder | What is in it |
|---|---|
| [engine](engine) | The simulator: `circuit` reads a netlist, `solve` finds bias points, `analyse` sweeps time and frequency, and `measure`, `vary` and `fit` ask questions about the result |
| [cli](cli) | The program. Its commands are types, so `cli` writes the parser and the help |
| [wasm](wasm) | One exported function for the browser, and 50 lines of JavaScript that call it |
| [web](web), [site](site) | The page that `farad scope` writes, and the website |

If you came to read [Blood](https://blood-lang.org), start with [matrix.blood](engine/solve/matrix.blood). One LU solver over a `Scalar` trait serves the real equations of a bias point and the complex ones of a frequency, and its transposed solve gives every noise source from a single factorization. A function that touches files or the clock has to say so in its signature, and the compiler checks that. The engine has no such function. The types of the analyses are shared too: a command line, a line in a session file and a request from the page are read by the same code.

`mise run test` runs the tests. `mise run oracle` needs Python and ngspice, and compares the bias voltages of all examples and of random networks, and the frequency responses, waveforms, impedances and noise of several of them. `mise run site` builds the website into `build/site`.

## Limits

- Small circuits: up to 128 unknowns and 512 parts, and no sub-circuits.
- Diodes and bipolar transistors follow simple exponential models at 27 °C, without breakdown, stored charge or heating. There are no MOSFETs, and SPICE models from manufacturers are not read.
- Farad adds no hidden conductance. A node that floats is an error until you give it a path to ground.
- Blood is pre-alpha, and Farad is as young. Check a result that matters with a second simulator or a meter.

## More

- [All guides](docs/README.md) and the [changelog](CHANGELOG.md)
- [Etch](https://github.com/OneNoted/blood-etch) designs two-layer circuit boards, for when the circuit is right.
- [Kestrel](https://github.com/OneNoted/blood-kestrel) runs RISC-V firmware on a simulated chip, for the digital side.
- [All projects of this collection](https://github.com/OneNoted/blood-transfusions-boogaloo)
