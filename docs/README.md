# Guides

Every command in these pages is written for a program built into `build/farad` and run from the root of the repository.

| Guide | What it answers |
|---|---|
| [Writing a circuit](circuits.md) | Netlist syntax, signs, numbers and the limits of the solver |
| [Probes and DC sweeps](sweeps.md) | Which signals there are, and how a bias point moves with a value |
| [Frequency response](frequency.md) | Phasors, gain, phase, group delay and passbands |
| [Waveforms](transient.md) | Pulses, ramps and sines, and how time is stepped |
| [Instruments](instruments.md) | RMS, rise time, settling, spectra and distortion |
| [Impedance and noise](noise.md) | Supply resonances, and which part makes the noise |
| [Diodes](diodes.md) | The junction model, clamps and rectifiers |
| [Transistors](transistors.md) | The bipolar model, bias and small-signal gain |
| [Tolerances](tolerances.md) | Corners, random trials, matched parts and sensitivity |
| [Choosing parts](design.md) | A search through stocked values against several limits |
| [Measurements and fitting](calibration.md) | Bench readings as CSV, and unknown values from them |
| [Scope pages](scope.md) | One HTML file with all studies, cursors and exports |
| [In your own page](browser.md) | The WebAssembly library and its JavaScript |
