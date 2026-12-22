# Measuring simulated waveforms

## Average, ripple, charge and energy

```sh
mise run run -- measure examples/detector.cir 5u 4m --from 3m 'v(envelope)' 'p(rbleed)'
mise run run -- measure examples/pulse.cir 10u 1m --edges 'i(cout)' 'v(out)' 'p(rin)' --json
```

`measure` accepts the [transient solver options](transient.md) and up to sixteen signals. It reports the first occurrence of each extreme, peak-to-peak span, time average, total RMS and AC RMS after removal of the time average. Signed integrals use coulombs for current, joules for power and volt-seconds for voltage. A load absorbing energy has a positive integral.

Each straight segment between recorded points contributes duration times the average of its endpoints. The mean square of a segment joining `a` and `b` is `(a² + ab + b²) / 3`. A centered calculation preserves the AC component when ripple is small relative to DC. Measurements weight actual elapsed times, including shorter terminal intervals and extra `--edges` rows. Peaks and curvature between samples remain invisible. Reduce output spacing to check convergence, especially for current pulses. A small internal step alone cannot add missing output rows.

## Logic timing

```sh
mise run run -- timing examples/pulse.cir 2u 3m 'v(in)' 0 3.3 --edges
mise run run -- timing examples/pulse.cir 2u 3m 'v(out)' 0 3.3 --edges --json
```

Give the nominal low and high levels in signal units. A rising transition starts when the signal leaves the lower 10% region and ends upon reaching 90%. The next transition must travel back across the same range. A return to the starting region discards an unfinished edge. Midpoint chatter before reaching the destination uses the last midpoint crossing toward that destination. Linear interpolation locates crossings.

Cycles span three consecutive complete edges beginning with the first observed direction. Adjacent cycles share one edge. The frequency is the reciprocal of mean period and duty is total high time divided by total complete-cycle time. Clipped cycles do not contribute. Missing measurements are `null` in JSON. Per-edge and per-cycle arrays contain absolute times in seconds and duty as a fraction.

## Step response

```sh
mise run run -- step examples/ring.cir 2u 4m 'v(out)' 0 1 --band 2% --tol 1e-6
```

Supply initial and target levels in either direction. The result uses the first complete transition toward the target. Overshoot is the excursion past the target and undershoot the excursion behind the initial level, each divided by absolute step size. Final error is the last reading minus the target. Both rising and falling steps use this sign convention.

The default settling band extends 2% of the total step on either side of the target. `settled_s` is the last interpolated entry that holds through the requested stop. This is an absolute simulation time. Subtract the time of the input transition for elapsed delay. A trace always within the band returns the start time and sets `always_in_band`. A trace ending outside it returns `null`. Run long enough to see later excursions.

## Spectrum

```sh
mise run run -- spectrum examples/tones.cir 15.625u 256 'v(out)' --window rect
mise run run -- spectrum examples/limiter.cir 10u 1024 'v(out)' --window blackman-harris --remove-dc --csv
```

`spectrum FILE STEP COUNT SIGNAL` samples at `start + i × STEP` for `i` from zero through `COUNT − 1`. The sample count must be a power of two from 8 through 16,384. The bin spacing is `1 / (COUNT × STEP)`. `--from` sets the first recorded time while retaining earlier solver history. Do not use `--edges` with a transform.

Choose periodic Hann (default), rectangular (`rect`) or four-term `blackman-harris` weighting. Rectangular weighting works well when all signal components complete whole cycles in the record. Hann and Blackman–Harris reduce leakage at the cost of wider peaks. `--remove-dc` subtracts the unweighted sample mean before windowing. The transform divides by the sum of weights and doubles interior positive-frequency bins. DC and Nyquist keep their original scale.

Amplitudes are peak values. Decibels use 20 times the logarithm base ten of peak magnitude in the signal’s SI unit. Phase is relative to a cosine at capture start. Exact nulls have blank CSV decibels and phase or JSON nulls. Ignore phase close to the numerical noise floor. Text ranks up to ten local maxima above one trillionth of the strongest positive-frequency bin. Use `--csv` or `--json` for all bins. Reduce spacing to avoid aliasing. Known sine drives at or above Nyquist are rejected. Sharp edges and nonlinearities can generate additional high frequencies.

## Coherent harmonic distortion

```sh
mise run run -- distortion examples/tones.cir 1k 'v(out)' --harmonics 3
mise run run -- distortion examples/limiter.cir 1k 'v(out)' --drive Vin 200mV --cycles 2 --samples 256 --harmonics 9
mise run run -- distortion examples/limiter.cir 1k 'v(out)' --drive Vin 1.8V --cycles 2 --samples 256 --harmonics 9 --json
```

The specified fundamental sets the recording interval. By default Farad captures four periods in 512 samples and reports through the eighth harmonic. `--harmonics` accepts 2 to 64 and includes the fundamental. The highest order must be strictly below Nyquist. `--drive` changes the peak amplitude of one `SIN` source during that run. It leaves the netlist intact.

Farad removes the sample mean and uses rectangular weighting. THD is the root-sum-square of the selected higher harmonic amplitudes divided by the fundamental. Relative levels are in dBc. Other bins contribute to a separate RMS ratio that includes leakage, startup drift and unselected harmonics. Both ratios are fractions in JSON. A fundamental at or below 10⁻¹² of the largest AC bin is unresolved. Use `--from` to let startup decay. A changing residual or THD with record length can indicate incomplete settling, aliasing or a frequency mismatch.
