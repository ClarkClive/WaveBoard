<h1 align="center"><img src="../public/waveboard.svg" width="34" alt=""> WaveBoard</h1>

<p align="center"><strong>An FPGA workbench in your browser.</strong> Trace a pixel back to the Verilog that drew it.</p>

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14"><strong>Light the coast</strong></a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=studio">Studio</a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=learn">Playground</a> ·
  <a href="../README.md">中文</a>
</p>

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="demos/harbor-en.png">
      <img src="demos/harbor-en.gif" width="100%" alt="Turn on the lighthouse, sample pixel (66, 23) and trace it to beacon.v and the RGB signals at 130665 ns">
    </picture>
  </a>
</p>

[**Open the harbor**](https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14). Flip `SW0` and `KEY0`, pick a pixel in the beam and choose **Open circuit**. The preview uses frames captured from RTL. Studio runs a fresh simulation and jumps to your pixel. [Go straight to the sample in the demo](https://clarkclive.github.io/WaveBoard/?lab=video&scene=3,2,66,23) to see `12'hfec` on line 17 of `beacon.v` appear as `F`, `E` and `C` on the three RGB channels.

[WaveBoard](https://clarkclive.github.io/WaveBoard/?view=home) runs **Icarus Verilog** and **Yosys** locally via WebAssembly. No sign-up or toolchain installation is required. Click any demo to open the experiment or [download the offline ZIP](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip). For English, use the language switch in the header or **More actions → English** in Studio.

## All 24 transfers arrived. Why are four values wrong?

[Open the AXI4-Stream pipeline](https://clarkclive.github.io/WaveBoard/?lab=stream). Wait for **6/6**, then inject a fault. The transfer count stays the same, but beat 02 delivers `A103` instead of `A102`. In **Waves**, compare against the previous run and jump to the first difference.

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=stream">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="demos/stream-en.png">
      <img src="demos/stream-en.gif" width="100%" alt="Break a register enable, compare two simulations and find an overwrite at 65 ns while the receiver is stalled">
    </picture>
  </a>
</p>

The output changes prematurely at **65 ns**. The stability check fails at **75 ns**. The receiver accepts the corrupted beat at **95 ns**. The [transaction ledger](stream.md#english), [clocked checks](properties.md) and [waveform comparison](waveforms.md#english) let you examine the same failure from each of these angles.

<details>
<summary>Reduce eleven stall cycles to one</summary>

Keep the fault in place and run the [stimulus reducer](reducer.md) under Verify. A single stall at 65 ns still reproduces the failure at 75 ns. Removing that stall makes it disappear. Export the resulting project or debug a separate copy.

The reducer checks every remaining single deletion. This establishes a `1-minimal` result. A smaller combination may still exist.

</details>

## The light is red. Why is the crossing gate still open?

[Take the first shift at Firefly Crossing](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing). Run the check before editing anything. Replay the shortest input that breaks the controller, fix the state table and watch the train pass. Open your solution in Studio to see the Verilog.

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?view=learn&amp;game=crossing">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="demos/crossing-en.png">
      <img src="demos/crossing-en.gif" width="100%" alt="Replay the shortest failing input, change the gate action, step the controller and verify all four transitions with Icarus">
    </picture>
  </a>
</p>

The [Circuit Playground](https://clarkclive.github.io/WaveBoard/?view=learn) turns your choices into Verilog and a testbench for each of its **16 levels**. Icarus checks the result. New to binary? Try making 5 with [Eight Lights](https://clarkclive.github.io/WaveBoard/?view=learn&game=bits).

| Play | Your task | How it works |
| --- | --- | --- |
| [Beacon Circuit](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon) · 6 levels | The daylight sensor reads 0 at night. Can you turn the lamp on? | [Gates and truth tables](beacon.md#english) |
| [Clock Courier](https://clarkclive.github.io/WaveBoard/?view=learn&game=courier) · 6 levels | Dispatch a parcel so it arrives on the right clock edge. | [Registers, enables and resets](courier.md#english) |
| [Firefly Crossing](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) · 4 levels | Keep the gate down until the crossing has been clear for two ticks. | [State machines and counterexamples](crossing.md#english) |

## Four checks pass. Is the adder correct?

[Check the saturating adder](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature). It passes the four examples, but the Yosys SAT solver finds `248 + 8`. At exactly 256 the output should saturate to 255. The circuit returns 0.

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=equiv&amp;focus=feature">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="demos/proof-en.png">
      <img src="demos/proof-en.gif" width="100%" alt="Replay a SAT counterexample in Icarus, fix the comparison and verify equal outputs for all 4,096 binary inputs">
    </picture>
  </a>
</p>

Replay the counterexample. Icarus reproduces the mismatch at **10 ns**. In `sat_add.v` change `sum > 9'd256` to `sum >= 9'd256`, rerun the simulation and repeat the proof. Both combinational designs now agree on all **4,096 binary inputs**. [See the proof model and its limits](formal.md#english).

## Pull 30 ns out of a long waveform

[Open the trace trigger](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger) and select the timeout. The wait starts at 235 ns. The three-cycle window closes at 265 ns. The handshake arrives at 275 ns. Extend the window to four cycles and all five stalls match. The receiver may pause in this example, so exceeding the chosen window alone is legal.

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=stream&amp;tool=trigger">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="demos/clip-en.png">
      <img src="demos/clip-en.gif" width="100%" alt="Select a timeout, mark 235 and 265 ns, annotate the waveform and export a dark SVG timing diagram">
    </picture>
  </a>
</p>

[Save the trigger](triggers.md#english) to repeat the search after your next change. [Export an annotated SVG or PNG](clip.md#english) for a bug report, or send just the relevant signals as a VCD clip for a teammate to open in the [waveform viewer](https://clarkclive.github.io/WaveBoard/?view=scope).

## Choose a project

The [library](https://clarkclive.github.io/WaveBoard/?view=library) has **13 editable templates** and [six debugging challenges](https://clarkclive.github.io/WaveBoard/?view=challenges). Each template opens as a separate copy. [Studio](https://clarkclive.github.io/WaveBoard/?view=studio) resumes your last project. The [lab manual](labs.md) includes expected results before and after each edit.

| Topic | Open an experiment |
| --- | --- |
| Switches and control | [Ring counter](https://clarkclive.github.io/WaveBoard/?lab=orbit) · [PWM](https://clarkclive.github.io/WaveBoard/?lab=pwm) · [Traffic controller](https://clarkclive.github.io/WaveBoard/?lab=fsm) |
| Arithmetic and data flow | [Tiny CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu&focus=feature) · [ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) · [Saturating adder](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature) · [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) · [AXI4-Stream](https://clarkclive.github.io/WaveBoard/?lab=stream) |
| Serial protocols | [UART](https://clarkclive.github.io/WaveBoard/?lab=uart) · [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) · [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c) |
| Video and audio | [VGA](https://clarkclive.github.io/WaveBoard/?lab=video) · [Pulse sequencer](https://clarkclive.github.io/WaveBoard/?lab=pulse) |

## Bring your own design

1. **Simulate.** Click the project name to import HDL files or a project ZIP. Set the design and simulation tops. Use `Ctrl / ⌘ + Enter` to run. Hold `Alt` and click a signal in the editor to probe it. [Project guide](workflow.md)
2. **Save a good run.** Use [snapshots](revisions.md) for source files and [named baselines](golden.md) for traces. Compare both after a change.
3. **Replay a failure.** [Seeded regression](https://clarkclive.github.io/WaveBoard/?view=studio&tool=regression) saves each seed and the exact sources. Seed 5 in the original PCM meter exposes a signed corner case at 296 ns for −128. Run the fixed version with the same 16 seeds. All three failing cases recover. [Testbench contract](regression.md)
4. **Inspect the design.** Explore a [Yosys schematic](synthesis.png) and [logic paths](paths.md#english), check QSF or CSV pin assignments and export a Quartus project with optional SDC constraints.

**Projects live in the current browser profile and origin.** Before switching computers or moving offline, [back up your project](backup.md#english) with its snapshots and named traces. The `.wbbackup` file is unencrypted. Save regression reports separately. For a single reproducible simulation, share a [review bundle](review.md#english).

## Offline use and local development

- **[Portable Studio](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip)** includes both engines. Extract the ZIP, run `node start.mjs` with Node.js 24 and open `http://127.0.0.1:4178/`. No npm install is required.
- **[Single-file viewer](https://clarkclive.github.io/WaveBoard/WaveBoard.html)** opens directly from disk. Use it for offline VCD playback and [four recorded examples](examples.md#english).

To build from source, install Git and Node.js 24.

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

<details>
<summary>Run simulation, synthesis and regression from the command line</summary>

```sh
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
npm run regress -- demo --fixed --out .local/pcm-check
npm run wb -- stream stream --out .local/stream
npm run wb -- properties fifo --out .local/properties
npm run wb -- paths pwm --out .local/paths
npm run wb -- reduce stream --fault --out .local/reduced
```

The [CLI guide](cli.md#english) documents report formats, exit codes, equivalence proofs and replay. [GitHub Actions](../.github/workflows/pages.yml) runs the tests, checks the VGA frames pixel by pixel, simulates and synthesizes all templates, reproduces and verifies the PCM fix, then builds and tests the portable ZIP.

</details>

### Scope and limits

Projects support up to 64 source and data files totaling 2 MiB. The VCD limit is 32 MiB. Icarus runs with `-g2012`. SystemVerilog support depends on the tool. Review third-party code before running it.

The AXI4-Stream analyzer covers a single-clock, in-order subset. Temporal checks use a small custom rule language. Generic gate depth cannot predict device timing. Check your schematic and constraints, then use vendor tools for placement, routing, timing analysis and programming.

[![Tests and deployment](https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml/badge.svg)](https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml)　[Contribute](../CONTRIBUTING.md#english) · [Release notes](../CHANGELOG.md) · [MIT license](../LICENSE) · [Third-party licenses and sources](third-party.md)
