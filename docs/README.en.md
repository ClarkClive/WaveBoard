# WaveBoard

[Launch the studio](https://clarkclive.github.io/WaveBoard/) · [Portable download](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip) · [中文](../README.md)

WaveBoard is a browser-based FPGA lab. Edit a multi-file Verilog design, simulate it with Icarus, change a switch at a specific time, and follow the change through the waveform and a Yosys schematic. The tools run locally in WebAssembly. Click the language icon at the top right for the English interface.

[![Ring counter with its switches, stimulus timeline and waveform](studio.png)](https://clarkclive.github.io/WaveBoard/?lab=orbit)

## Try a timing experiment

1. [Open Orbit](https://clarkclive.github.io/WaveBoard/?lab=orbit). Wait for the six passing checks. In **Verify**, pin the current trace as the baseline.
2. Return to **Design**. Click the green time readout, enter `0` and press Enter. Flip **SW0**. WaveBoard records a bus change at tick zero and reruns the testbench.
3. Select `tb.led` in **Verify → Trace diff**. The cursor jumps to **5 ns**, the first rising clock edge. The switch changed immediately, but the register sampled it on this edge.
4. Use **Undo input** to restore the original timeline.

## Ten editable projects

| Launch a copy | What to try |
| --- | --- |
| [Ring counter](https://clarkclive.github.io/WaveBoard/?lab=orbit) | Reverse direction with SW7 and pause with KEY0. |
| [PWM](https://clarkclive.github.io/WaveBoard/?lab=pwm) | Measure two duty cycles at the same frequency. |
| [ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) | Run a batch of test vectors and replay a mismatch. |
| [Traffic controller](https://clarkclive.github.io/WaveBoard/?lab=fsm) | Compare a timed transition with a pedestrian request. |
| [Tiny CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu) | Edit assembly, inspect ROM bytes and follow a taken branch in the RTL trace. |
| [UART](https://clarkclive.github.io/WaveBoard/?lab=uart) | Decode `A5` and `3C`, jump from a byte to its start bit and export CSV. |
| [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) | Examine simultaneous reads and writes in a four-entry queue. |
| [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) | Change bit order, phase and polarity. Inspect both directions. |
| [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c) | Compare ACK and NACK at seven-bit address `0x50`. |
| [Beacon Bay](https://clarkclive.github.io/WaveBoard/?lab=video) | Reconstruct three 96 × 54 frames from the pixel clock, sync signals and RGB444. |

[![An RTL-generated night scene](harbor.png)](https://clarkclive.github.io/WaveBoard/?lab=video)

## Bring your own design

- **Design** accepts HDL files and project ZIPs. Assign each file a role and set separate synthesis and simulation tops. Generate a testbench for simple fixed-width ANSI ports or write one with `$dumpfile` and `$dumpvars`. Press **Ctrl / ⌘ + Enter** to simulate.
- **Waves** supports hierarchical search, per-signal radix, value and edge search, unknown states, measurements and virtual pin remapping. Dropping an external VCD enables read-only playback.
- **Verify** checks values, transitions, stability and X/Z states. Compare each signal’s first mismatch against a baseline. A testbench using `wb_stim.vh` and a 1 ns timescale also supports up to 64 independent test vectors. Each row is `SW hex, KEY hex, optional expected value`. Expectations use decimal, `0x` or `0b` with `?` for wildcard bits.
- **Protocols** decodes UART, SPI and seven-bit I²C. Filter rows, inspect a packet in context and export CSV.
- **Synthesis** builds a hierarchical RTL netlist in Yosys. Explore the schematic, trace cells back to source and export JSON.
- **Hardware** imports literal locations from QSF or CSV, finds duplicate assignments and exports Quartus project files with optional clock constraints. Check the actual part, pins, clock, I/O standards and board schematic. Run device mapping, place and route, timing analysis and programming in vendor software.

[![RTL schematic from Yosys](synthesis.png)](synthesis.png)

## Offline and local use

The [portable ZIP](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip) includes the simulation and synthesis engines. Extract it and run `node start.mjs` using Node.js 24. Open `http://127.0.0.1:4178/`. No npm install is needed. For VCD playback alone, save and open the [standalone HTML viewer](https://clarkclive.github.io/WaveBoard/WaveBoard.html). It includes [four recorded examples](examples.md#english).

Projects live in the current browser profile and origin. Export project ZIPs before clearing storage or switching hosts. Trace history and pinned baselines last only for the current session. The ZIP format supports up to 64 source/data files and 2 MiB of source text. The VCD limit is 32 MiB. Large jobs may exhaust memory before output limits are checked. Review third-party projects before running them.

## Build and automate

Use Node.js 24. The browser and CLI share a simulator, VCD reader, checks and vector runner.

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

```sh
npm run wb -- list
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The project command writes a VCD, JSON report, logs and optional netlist under `.local/reports/project/`. A failed assertion or vector sets a nonzero exit code. The [workflow](../.github/workflows/pages.yml) runs all labs, the test suite and browser checks before deploying.

Original WaveBoard code is available under [MIT](../LICENSE). See [source downloads, build notes and licenses](third-party.md) for the bundled components.
