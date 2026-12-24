# Working with bipolar transistors

Supply collector, base and emitter nodes in that order. The collector and emitter must differ. Tying a base to a collector is useful for a current mirror.

```text
Qgain collector base emitter small
.model small NPN(IS=5e-15 BF=150 BR=3)
```

Models may use `NPN` or `PNP`. Both use a two-junction Ebers–Moll model at 27 °C.

| Parameter | Default | Range | Meaning |
| --- | ---: | ---: | --- |
| IS | 1e-16 A | 1e-30 to 1 A | Transport saturation current |
| BF | 100 | 0.001 to 1e6 | Forward current gain |
| BR | 1 | 0.001 to 1e6 | Reverse current gain |
| NF | 1 | 0.1 to 20 | Base-emitter ideality |
| NR | 1 | 0.1 to 20 | Base-collector ideality |

For an NPN device let F be `IS × expm1(Vbe / (NF × kT/q))` and R be `IS × expm1(Vbc / (NR × kT/q))`. The collector draws `F − R − R/BR`, and the base draws `F/BF + R/BR`. The emitter carries the negative sum. PNP devices reverse both junction voltages and all terminal current directions.

## Read the bias

```sh
build/farad op examples/mirror.cir
build/farad probe examples/mirror.cir 'i(rset)' 'ic(qcopy)' 'ib(qcopy)' 'ie(qcopy)' 'p(qcopy)'
build/farad dc examples/switch.cir Vlogic 0 3.3 34 'v(out)' 'ic(qswitch)' 'ib(qswitch)' --csv
```

Each terminal current is positive **into** its device. In the high-side mirror, the 912.37 µA through the reference resistor includes two base currents. The copy transistor delivers 897.41 µA into its load. Its collector current therefore reads −897.41 µA. The sum of both junction contributions to power is `Vce × Ic + Vbe × Ib`.

The operating point shows Vbe, Vbc and three terminal currents in `transistors`. A Q element in `parts` uses Vce and Ic. The region label describes the junction signs. Forward bias on both junctions means saturation, on the emitter side alone means forward active and on the collector side alone means reverse active. A zero drop counts as unbiased. Use actual current to judge whether weak conduction matters.

## Measure incremental gain

```sh
build/farad transfer examples/follower.cir Vsense 'v(out)'
build/farad transfer examples/follower.cir Vsense 'ib(qbuffer)' --json
build/farad phasor examples/preamp.cir 1k 'v(out)' 'ic(qgain)' 'ib(qgain)'
build/farad tran examples/preamp.cir 10u 3m 'v(signal)' 'v(out)' --csv
```

The [follower](../examples/follower.cir) shows why one puts a transistor between a source and a load. Its gain is 0.974, the source sees 124.2 kΩ, and the load sees 25.8 Ω.

`transfer FILE SOURCE SIGNAL` reports a local DC slope at the solved operating point. The input must be an independent current or voltage source. A signed unit perturbation drives the linearized system while all other independent sources keep their bias. The result uses V/V, V/A, A/V or A/A as appropriate. For a voltage source, input resistance is minus the reciprocal of the source current slope. For a current source, it is minus the terminal voltage slope. A voltage input drawing no incremental current reports an open input (`null` in JSON).

A voltage output includes the resistance seen looking into that pair with the input also held fixed. All loads already in the file remain attached. A current output leaves `output_ohms` null. The preamplifier has coupling capacitors, so its DC through-gain is zero. Use the AC command to measure the passband.

The transistor model omits Early effect, high-current gain rolloff, breakdown, stored charge and parasitic capacitances. Switching and frequency limits come from the external network. Add explicit components when estimating their effects.
