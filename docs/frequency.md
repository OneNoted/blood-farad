# Frequency response

Use an independent voltage or current source with an AC magnitude and optional phase in degrees. Its ordinary DC value can appear first.

```text
Vin input 0 DC 1.65 AC 0.1 30
Rinput input output 1k
Cfilter output 0 100nF
```

Here the AC excitation is 0.1 V at 30°. The DC operating point sees only the 1.65 V bias. A source without an AC magnitude contributes zero excitation, and `AC` alone still needs a magnitude. Farad sums all complex source contributions. A voltage source with zero AC magnitude imposes a small-signal short. A current source with zero AC magnitude imposes zero small-signal current.

Capacitance is in farads and inductance in henries. Include a scale and matching unit in `100nF` or `10mH`, or omit the unit as in `100n`. To spell one farad explicitly use `1F`. Lowercase `1f` is one femtofarad. All capacitances and inductances must be positive. In a DC calculation the capacitor is open and the inductor is a zero-volt current-sensing branch. Model losses explicitly, as in the [loaded resonator](../examples/resonator.cir).

## Phasors and Bode curves

```sh
mise run run -- phasor examples/lowpass.cir 1591.54943 'v(out)' 'i(c1)' --json
mise run run -- ac examples/active-lowpass.cir 10 100k 81 --ref 'v(input)' --unwrap --delay 'v(out)' --csv
mise run run -- ac examples/lowpass.cir 1k 10k 10 --linear --ref 'i(r1)' 'v(in)'
```

`phasor` gives real and imaginary parts at one frequency. `ac` takes start and stop frequencies in hertz followed by the total number of samples, inclusive of both endpoints. Spacing is logarithmic by default. Choose `--linear` for equal spacing. The same [probe syntax](sweeps.md) works except for instantaneous power. The limit is 100,000 signal and frequency pairs.

Each output has a magnitude, level and phase. Level is 20 log₁₀ of the magnitude in the named unit. A voltage level uses a 1 V reference in the same phasor convention as the given excitation. There is no implicit peak-to-RMS conversion. Use `--ref` to divide every output phasor by one measured signal before conversion. Voltage divided by current gives ohms. Current divided by voltage gives siemens. A zero denominator stops the calculation.

Phase is in degrees. `--unwrap` follows the nearest cycle between samples. Densify the scan if the phase might change by more than 180° between adjacent samples. At an exact null, level, phase and group delay are unavailable. JSON uses null and CSV uses empty fields. Unwrapping restarts after each gap.

`--delay` adds the negative angular phase derivative in seconds. With the convention exp(jωt), the circuit equations are (G + jωM)x = b, where M contains the capacitor and inductor coefficients. Farad reuses the factored matrix to solve for dx/dω with right side −jMx. It includes the explicit ω in capacitor current and subtracts the reference signal’s phase slope. The result at a sampled frequency is independent of neighboring samples. Near a cancellation, a tiny magnitude can make phase and its derivative unreliable.

## Measuring a passband

```sh
mise run run -- band examples/bandpass.cir 100 100k 43 'v(out)' --ref 'v(input)' --json
mise run run -- band examples/notch.cir 1 10Meg 101 'v(out)' --drop 6
```

The `band` command takes an increasing positive range and at least three log-spaced samples. It refines detected local maxima and minima in log frequency, then bisects crossings of a threshold relative to the strongest observed response. The default is the half-power level, approximately 3.0103 dB below the peak. Choose `--drop` for a different positive dB difference.

An interval extending to a scan boundary is marked clipped. Only intervals with both crossings have a measured width. At the half-power level those intervals also include Q, the geometric mean of the edge frequencies divided by their separation. This describes the observed bandwidth. Multiple peaks can share a single interval. The search refines up to 64 detected turns and can miss narrow features between samples. Widen the limits and increase the point count to confirm a result.
