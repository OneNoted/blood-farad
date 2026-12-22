# Probes and DC sweeps

Farad accepts one to sixteen distinct signals after the command arguments. Quote expressions to keep the shell from interpreting parentheses.

| Signal | Measurement |
| --- | --- |
| `'v(out)'` | Voltage relative to ground |
| `'v(sense,ref)'` | Potential at sense minus the potential at ref |
| `'i(vrail)'` | Signed current into the first terminal of vrail |
| `'ic(q1)'`, `'ib(q1)'`, `'ie(q1)'` | [Collector, base and emitter currents](transistors.md), with `i(q1)` equivalent to `ic(q1)` |
| `'p(rmeter)'` | Signed power absorbed by rmeter |

```sh
mise run run -- probe examples/bridge.cir 'v(sense,ref)' 'i(rmeter)' 'p(vrail)'
mise run run -- dc examples/bridge.cir Rprobe 8k 12k 5 'v(sense,ref)' 'p(rmeter)' --csv
mise run run -- dc examples/feedback.cir Vin 200m -200m 9 'v(out)' 'i(eamp)' --json
mise run run -- dc examples/feedback.cir Eamp 1k 1Meg 4 --log 'v(out)'
```

The `dc` command takes a file, component name, first value, last value and point count. Both endpoints are included. Use [per-device fields](tolerances.md#test-one-change) such as `Qgain[bf]` to vary an individual model parameter. Choose 2 to 20,001 points. Add `--log` immediately after the count for a geometric progression with strictly positive endpoints. Descending order is supported. A singular or out-of-range sample stops the command without printing a partial table.

In a linear circuit an independent source sweep factors the fixed system once. Changing a passive value or dependent gain changes the matrix, so each setting gets its own factorization. The input file stays unchanged.

Use `--csv` to write SI data with a quoted name and unit in each header. `--json` gives a title, an ordered array of columns with `name` and `unit` fields, and numeric rows. The first column of a sweep holds the component setting. A single `probe` result has one row with only the requested signals. An empty unit denotes a dimensionless gain.

## Modeling feedback

[The non-inverting amplifier](../examples/feedback.cir) drives a load through 50 Ω of output resistance. A feedback divider sends one tenth of the output to the inverting input. With a 200 mV input, the ideal closed-loop value would be 2 V. Sweep `Eamp` to see how finite open-loop gain affects that result. The source has no rail clipping, slew limit, noise or bandwidth rolloff.

| Element | Relation between output and control |
| --- | --- |
| `Ename p n cp cn gain` | Output voltage equals gain times V(cp) − V(cn), with the subtraction performed first |
| `Gname p n cp cn gm` | Output current equals gm in siemens times the control voltage |
| `Fname p n Vsense gain` | Output current equals gain times the current through Vsense |
| `Hname p n Vsense rm` | Output voltage equals the transresistance in ohms times the current through Vsense |

Use a zero-volt independent source in series with a branch to sense its current. The controlling source may come later in the file. Its first terminal defines the positive direction. All four gain parameters accept signed values. The test current in `port` leaves dependent sources active.
