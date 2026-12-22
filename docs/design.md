# Choose parts under load

Use `design` to compare real component values without editing a netlist between solves. The result is a ranked list of assignments. Farad leaves the original circuit unchanged.

```sh
mise run run -- design examples/bias.cir examples/bias.design --top 3
mise run run -- design examples/lowpass.cir examples/lowpass.design --csv
mise run run -- design examples/preamp.cir examples/preamp.design --json
```

## A divider with two requirements

The [3.3 V reference](../examples/bias.cir) drives a 100 kΩ input. A pair of equal 10 kΩ resistors produces only 1.571 V under that load. We want a tap near 1.65 V and about 160 µA drawn from the supply. Save the limits and the available parts together, as in [bias.design](../examples/bias.design).

```text
stock Rupper 1% E24 6.8k 15k
stock Rlower 1% E24 6.8k 18k
vary Vrail 1%
dc v(tap) 1.56V 1.74V
dc i(Rupper) 80uA 240uA
```

The stock ranges contain nine upper and eleven lower resistors. Each of the 99 pairs gets a nominal solve and eight end combinations of the two resistor tolerances and the supply tolerance. Eleven pairs pass. The first uses 9.1 kΩ over 10 kΩ. The lowest tap voltage occurs with 3.267 V, 9.191 kΩ and 9.9 kΩ. It is still 57 mV above the minimum.

## Write a brief

Use one directive per line. Blank lines and lines beginning with `*` are ignored. A semicolon or dollar sign starts an inline comment. Component names follow the [netlist rules](circuits.md).

| Directive | Meaning |
| --- | --- |
| `stock PART WIDTH E6 MIN MAX` | All E6 values in the inclusive range, across decades. E12 and E24 are also supported. |
| `stock PART WIDTH list VALUE ...` | Explicit inventory, sorted numerically. Repeated values are rejected. |
| `vary PARAMETER WIDTH [GROUP]` | A fixed component, source or device field with a spread. Uses the [tolerance file conventions](tolerances.md). |
| `dc SIGNAL LOW HIGH` | Closed interval on signed voltage, current or absorbed power at the bias point. |
| `ac HZ SIGNAL LOW HIGH [--ref SIGNAL]` | Closed interval on linear voltage or current magnitude, optionally divided by a reference phasor before taking the magnitude. |

Stock applies to resistors, capacitors and inductors. The width is a percentage from 0% up to but excluding 100%. Use 0% to hold the chosen value exact. Each nonzero stock width is independent. A `vary` line can describe a fixed part with a percentage or an absolute tolerance. Use matching group names for perfectly correlated changes, or prefix one group with `-` for opposing changes. A parameter cannot appear in both directives.

Use increasing bounds in the signal unit. An AC voltage ratio has no unit, an output voltage divided by current uses ohms, and current divided by voltage uses siemens. Magnitude bounds are nonnegative. Frequencies are individual test points. A repeated signal at a different frequency creates another goal. Every frequency shares the same DC bias for a given setting.

## Understand the order

For each reading Farad computes the absolute distance from the interval midpoint divided by the half-width. A score of zero is centered. One lands on a boundary. This normalizes the effect of different units and target widths. The largest distance across all goals, nominal readings and tolerance corners is the overall score. Pass status uses direct comparisons against the original bounds.

Passing designs come first. Smaller worst scores win, then smaller nominal scores. Exact ties keep ascending component order with the first declared part changing slowest. Only the leading five results are retained by default. Change this with `--top 1` through `--top 100`. If every choice misses, the command succeeds and reports zero passing combinations. Invalid input or a failed circuit solve exits with status 2. A failed solve stops the search and names the combination and corner.

The text report expands the best choice. CSV gives one row per retained choice, with a 1 or 0 pass flag, scores, SI values and nominal, minimum and maximum readings for each goal. In JSON, `values` follows `stock`, reading arrays follow `goals`, and `limiting.settings` follows `varied`. The limiting goal index starts at zero. Corner zero denotes the nominal solve. Other corners start at one with all offsets negative. Subtract one and read the bits from least significant to most significant, one per independent group in first-use order, fixed groups before stock. A set bit means the positive offset. The stored settings include the sign of any opposing variations.

## Check the choice

[lowpass.design](../examples/lowpass.design) combines E12 resistors with five capacitor values and three gain targets. Of 35 choices, four pass. The first uses 3.3 kΩ and 47 nF. The largest normalized distance comes from the gain at 1 kHz when both values are low. Open **Filter from stock** in the [offline scope](scope.md) to compare the curves, or inspect a similar design by adding `design lowpass.design` to your own study.

[preamp.design](../examples/preamp.design) checks a collector resistor against both DC headroom and two small-signal gains with a 20% variation in transistor forward gain. Only 3.3 kΩ passes all three requirements. For a narrow resonance or a nonlinear circuit, continue with a dense sweep and [interior tolerance samples](tolerances.md). Corners can miss interior extrema and a short list of frequencies can miss a notch. A passing count describes this inventory and these tests. It does not estimate manufacturing yield.

A brief is limited to 64 KiB, three stock parts, 96 values per part, 4,096 combinations, eight goals, 32 fixed variation entries and twelve independent tolerance groups. The combined budget is 100,000 readings, counting all goals at nominal and at every corner. The solver reuses a single bias and one solve per distinct frequency in each configuration.
