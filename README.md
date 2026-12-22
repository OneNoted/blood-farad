# Farad

Farad is a circuit simulator written in Blood. Start with a low-voltage circuit in a text file and measure how much a readout changes the signal you meant to observe.

## Build

Install [mise](https://mise.jdx.dev/) and review [mise.toml](mise.toml). Mise builds the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter once. Running calculations requires no network service or device connection.

```sh
mise trust
mise install
mise run test
mise run run -- --help
```

## Open the interactive lab

```sh
mise run demo
```

Open `build/farad.html` in a browser. Compare coil damping, filter gain, sensor loading and audio distortion in sixteen studies. Drag the cursors, switch between signals and save an SVG plot or CSV samples. The [scope guide](docs/scope.md) shows how to build a standalone report from your own circuits. Two calibration studies include synthetic observations with uncertainty and show how closely the simulated models agree with them.

## Try a measurement

The [sensor bridge](examples/thermistor.cir) uses two voltage dividers on a 3.3 V rail. The sensor is represented by its resistance at one temperature. Predict the voltage with a 100 kΩ meter connected, then check it against the [wired circuit](examples/bridge.cir).

```sh
mise run run -- check examples/thermistor.cir
mise run run -- port examples/thermistor.cir sense ref 100k
mise run run -- op examples/bridge.cir
mise run run -- op examples/bridge.cir --json
```

The open terminals differ by 150 mV. A source resistance of 10.455 kΩ brings the reading down to 135.802 mV. Find `rmeter` in the operating point to confirm the drop and the 1.358 µA flowing into the meter. Reverse the names `sense` and `ref` to reverse the reading.

## Choose parts

```sh
mise run run -- design examples/bias.cir examples/bias.design --top 3
```

Eleven of 99 stocked resistor pairs meet the voltage and current limits with a 100 kΩ load. The [design guide](docs/design.md) shows how to specify preferred values, tolerance groups and gain targets. Open **Loaded reference** in the lab to compare the first choice with its limiting corner.

## Estimate a component

```sh
mise run run -- compare examples/lowpass.cir examples/lowpass.csv
mise run run -- fit examples/lowpass.cir examples/lowpass.csv C1 40n 200n
```

With a fixed 1 kΩ resistor, the synthetic frequency measurements give a capacitance of 107.018 nF. Use the [calibration guide](docs/calibration.md) to bring your own readings and check which parameters they can identify.

## Loaded divider

Place the upper resistor from the supply to the tap and the lower resistor from the tap to ground. The optional load connects from tap to ground, in parallel with the lower resistor.

```sh
mise run run -- divider 6V 1k 1k 1k
mise run run -- divider 3.3V 10k 12k 100k --json
```

With a 6 V supply and three equal 1 kΩ resistors, the tap falls from 3 V open circuit to 2 V under load. The source resistance looking back into the divider is 500 Ω. The upper resistor dissipates 16 mW and each remaining resistor dissipates 4 mW.

Bare values use SI units. Both `M` and `m` mean milli. Use `Meg` for mega, `u` or `µ` for micro, and `k` for kilo. JSON returns unrounded volts, ohms, amperes and watts.

## Reference

- [Netlist syntax, signs and solver limits](docs/circuits.md)
- [Signal probes and DC sweeps](docs/sweeps.md)
- [Phasors, Bode curves and passbands](docs/frequency.md)
- [Pulse sources and transient captures](docs/transient.md)
- [Diode models and bias](docs/diodes.md)
- [Transistor models and transfer measurements](docs/transistors.md)
- [Component tolerances, matching and sensitivity](docs/tolerances.md)
- [Stocked parts and circuit design limits](docs/design.md)
- [RMS, timing, settling, spectra and distortion](docs/instruments.md)
- [Port impedance and noise budgets](docs/noise.md)
- [Bench measurements and component fitting](docs/calibration.md)
- [Offline scope and comparison sessions](docs/scope.md)

## Releases

- [Preferred component choices in v0.12.0](docs/releases/v0.12.0.md)
- [Impedance and noise in v0.11.0](docs/releases/v0.11.0.md)
- [Measurement calibration in v0.10.0](docs/releases/v0.10.0.md)
- [Interactive circuit lab in v0.9.0](docs/releases/v0.9.0.md)
- [Waveform instruments in v0.8.0](docs/releases/v0.8.0.md)
- [Design variation in v0.7.0](docs/releases/v0.7.0.md)
- [Amplifier measurements in v0.6.0](docs/releases/v0.6.0.md)
- [Nonlinear measurements in v0.5.0](docs/releases/v0.5.0.md)
- [Time-domain analysis in v0.4.0](docs/releases/v0.4.0.md)
- [Filter measurements in v0.3.0](docs/releases/v0.3.0.md)
- [Controlled sources and component sweeps in v0.2.0](docs/releases/v0.2.0.md)
- [DC operating points and output loading in v0.1.0](docs/releases/v0.1.0.md)

`mise run test` checks the native suite. With Python 3.10+ and ngspice installed, `mise run verify` also compares the bridge and seeded random networks with ngspice. The independent checks create their own temporary circuits. No external simulator participates in Farad calculations.
