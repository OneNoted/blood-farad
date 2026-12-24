# Port impedance and noise

## Find a supply resonance

[The bypass network](../examples/bypass.cir) includes resistance and inductance in a supply lead. A bulk capacitor and a smaller ceramic part sit near a resistive load. Both have series resistance and the smaller part also has lead inductance.

```sh
build/farad impedance examples/bypass.cir 100 30Meg 401 'v(load)' --csv
build/farad impedance examples/bypass.cir 15k 35k 5 'v(load)' --linear
build/farad impedance examples/bridge.cir 1 1k 4 'v(sense,ref)'
```

On the first grid the largest impedance is about 326 mΩ at 25.7 kHz. A dip near 8 MHz reaches about 20 mΩ. Try the Rail impedance study in the [lab](https://onenoted.github.io/blood-farad/lab/). Switching to a shorter wire reduces the peak. The curves depend on the parasitics explicitly placed in the circuit.

The port `v(p,n)` measures V(p) − V(n). A test current of one ampere enters p and returns through n. For `v(out)` the return is ground. All loads stay in place. Independent voltage sources become short circuits for this incremental test. Independent current sources contribute no changing current. Existing AC amplitudes and phases are ignored. If a circuit includes junctions the solver first obtains their DC operating point, including source bias.

Add `--inject PORT` to drive a different port. This measures transfer impedance. The two directions can differ in an active circuit.

```sh
build/farad impedance examples/preamp.cir 20 20k 7 'v(out)' --inject 'v(base)'
```

The result contains frequency, real part, imaginary part, magnitude and phase. A positive imaginary part is inductive. Phase at zero magnitude is undefined, represented by `null` in JSON, an empty cell in CSV and a dash in text. The default grid has logarithmic spacing. `--linear` requests uniform spacing in hertz. The point count includes both endpoints.

Internally Farad solves the transpose of the complex small-signal equations using a voltage selector at the output. Each node weight then gives a transfer from an injected current. A difference of weights represents a two-terminal injection. This adjoint method handles controlled sources and needs only one solve per frequency for all noise sources.

## Find the dominant noise source

```sh
build/farad noise examples/receiver.cir 10 20k 161 'v(out)' --input Isense
build/farad noise examples/preamp.cir 20 20k 121 'v(out)' --input Vin
build/farad noise examples/bridge.cir 1 100 11 'v(sense,ref)' --csv
```

[The current receiver](../examples/receiver.cir) converts sensor current to a voltage with feedback through 100 kΩ. A pole in the idealized amplifier limits the open-loop response. A capacitor in parallel with the feedback resistor controls the high-frequency gain.

The first command estimates 5.758 µV RMS at the output and 57.694 pA RMS referred to the input over the selected band. The feedback resistor contributes about 99.55% of modeled output variance. In the Receiver noise study, change the visible case and select Sources to see how individual contributions change. Compare Input RMS as well as Output RMS. A smaller output voltage noise can accompany higher equivalent input current noise.

`--input` accepts an independent voltage or current source, even one without a declared AC excitation. For each frequency the solver divides the output amplitude density by the magnitude of the transfer from that source. Integrated input noise uses these frequency-dependent gains. A zero gain leaves the input density undefined at that position and invalidates the cumulative input integral from that point onward. Output noise remains available.

## Model and units

All spectra are one-sided at the circuit temperature of 27 °C. Ideal independent and controlled sources, capacitors and inductors contribute no noise of their own. Noise currents are uncorrelated.

| Source | Current power density in A²/Hz | Terminals |
| --- | --- | --- |
| Resistor | `4 k T / R` | Across the resistor |
| Diode | `2 q abs(I)` | Anode and cathode |
| Transistor | `2 q abs(Ic)` | Collector and emitter |
| Transistor | `2 q abs(Ib)` | Base and emitter |

The shot terms approximate a biased device using its DC terminal currents. They omit equilibrium junction noise, flicker, correlations and excess noise. An amplifier built from controlled sources has no intrinsic amplifier noise. The independent current source in the receiver has no sensor shot term. Include actual resistance in the netlist to account for its thermal noise. This budget describes the modeled sources only.

The text table ranks the integrated sources. Source density is in A/√Hz, output RMS is in volts and the percentages are shares of total variance. Square the RMS contributions before summing them. `--json` includes the table, full-precision sources and a sampled spectrum. `--csv` exports frequency, output density and cumulative RMS, adding gain, input density and cumulative input RMS when requested.

Each interval uses a power law between positive endpoint power densities, integrated analytically with a logarithmic limit for an inverse-frequency spectrum. If either endpoint is zero the integral uses a trapezoid in power. Integration runs from the lower limit to the current sample. Use increasing limits and increase point count until the result is stable. A narrow resonance can fall between samples.

For example, the receiver gives 5.757929, 5.758065 and 5.758074 µV RMS at 41, 161 and 641 points. The verification suite checks individual densities against ngspice and independently integrates dense reference spectra. Input-referred totals from coarse simulator grids can differ even when the sampled spectra agree. The RC test additionally checks the closed-form white input integral and the wide-band `kT/C` output variance.
