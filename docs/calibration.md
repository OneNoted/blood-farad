# Compare measurements and estimate component values

## Why the meter reads low

The [bridge](../examples/bridge.cir) assumes a 100 kΩ meter and a 10 kΩ upper resistor. Its [synthetic measurement record](../examples/bridge.csv) uses 93.5 kΩ and 10.06 kΩ, with small offsets added to the calculated voltages and readings rounded to 10 µV. The input column is the sensor resistance.

```sh
mise run run -- compare examples/bridge.cir examples/bridge.csv
mise run run -- fit examples/bridge.cir examples/bridge.csv Rmeter 50k 150k Rbias 9k 11k
```

The nominal circuit overestimates every measurement. Its error grows from +2.61 mV at the lowest resistance to +7.19 mV at the highest. The two adjustable parameters explain different features of this pattern. The bias resistor moves the balance point. The meter attenuates the bridge voltage on both sides of balance.

The estimate is 93.440 kΩ for the meter and 10.0597 kΩ for the bias resistor. RMS error falls from 4.985 mV to 53.75 µV. The command prints a `compare Fitted | ...` line you can paste into a [scope session](scope.md). It never edits the input deck.

## What one frequency response can tell you

The [filter record](../examples/lowpass.csv) uses the magnitude of the transfer from `in` to `out`. These synthetic values come from the closed-form response of a 1 kΩ resistor and a 107 nF capacitor, with small added offsets and four decimal places of precision.

```sh
mise run run -- compare examples/lowpass.cir examples/lowpass.csv --csv
mise run run -- fit examples/lowpass.cir examples/lowpass.csv C1 40n 200n --json
```

With resistance fixed at 1 kΩ, the estimate is 107.018 nF. The model has gain `1 / sqrt(1 + (2πfRC)²)`. Any pair with the same product gives the same curve. Accordingly, fitting both components from those voltage ratios fails with a diagnostic naming the pair. One way to separate them is to measure the resistance independently. A returned estimate always depends on the circuit model and the fixed values in it.

## Measurement CSV

Use UTF-8, a header and one sample per row. The columns are in SI units. Cells can also use Farad engineering notation, including `1Meg`, `4.7k` and `200uV`.

```csv
"rprobe [ohm]","v(sense,ref) [V]","sigma [V]"
6800,-0.29082,0.00010
8100,-0.16174,0.00010
10000,-0.00438,0.00008
```

- For DC, use a sweepable [parameter](tolerances.md) in the first column and one signed [probe](sweeps.md) in the second. Example headers include `Vin [V]`, `Qgain[bf]`, `ib(qgain) [A]` and `p(r1) [W]`. Quote fields containing commas.
- For AC, use `frequency [Hz]` and one magnitude. Examples are `mag(v(out)) [V]`, `mag(v(out)/v(in))` and `mag(v(out)/i(c1)) [ohm]`. Ratios divide the complex signals before taking magnitude. Use positive frequencies and nonnegative readings. Keep the appropriate two columns from an AC CSV export. Phase and decibels are unsupported here.
- The optional third column gives a positive standard deviation for each reading. Its header is `sigma` with the same unit as the measured signal. Use no brackets for a dimensionless ratio.
- Supply one to 4,096 positions, strictly increasing or decreasing. Spacing can be irregular. Empty fields, extra columns, multiline values and embedded quotes are rejected. The file limit is 512 KiB.

`compare` solves the circuit at every listed input. Each residual is model minus measurement. Bias is the signed arithmetic mean, RMS uses all rows equally and the maximum is the largest absolute residual. The first occurrence wins a tie. A standardized residual divides by that row’s uncertainty. With `--json`, `readings.columns` describes each column in `readings.rows`. With `--csv`, the summary is omitted.

## Fit controls and uncertainty

Give one or two groups of `PART MIN MAX`. Each interval includes the nominal value, which is the starting point. The fit minimizes the sum of squared residuals, divided individually by sigma before squaring when supplied. This can improve the weighted result at the expense of ordinary RMS. A part cannot serve as both the independent variable and an unknown. DC bias does not change the AC response of a linear network.

Farad rescales positive intervals logarithmically and intervals containing zero or negative values linearly. Analytic circuit derivatives include bias changes in nonlinear devices. A damped least-squares step minimizes a local model inside the bounds. The solver rejects uphill steps and retries with stronger damping. It stops at a stationary point or reports a stall after 16 unsuccessful attempts or 60 iterations. Starting values matter and a local optimum can differ from the global one.

The local standard errors use linearized covariance. With sigma supplied, the calculation assumes independent measurement errors of those sizes. Otherwise it estimates a common deviation from the remaining residual degrees of freedom. A pair with nearly parallel sensitivity columns cannot be separated reliably. The solver rejects a normalized second orthogonal component smaller than `1e-8`. Correlation close to either +1 or −1 is also a reason to check identifiability. Bound-constrained fits and unweighted fits without residual degrees of freedom omit the uncertainty estimates. These figures do not account for model errors, uncertain inputs or correlated instrument drift.

## Inspect the remaining errors

Run `mise run demo`. Open `build/farad.html` and select Meter calibration or Filter calibration. Recorded diamonds use the original measurement positions. Error bars extend one supplied standard deviation on each side. In Residuals, hide the nominal case to inspect the fitted errors on a tighter vertical scale. Statistics includes standardized RMS where sigma is present.

The [lab file](../examples/lab.scope) shows how to combine a measured CSV, a nominal circuit and the fitted assignments in one study. The HTML includes all recorded values, uncertainties, model predictions and residuals.
