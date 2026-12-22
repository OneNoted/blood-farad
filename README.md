# Farad

A circuit simulator in Blood for exploring small analog designs, from DC operating points to transient waveforms.

## Build

Install [mise](https://mise.jdx.dev/) and review [mise.toml](mise.toml). Mise builds the pinned [Transfusion](https://github.com/AfkaraLP/transfusion) interpreter once and shares it between projects.

```sh
mise trust
mise install
mise run test
mise run run -- --help
```

## Loaded divider

Place the upper resistor from the supply to the tap and the lower resistor from the tap to ground. The optional load connects from tap to ground, in parallel with the lower resistor.

```sh
mise run run -- divider 6V 1k 1k 1k
mise run run -- divider 3.3V 10k 12k 100k --json
```

With a 6 V supply and three equal 1 kΩ resistors, the tap falls from 3 V open circuit to 2 V under load. The source resistance looking back into the divider is 500 Ω. The upper resistor dissipates 16 mW and each remaining resistor dissipates 4 mW.

Bare values use SI units. Both `M` and `m` mean milli. Use `Meg` for mega, `u` or `µ` for micro, and `k` for kilo. JSON returns unrounded volts, ohms, amperes and watts.
