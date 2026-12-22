# Offline circuit scope

## Start with the lab

```sh
mise run demo
```

Open `build/farad.html` in a current desktop or mobile browser with JavaScript enabled. The file contains the plotted arrays, circuit inputs, solver commands and display code. You can move it to a disconnected machine. Processing a different circuit or changing a component requires another run of Farad.

Try three measurements from [the lab session](../examples/lab.scope).

1. **Coil damping** opens with a 10 mH coil, a 1 µF shunt capacitor and three series resistances. The input rises from 0 to 1 V over 10 µs. Open Statistics to read peaks of 1.621 V with 30 Ω, 1.229 V with 85 Ω and 1 V with 200 Ω. Switch to Current to check what the coil was doing at the same instants.
2. **Sensor bridge** starts with cursors at balance and at the 12 kΩ calibration point. The same sensor produces 135.802 mV with a 100 kΩ meter and 148.448 mV with a 1 MΩ meter. Circuit shows the three resistor settings and the nominal deck.
3. **Audio limiting** and **Harmonic content** use the same opposed diodes. The 1.8 V drive gives a third harmonic of 174.95 mV at the output. At 200 mV drive it falls below 1 µV. Fit reveals all 257 bins from DC to 64 kHz.

## Write a session

Save this example as `examples/coil.scope` beside [ring.cir](../examples/ring.cir).

```text
title Bench comparisons
study winding Coil resistance
circuit ring.cir
note Measure the peak and the time it takes to return to 1 V.
base 30 Ω
compare 85 Ω | Rcoil=85
compare More storage | Rcoil=85 Cout=1.5u
tran 4u 3m v(out) i(lcoil) --tol 1e-5
range 0 1.5m
cursors 422u 650u
```

```sh
mise run run -- scope examples/coil.scope
mise run run -- scope examples/coil.scope --json
mise run run -- scope examples/coil.scope build/coil.html
```

The first command runs all cases and summarizes the data. The second emits the complete session as JSON. The third builds a single HTML file from the assets in `web/`. Use `--assets DIR` to choose another trusted copy of those files. Append `--replace` to overwrite an existing report. Farad creates missing destination directories and writes a finished page by atomic rename. Avoid simultaneous writers to the same destination.

The title comes first. Each `study KEY TITLE` starts a new group. Keys use the same characters as circuit identifiers and serve as links within a report, for example `#winding`. The circuit path must be relative to the session directory. Keep the `.cir` file in that directory or a subdirectory. Blank lines and lines beginning with `*` are ignored. The study fields may appear in any order.

| Field | Meaning |
| --- | --- |
| `circuit FILE.cir` | Required base netlist |
| `note TEXT` | Optional measurement prompt |
| `base LABEL` | Display name of the unmodified circuit, default Nominal |
| `compare LABEL \| PART=VALUE ...` | One independent set of changes to the base circuit |
| `measured LABEL \| FILE.csv` | One optional [measurement file](calibration.md) in a DC or AC study |
| `design FILE.design` | One optional [design brief](design.md) for automatic stock selection |
| `range LOW HIGH` | Initial horizontal limits in axis units, including at least two recorded samples |
| `cursors A B` | Initial positions in the visible range, with optional engineering units |

Each study needs exactly one [DC or AC parameter sweep](sweeps.md), [frequency sweep](frequency.md), [transient](transient.md), [spectrum](instruments.md), [impedance or noise study](noise.md). Write the command as `dc`, `vary`, `ac`, `tran`, `spectrum`, `impedance` or `noise` followed by its usual arguments. Omit the netlist name, shell quoting, `--csv` and `--json`. For example, `ac 40 30k 241 --ref v(input) --unwrap --delay v(out)` produces gain, decibels, phase and group delay. The viewer separates signals with different units.

Comparisons accept [instance parameters](tolerances.md) such as `Qgain[bf]` and `D1[is]`. Use `Vin[peak]=300m` to change the amplitude of a sinusoidal drive for a transient or spectrum. A comparison cannot also change the swept parameter. All cases start from the same unmodified circuit. Changing two parameters together requires two assignments on one line.

A measurement CSV must use the study’s axis, name one of its signals and lie inside the full sweep. It can have a different spacing and direction. The matching view and the additional Residuals view snap to recorded positions. The solver recomputes each model at those positions. Other AC views retain the simulation grid. Diamonds mark samples with optional one-sigma bars. The CSV export includes uncertainty when visible and preserves missing measurements as empty cells.

The Rail impedance study compares lead inductance over a wide frequency span. Receiver noise shows output and input densities together with integrated RMS up to each frequency. The Sources table ranks noise contributions by their largest share of output variance across the visible cases. The table covers the complete specified band at every zoom level.

## Inspect a design

Add `design lowpass.design` to an AC study of `lowpass.cir`. The path is relative to the session. Farad searches the inventory once, then adds a comparison for the selected parts and another for their limiting setting when that differs from nominal. If no choice passes, the selected trace is labeled **Closest miss**. These cases count toward the four-comparison limit. Their settings must be valid in the chosen analysis, including the rule against changing a swept part.

Use Limits in **Filter from stock** to inspect exact measurements, tested extrema and required intervals. Selecting an underlined frequency returns to the matching magnitude view and puts cursor A there. Cursors interpolate between plotted samples. The design report uses separate solves at the exact targets. Its results stay fixed when the plot changes. **Loaded reference** checks a 100 kΩ instrument, then sweeps its input resistance to show how the signal changes with load. Circuit lists the brief and assignments for each study.

## Read and export

Click or tap the plot to position the selected cursor, drag a marker, or type into A and B. Arrow keys move by one sample. Add Shift for ten. The table shows both values and B minus A. Interpolation follows straight line segments on the displayed axes, including log frequency. Snap to sample selects the nearest point on that scale. Spectrum measurements always select bins. Missing data, including phase at a response zero, appear as gaps.

Drag across the plot to zoom and Shift-drag to pan. The range button zooms to the cursors. Fit or `0` restores the complete domain. Reset restores the specified range and cursor positions. Click a trace name to toggle it, or Shift-click to isolate it. Statistics always use the full record. For time series the mean and RMS use elapsed time, including irregular spacing around breakpoints.

Export offers three formats.

- CSV contains only visible traces and sampled positions inside the current range. Empty fields denote missing values. Frequencies, seconds and other quantities use SI scale.
- SVG redraws the plot at 1280 pixels wide with the selected traces, cursor markers and readouts.
- JSON includes every study, every original sample and all comparison settings, regardless of zoom or visibility. Undefined measurements are `null`. The saved URL fragment carries the view, cursor and zoom state separately.

The session format allows 20 studies, four comparisons per study and eight assignments per manually written comparison. Each run is limited to 8,193 plotted positions and 16 output channels. A complete report can contain 250,000 numbers including horizontal positions. Session files are limited to 64 KiB and each circuit to 128 KiB. Only share a report if its netlists, titles, filenames, observations, design briefs and comparison values are suitable for the recipient.

Run `mise run verify` to compare each bundled trace against separate CLI calculations. With a local Chromium executable installed, run `mise run test-demo` for browser interaction, responsive layout and file export checks. Set `CHROMIUM` to select the executable.
