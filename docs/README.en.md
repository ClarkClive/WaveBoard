# WaveBoard

[Studio](https://clarkclive.github.io/WaveBoard/?view=studio) · [Playground](https://clarkclive.github.io/WaveBoard/?view=learn) · [AXI4-Stream example](https://clarkclive.github.io/WaveBoard/?lab=stream) · [Project library](https://clarkclive.github.io/WaveBoard/?view=library) · [Portable download](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip) · [中文](../README.md)

[![Choose FPGA Studio or the circuit playground](workspaces-en.png)](https://clarkclive.github.io/WaveBoard/?view=home)

WaveBoard runs Icarus Verilog and Yosys locally in WebAssembly. Choose a workspace, or opt in to opening your favorite on future visits. Click the WaveBoard mark to switch. Use **EN** on the start page or **More actions → English** in Studio to change languages.

## Learn with a circuit you can take apart

Try [Eight lights](https://clarkclive.github.io/WaveBoard/?view=learn&game=bits) to see how 4 and 1 encode 5. Wire up a light sensor in [Beacon Circuit](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon) or step through rising edges in [Clock Courier](https://clarkclive.github.io/WaveBoard/?view=learn&game=courier). Each has six levels. [Firefly Crossing](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) adds four state machine puzzles. Edit a controller, replay a shortest failing input and check every reachable controller/reference state pair. [See how the checks work](crossing.md#english). Icarus checks your circuit and inputs. Open a solved level as a separate Studio project and change the Verilog to see what happens.

[![Beginner games and interactive labs](playground.png)](https://clarkclive.github.io/WaveBoard/?view=learn)

## Find a long stall or an unstable payload

[Open the trace trigger](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger). Four out of five stalls resolve within three clock cycles. Select the timeout at 235 ns. Its window ends at 265 ns, and the handshake arrives at 275 ns. Widen the window to four cycles and all five match. A long wait alone is legal in this example. To find a data stability problem, [load the blocked data change preset](triggers.md#english) and inject the fault in Design. It finds four changes, the first between 65 and 75 ns.

[![Scan a trace and inspect matching windows](trigger.png)](triggers.md#english)

Export a selected interval as an [annotated SVG, PNG or digital VCD](clip.md#english). To move the entire project to a different browser, click the project name and [create a backup](backup.md#english). An unencrypted `.wbbackup` includes the current files, named snapshots and saved waveform references. Save regression reports separately. Inspect a backup before restoring it as an independent copy.

## Repeat a failure from the exact sources and seed

[Run the original PCM meter](https://clarkclive.github.io/WaveBoard/?view=studio&tool=regression) with the default 16 seeds and 96 cycles. Seeds 5, 7 and 15 expose the same signed corner case. At 296 ns on seed 5, −128 produces `0x80` where the saturated magnitude should be `0x7f`. Export the case or replay it in a separate project. Choose the fixed version and repeat the sweep to see all three cases recover. The [testbench contract](regression.md) also works with your projects. A passing batch covers only the inputs tested.

To keep a known-good waveform across sessions, choose **Traces** in Design and save a named baseline. Run the edited project, compare against the saved capture and jump to the first difference. Matching requires the same time resolution and end time. Check which displayed signals matched before drawing conclusions.

Use **Ctrl / ⌘ + Shift + F** to search across files and jump to a line. Change font size, line spacing, wrapping and paper or dark colors in **More actions → Editor appearance**. Focus the editor with its expand icon and press **Esc** to return.

[![Source editor, live transfer monitor and waveform](studio-en.png)](https://clarkclive.github.io/WaveBoard/?lab=stream)

## 24 beats in. 24 beats out. Four are wrong.

1. [Open a fresh two-stage pipeline](https://clarkclive.github.io/WaveBoard/?lab=stream). Wait for **6/6**, then inject the fault from the monitor in Design. WaveBoard changes a register enable in `axis_pipe.v` and reruns Icarus. Both versions still deliver four packets.
2. In **Waves**, compare the trace with the preceding run. The first divergence starts at **65 ns**. Under backpressure, `m_data` becomes `0xA103` before the receiver has accepted `0xA102`.
3. Inspect the first failed data stability check. The rising edge at **75 ns** is checked against the value sampled at **74 ns**, one VCD tick earlier. The receiver accepts the wrong beat at **95 ns**.
4. Run the reducer. Five simulations reduce eleven stall cycles to just one, at **65 ns**. Removing that last stall loses the original failure. Download the replayable project or restore the original gate in Design and simulate again.

[![The four differing intervals on m_data and a full trace activity histogram](compare.png)](waveforms.md#english)

The [stream analyzer](stream.md#english) covers a single-clock, in-order ready/valid profile with data and LAST. [Temporal checks](properties.md) use a small clocked rule language. [Reduction](reducer.md) checks each remaining single deletion and reports incomplete searches separately. It makes no global minimum claim. [Generic logic paths](paths.md) expose logic depth and fanout with source links. Use the FPGA vendor's timing model to evaluate delay and clock frequency.

## Start with something you can see or hear

- Flip KEY0 on the [VGA demo](https://clarkclive.github.io/WaveBoard/?view=explore) and pick a lit pixel. Enter the circuit to simulate the selected inputs and see that pixel on the waveform. The preview uses twelve frames captured from RTL. The build checks every pixel against a fresh simulation.
- On [Pulse](https://clarkclive.github.io/WaveBoard/?lab=pulse), add a kick at step 02 and apply your edit. Play the new rhythm, inspect the trigger at 65 ns or share your pattern. The link carries the 16 words and tempo. The receiver runs the built-in RTL locally.
- Take a [debug challenge](https://clarkclive.github.io/WaveBoard/?challenge=carry). The first failure is at 60 ns. Repair the design and rerun the fixed testbench. All six challenges track progress locally.

## Can four passing checks miss a bug?

Open the [saturating adder](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature). All four waveform checks pass. Compare the two modules with Yosys SAT. When the sum is 256, the reference returns 255 while the candidate returns 0. Replay the counterexample in Icarus and see the 10 ns check fail. In `sat_add.v`, change `sum > 9'd256` to `sum >= 9'd256` and verify again.

Equivalence covers all 4,096 binary inputs to this specific combinational design. The tool rejects unsupported cells and sequential state. See [model and limits](formal.md#english).

## Try a timing experiment

1. [Open Orbit](https://clarkclive.github.io/WaveBoard/?lab=orbit). Wait for the six passing checks. In **Verify**, pin the current trace as the baseline.
2. Return to **Design**. Click the time readout, enter `0` and press Enter. Flip **SW0**. WaveBoard records a bus change at tick zero and reruns the testbench.
3. Select `tb.led` in **Verify → Trace diff**. The cursor jumps to **5 ns**, the first rising clock edge. The switch changed immediately, but the register sampled it on this edge.
4. Use **Undo input** to restore the original timeline.

## Thirteen editable projects

| Launch a copy | What to try |
| --- | --- |
| [Elastic pipeline](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=stream) | Follow transfer 02 through a stall. Compare the two interfaces, then inject a register overwrite. |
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
| [Pulse](https://clarkclive.github.io/WaveBoard/?lab=pulse) | Write the score ROM, render a six-track bar from the VCD and save a WAV. [Guide](pulse.md#pulse-in-english) |
| [Limit](https://clarkclive.github.io/WaveBoard/?lab=equiv) | Find a counterexample, reproduce it and check a repair. |

[![An RTL-generated night scene](harbor.png)](https://clarkclive.github.io/WaveBoard/?lab=video)

## Bring your own design

[![Ring counter with its virtual board and waveform](board.png)](https://clarkclive.github.io/WaveBoard/?lab=orbit)

- **Design** accepts HDL files and project ZIPs. Assign each file a role and set separate synthesis and simulation tops. Generate a testbench for simple fixed-width ANSI ports or write one with `$dumpfile` and `$dumpvars`. Press **Ctrl / ⌘ + Enter** to simulate.
- **Probes** open from the editor with **Alt + click** or **Alt + Enter**. Choose the exact hierarchical path, watch its value and jump to changes. Use arrow keys on a focused splitter to resize a panel, or Home to restore its default.
- **Waves** supports hierarchical search, per-signal radix, value and edge search, unknown states, measurements and virtual pin remapping. Dropping an external VCD enables read-only playback.
- **Verify** checks values, transitions, stability and X/Z states. Compare each signal’s first mismatch against a baseline. A testbench using `wb_stim.vh` and a 1 ns timescale also supports up to 64 independent test vectors. Each row is `SW hex, KEY hex, optional expected value`. Expectations use decimal, `0x` or `0b` with `?` for wildcard bits.
- **Protocols** decodes UART, SPI and seven-bit I²C. Filter rows, inspect a packet in context and export CSV.
- **Synthesis** builds a hierarchical RTL netlist in Yosys. Explore the schematic, trace cells back to source and export JSON.
- **Hardware** imports literal locations from QSF or CSV, finds duplicate assignments and exports Quartus project files with optional clock constraints. Check the actual part, pins, clock, I/O standards and board schematic. Run device mapping, place and route, timing analysis and programming in vendor software.

[![RTL schematic from Yosys](synthesis.png)](synthesis.png)

## Keep your work and reproduce a run

Use **Ctrl / ⌘ + K** to find a file, command or lab. Save a named snapshot before editing. Compare code and stimulus changes, then recover either version as a new project. A conflicting edit in another tab prompts you to save a separate copy.

After simulation, export a [review bundle](review.md#english) to include the project, VCD, assertions, logs and printable report. The inspector checks archive consistency without running the design. Digests do not establish authorship. Review third-party code before running it. The CLI can rerun Icarus and compare digital traces.

```sh
npm run wb -- replay review.zip --out .local/replay
npm run wb -- prove equiv sat_ref sat_add --out .local/proof
```

The second example uses the deliberately faulty lab and should exit with code 1. A successful proof returns 0. A tool or input error returns 2.

## Offline and local use

The [portable ZIP](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip) includes the simulation and synthesis engines. Extract it and run `node start.mjs` using Node.js 24. Open `http://127.0.0.1:4178/`. No npm install is needed. Links for sharing scenes and patterns are generated locally and point to the public demo. For VCD playback alone, save and open the [standalone HTML viewer](https://clarkclive.github.io/WaveBoard/WaveBoard.html). It includes [four recorded examples](examples.md#english).

Projects live in the current browser profile and origin. Export project ZIPs before clearing storage or switching hosts. Recent traces are session-only. Named waveform baselines (4 per project, 32 MiB total) and regression history (up to 12 batches, 16 MiB total) persist locally outside the project ZIP. Export any required VCD files and test cases separately. The ZIP format supports up to 64 source/data files and 2 MiB of source text. The VCD limit is 32 MiB. Large jobs may exhaust memory before output limits are checked. Review third-party projects before running them.

## Build and automate

Use Node.js 24. The browser and CLI share a simulator, VCD reader, checks and vector runner.

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

```sh
npm run regress -- demo --fixed --out .local/pcm-check
npm run wb -- stream stream --out .local/stream
npm run wb -- properties fifo --out .local/properties
npm run wb -- reduce stream --fault --out .local/reduced
npm run wb -- paths pwm --out .local/paths
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

See the [CLI guide](cli.md#english) for exit codes, formats and replay options. The project command writes a VCD, JSON report, logs and optional netlist under `.local/reports/project/`. A failed assertion or vector sets a nonzero exit code. The [workflow](../.github/workflows/pages.yml) runs all labs, the test suite and browser checks before deploying.

[Contribute an experiment](../CONTRIBUTING.md#english) · [Release notes](../CHANGELOG.md)

Original WaveBoard code is available under [MIT](../LICENSE). See [source downloads, build notes and licenses](third-party.md) for the bundled components.
