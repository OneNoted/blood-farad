# Capturing a waveform

Specify the output spacing first, followed by the stop time. Both take seconds, including engineering suffixes. The last row lands on the requested stop even if the interval does not divide it evenly.

```sh
mise run run -- tran examples/pulse.cir 100u 600u --edges 'v(in)' 'v(out)' 'i(cout)'
mise run run -- tran examples/ring.cir 5u 2m --tol 1e-6 'v(out)' 'i(lcoil)' --csv
mise run run -- tran examples/sensor.cir 5u 500u --from 200u 'v(raw)' 'v(out)' --json
```

Every run starts with a DC solve at the source values at time zero. All capacitors begin with the resulting voltages and zero current. Inductors carry their DC currents. A floating capacitor without a return path prevents startup. `--from` delays the first recorded sample while preserving earlier simulation history. Subsequent regular samples are relative to that start time.

By default, the solver lands on each source breakpoint internally. Add `--edges` to record those extra rows. A breakpoint coinciding with a regular sample appears once. Current at a corner follows the interval ending there. Reduce the output spacing to resolve peaks between breakpoints.

See the [instrument guide](instruments.md) for measurements on a transient record, including rise time, energy and harmonic distortion.

## Defining sources

A waveform may follow the optional DC and AC settings on an independent voltage or current source. Without an explicit DC setting the waveform at zero also defines the ordinary DC bias. An explicit DC value overrides that bias for steady-state commands. Time simulations always use the waveform.

| Waveform | Arguments |
| --- | --- |
| `PULSE(0 3.3 50u 2u 2u 250u 500u)` | Low and high levels, delay, rise, fall, high duration and period |
| `PWL(0 2u 100u 2u 150u 24u 350u 24u)` | Alternating times and levels, starting at time zero |
| `SIN(1.65 0.1 1k 100u 20 30)` | Offset, amplitude, hertz, optional delay, exponential damping in inverse seconds and phase in degrees |

Levels take the unit of the source. Times take seconds. Pulse transitions and high duration must be positive, and the period must accommodate all three. PWL times increase strictly, interpolation is linear and the last value is held. A delayed sine holds its initial phase value up to the delay, then uses elapsed time for both phase evolution and decay. Use commas or spaces inside parentheses.

## Choosing the integration settings

The default uses trapezoidal integration. A backward Euler interval at startup and after each breakpoint damps history errors introduced by a change of slope. `--method be` uses backward Euler throughout. That setting adds numerical damping and can suppress ringing. `--max-step` caps internal time advances, defaulting to the output interval. A sine source also imposes at least 32 intervals per period.

Adaptive integration compares one step with two half steps. It keeps the finer result and retries intervals whose estimated local error exceeds `--tol`. The error compares capacitor voltages and inductor currents against the largest absolute starting or trial value with floors of 1 mV and 1 µA. The default tolerance is 0.0001 and the accepted range is 1e-8 through 0.01. This controls local stored-state error. Check convergence of peaks, derivatives and small differences separately by reducing both tolerance and maximum step.

```sh
mise run run -- tran examples/ring.cir 10u 2m --method be --fixed --max-step 1u 'v(out)' --json
```

`--fixed` disables step doubling. Breakpoints, output times and the sine ceiling can still shorten an interval. JSON includes `stats` with accepted and rejected intervals, factorization count, breakpoint count, maximum accepted local error estimate and extreme accepted interval lengths. An adaptive interval uses three solves. Output is bounded to 20,001 rows and 200,000 signal values. Each run permits 100,000 attempted intervals. Source schedules are evaluated on demand and a small cache reuses matrix factors for recurring step lengths.
