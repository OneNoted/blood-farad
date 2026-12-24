# Component variation and tolerances

## Test one change

```sh
build/farad dc examples/preamp.cir 'Qgain[bf]' 50 250 5 'v(collector)' 'ib(qgain)' --csv
build/farad vary examples/lowpass.cir C1 47n 220n 9 --at 2k --ref 'v(in)' 'v(out)' 'i(c1)'
build/farad vary examples/clamp.cir Vdrive -2 2 17 --at 1k 'v(out)'
```

A parameter is a part name or one instance field in brackets. Diodes accept `[is]` and `[n]`. Transistors accept `[is]`, `[bf]`, `[br]`, `[nf]` and `[nr]`. Changing a parameter affects only that element, even if another element shares its model. Quote bracket expressions to avoid shell expansion. Source values set DC bias and leave AC amplitude and phase intact.

`dc` reports signed operating-point probes. `vary` measures AC magnitudes at a fixed frequency. Both accept inclusive ascending or descending ranges, `--log` for positive endpoints, and `--csv` or `--json`. The optional AC reference divides complex values before taking magnitudes. A voltage divided by current gives ohms. Current divided by voltage gives siemens. A like-for-like ratio is dimensionless. Choosing a storage value as a DC target is an error.

## Tell Farad which parts move together

Each line of a tolerance file uses `PARAMETER WIDTH [GROUP]`. The width is the distance from nominal to either endpoint. Units follow [netlist rules](circuits.md). A percentage uses the absolute nominal value. For zero nominal values, use an absolute width.

```text
Rbias 1%
Rprobe 2%
Rtop 1% pair
Rbottom 1% pair
Vrail 50mV
```

The reference resistors form one independent group named `pair`. When `Rtop` moves up by 0.6%, `Rbottom` moves up by 0.6% too. If the second line for that pair used `Rbottom 2% -pair` instead, the same change would move the lower resistor down by 1.2%. Omit a group for independent variation. Names are case-insensitive. Both ends of every interval must lie inside the component’s permitted range. A parameter may occur only once. Files can use the same comments as a netlist.

## Check endpoints or sample the interior

```sh
build/farad tolerance examples/thermistor.cir examples/bridge.tol 'v(sense,ref)' --min 120mV --max 180mV
build/farad tolerance examples/thermistor.cir examples/matched.tol 'v(sense,ref)' --min 120mV --max 180mV
build/farad tolerance examples/bridge.cir examples/matched.tol 'v(sense,ref)' --min 120mV --max 180mV
build/farad tolerance examples/active-lowpass.cir examples/active-lowpass.tol 'v(out)' --at 1k --ref 'v(input)' --samples 500 --seed 321 --min 0.75 --json
```

With independent parts, 28 of 32 corners stay inside the window and the lowest reading is 107.15 mV. When the two reference resistors track each other, all 16 corners pass. With the meter connected, the lowest falls to 111.69 mV and only 12 of 16 pass, although the parts are the same.

By default, every independent group takes both endpoints. Five groups produce 32 corners. The first group alternates on each trial. The first trial places every group at −1. A negative member sign reverses its endpoints. A corner study can miss an interior peak, such as a filter tuned into resonance.

`--samples` replaces corners with independent uniform draws between −1 and +1 per group. The reproducible generator multiplies its state by 48271 modulo 2147483647 before each draw. The default seed is 1. Seeds range from 1 through 2147483646. Draws follow first occurrence of each group in the file. Uniform tracking is a modeling assumption. Use measured component distributions when assessing manufacturing yield.

The nominal reading is separate from all trials. Both limits are optional and inclusive. `--json` returns the first trial and ordered parameter values behind each observed extreme. The `parameters` array identifies their names and units. Population standard deviation divides by the number of trials. Percentiles interpolate between neighboring ordered readings at rank `p × (count − 1)` starting from zero. `--csv` includes every trial and, if a limit was supplied, a 1 or 0 pass indicator.

Up to 32 parameters, 12 independent groups for endpoint enumeration, or 2 to 20,000 uniform trials are supported. CSV reserves room for trial, measurement and pass columns and limits the export to 250,000 cells. A failed trial stops the command and identifies its settings. No failed samples drop out of the denominator.

## Rank contributions

```sh
build/farad sensitivity examples/thermistor.cir examples/matched.tol 'v(sense,ref)'
build/farad sensitivity examples/active-lowpass.cir examples/active-lowpass.tol 'v(out)' --at 1k --ref 'v(input)'
build/farad sensitivity examples/preamp.cir examples/preamp.tol 'v(collector)' --json
```

Each row varies a single group. A row for a shared group lists its members with their signs. In JSON an independent parameter has the prefix `@`. The signed slope is the derivative with respect to the group offset at zero, expressed in the output unit for one full tolerance. The last two columns solve the whole circuit at offsets −1 and +1 for that group. Strong asymmetry about nominal warns that the linear approximation may miss the limiting setting.

Farad differentiates the modified nodal equations and reuses their nominal factorization. AC analysis propagates the change through both the nonlinear bias and the complex signal. The magnitude of a phasor crossing through zero may have a cusp. In that case, use finite variations. The first-order half range sums absolute slopes. The uniform standard deviation is `sqrt(sum(slope²) / 3)`. Both estimates assume a locally linear response.
