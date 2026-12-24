# Changelog

## 0.13.0

Farad builds with [Blood](https://blood-lang.org) itself, and it runs in a [web page](https://onenoted.github.io/blood-farad/) as well as in a terminal.

New:

- The page draws five circuits with a slider on every part, simulates while you drag, and takes your own netlist. Probes can be put on any wire or part.
- `farad.wasm` and `farad.js` for your own pages, with a [guide](docs/browser.md).
- Every command has `--help` with all its arguments, and `--version` prints the version.
- Options may stand anywhere on the line.
- `farad scope` works from any folder, because the page is inside the program.
- A mistake in a netlist is reported with its file, line and part.
- Programs for Linux and macOS.

Changed:

- Without a command the program ends with status 2 and a usage error.
- Error messages have a new wording.
- In CSV, spectrum columns are named `db(v(out))` and `phase(v(out))`. They were `db` and `phase`.
- In session JSON, runs carry their title, and `vary` studies have the view `magnitude`.
- A phase of -180° is written as 180°.

Gone:

- `scope --assets`. The page is no longer read from a folder.

## Earlier versions

- 0.12.0: choice of stocked parts against several limits at every tolerance corner
- 0.11.0: port impedance, transfer impedance and noise budgets
- 0.10.0: comparison with bench readings, and fits of one or two values
- 0.9.0: scope pages with cursors, statistics and export
- 0.8.0: RMS, logic timing, settling, spectra and harmonic distortion
- 0.7.0: tolerance corners, random trials, matched parts and sensitivity
- 0.6.0: NPN and PNP transistors, and small-signal transfer
- 0.5.0: diodes, clamps and rectifiers
- 0.4.0: pulses, ramps and sines over time, with adaptive steps
- 0.3.0: capacitors, inductors, AC sweeps and passbands
- 0.2.0: controlled sources, probes and DC sweeps
- 0.1.0: DC operating points and loaded ports
