# Junctions and bias

A diode uses an anode, a cathode and a named junction model. The declaration can come before or after the component.

```text
Vin rail 0 DC 3.3
Rlimit rail led 330
Dlight led 0 indicator
.model indicator D(IS=2e-20 N=1.8)
```

`IS` is the saturation current in amperes, between 1e-30 and 1, with a default of 1e-14. `N` is the ideality factor, from 0.1 to 20 with a default of 1. The model uses a fixed temperature of 27 °C and the Shockley law with thermal voltage kT/q. With voltage v from anode to cathode, the current is `IS × expm1(v / (N × kT/q))`. The slope at that bias is `(I + IS) / (N × kT/q)`.

These are simplified example models. Device capacitance, reverse breakdown, internal resistance, charge storage, self-heating and optical behavior are omitted. Include physical series resistance explicitly. Unknown model parameters cause an error.

## Bias and incremental loading

```sh
mise run run -- op examples/indicator.cir --json
mise run run -- port examples/indicator.cir led 0 100
mise run run -- dc examples/clamp.cir Vdrive -2.4 2.4 25 'v(out)' 'i(dpos)' 'i(dneg)' --csv
mise run run -- phasor examples/clamp.cir 1k 'v(out)' 'i(dpos)'
```

The operating point and each DC sweep sample solve the nonlinear device equations. For the clamp, a positive input forward biases one branch and the opposite input exchanges their roles. AC commands first solve the DC bias and replace each exponential branch with its differential conductance. A one-volt AC magnitude conveniently reports gain numerically. A large physical signal that moves the operating point needs transient simulation.

For a nonlinear network `port` reports an incremental resistance at the unloaded bias and sets `incremental` to true in JSON. A requested finite load adds its conductance to the original circuit and triggers a new nonlinear solve. A 100 Ω load on the example indicator pulls the tap far enough down that a straight-line approximation would give the wrong answer.

## Time-domain rectification

```sh
mise run run -- tran examples/detector.cir 10u 2m --tol 1e-6 'v(input)' 'v(envelope)' 'i(dcharge)' --csv
mise run run -- tran examples/rectifier.cir 20u 2m --tol 1e-6 'v(high,low)' 'i(vin)' --json
```

The detector charges on positive peaks. Its capacitor then discharges mostly through the 10 kΩ bleed resistor. The full-wave example uses four diodes, a floating capacitor and a 10 MΩ meter on the low side. Measure the differential voltage across the load. A trace of the high terminal alone mixes the output with motion of its reference.

## Convergence

Newton iteration solves for corrections to node voltages and branch currents. The solver limits increases in trial junction voltage and uses compensated sums for linear equation errors. Acceptance requires a small voltage correction, agreement between tangent and actual diode current, and a scaled check of the full equations. The limit is 100 iterations per solve. No conductance is added to force a DC return.

A failure names the operating point or time and, where possible, the affected branch. Check source directions, supply levels and DC return paths. An ideal current source trying to force reverse current beyond saturation may have no finite solution. A smaller time step can help near rapid changes of bias. The `newton_steps` and `hardest_solve` statistics count work during time stepping, including rejected trials, and exclude the initial bias.

The optional reference suite compares direct junction biases with a separate bisection of the resistor load line. It also checks ngspice DC, frequency and transient results. Small differences in thermal constants and reverse-bias approximations can be visible at high precision.
