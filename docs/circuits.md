# Writing a circuit

Use UTF-8 text with one statement per line. The first line is parsed like every other line. A descriptive name needs the optional `.title` directive at the start.

```text
.title Two biased nodes
Iup 0 a DC 4m
Rleft a 0 1k
Voffset a b 2
Rright b 0 1k
.op
.end
```

Here a current source injects 4 mA into `a`. The voltage source forces `a` to sit 2 V above `b`. Both nodes have a path to ground through equal resistors. Their voltages are 3 V and 1 V.

| Statement | Meaning |
| --- | --- |
| `Rname p n value` | Positive resistance in ohms |
| `Vname p n [DC] value` | Ideal voltage source imposing the specified drop in volts |
| `Iname p n [DC] value` | Ideal current source from p to n in amperes |
| `Cname p n value`, `Lname p n value` | [Capacitance in farads and inductance in henries](frequency.md) |
| `E`, `G`, `F`, `H` | [Controlled sources](sweeps.md#modeling-feedback) |
| `Dname p n model` | [Exponential diode from anode to cathode](diodes.md) |
| `Qname c b e model` | [NPN or PNP transistor](transistors.md) |
| `.op` | Optional operating-point marker. The command line selects the analysis. |
| `.end` | Optional end marker. Later statements are errors. |

Voltage and current sources also accept [AC magnitude and phase](frequency.md) and [time-varying waveforms](transient.md).

A star at the start of a trimmed line marks a comment. A semicolon or dollar sign ends a statement. Names are case-insensitive, 1 to 64 ASCII characters long, and may contain letters, digits and `_ . - + :` without spaces. Use `0` or `GND` for the common reference. The positive and negative terminals of each ordinary branch must differ. A transistor allows its base to share a terminal. Element names must be unique.

Numbers accept a sign, decimal point, scientific exponent, optional scale and optional matching unit without spaces. `2.2k`, `2.2kOhm`, `2.2kΩ` and `2200` give the same resistance. Use `T G Meg k m u n p f` from tera through femto. Prefixes ignore case, so `1M` means one milliohm in a resistor. Both micro signs `µ` and `μ` work. Unknown suffixes, mismatched units and nonfinite values are errors.

## Reading a result

`check FILE` validates syntax and limits. Run `op FILE` to check whether the circuit has a unique operating point. The `--json` form includes ground, node names and potentials, element names, terminal voltage, current and signed power, all in SI units. Reported voltage is V(p) − V(n), and current is positive entering p. For a two-terminal branch their product is absorbed power. A transistor includes the base contribution too. A supply delivering energy therefore has negative watts.

`port FILE POS NEG [LOAD]` observes an existing pair of nodes. Any elements already connected to them stay in the circuit. For a linear network with no added load, the first solve gives the voltage between those nodes. A second solve sets independent sources to zero and injects one ampere from NEG to POS. The resulting voltage is the equivalent resistance in ohms. Supply a positive resistance to predict the new voltage, current and dissipation. For nonlinear devices the [bias and loading rules](diodes.md#bias-and-incremental-loading) differ. Use `--json` last to obtain full precision.

## Numerical limits

Modified nodal analysis allocates one unknown per non-ground node and one branch current per voltage constraint. The dense solver allows 128 unknowns, 512 parts, 4,096 bytes per line and 1 MiB per netlist. It scales rows and columns, performs partial pivoting, rejects normalized pivots below 10⁻¹⁴ and checks each solution against the original matrix.

The JSON `residual` is the maximum absolute equation error after row scaling, divided per row by the larger of the scaled solution norm and the sum of absolute contributions including the right side. `max_kcl_amps` is the worst absolute node current imbalance, including ground. `balance_watts` is the sum of signed branch powers. Inspect the latter two in the units of your signal. A small residual alone cannot guarantee an accurate solution for poorly conditioned values.

A floating island needs a DC return. An ideal current source alone does not provide one. Even two identical voltage sources connected in parallel leave the current split undetermined. Model the intended physical series resistance or remove the redundant constraint. No hidden leakage or grounding elements are inserted.
