# WaveBoard

[Open the lab](https://clarkclive.github.io/WaveBoard/) · [Example walkthroughs](examples.md#english) · [中文](../README.md)

Replay digital VCD traces on a virtual FPGA board. Inspect signals, read the six-digit display and watch the LEDs at the same simulated instant. Switch languages with the translation icon in the top bar.

[![Virtual FPGA board with synchronized digital waveforms](waveboard.png)](https://clarkclive.github.io/WaveBoard/)

## Inspect a minute rollover

Open the digital clock demo. Click the green timestamp and enter **925**. The clock reads **12:34:59** with `carry` high. Press the right arrow twice to reach **975 ns**. The clock now reads **12:35:00** and `carry` is low. Shift-click a reference point and drag the cursor to measure an interval.

The example menu also includes an LED chaser, a PWM dimmer and a VGA calibration pattern. Download the Verilog testbenches and the recorded VCD files there.

## Bring your own trace

Add this block to your testbench, replacing `tb` with its top-level name. Simulate, then drop the resulting file into WaveBoard. See [simulator commands](examples.md#simulation) for ModelSim and Icarus Verilog.

```verilog
initial begin
  $dumpfile("trace.vcd");
  $dumpvars(0, tb);
end
```

- **Board** — Map 8 LEDs, 8 switches, 4 keys and 6 digits by hierarchical signal name. Select a starting bit and invert active-low inputs. Use packed BCD, hex, unsigned decimal or parallel 7-bit `gfedcba` segment groups. For multiplexed displays, export the pre-scan value bus.
- **Waveforms** — Inspect up to 32 channels in binary, hex, unsigned or signed decimal. Use Space to play, arrows to step timestamps, Home/End to jump, double-click to zoom and Shift-click to measure. At 1× the full recording plays in about 16 seconds.
- **VGA** — Map a rising-edge pixel clock, active-low horizontal and vertical sync and three 1–8 bit RGB channels. Crop porch intervals and inspect the captured frame at the cursor.
- **Offline** — Download the self-contained HTML from the Guide. Files are parsed locally in a Web Worker. Inputs replay recorded values. Change the testbench and simulate again to change the stimulus.

Digital files are limited to 32 MiB, 10,000 signals, one million changes and 4096 bits per signal, with separate limits on expanded data. Real and string values are skipped. Export fewer signals or a shorter time range for large captures.

## Develop

Use Node.js 24. Run `npm ci` and `npm run dev`. To verify and build locally:

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Serve `dist/` as a static site or open `dist/WaveBoard.html` directly. The Pages workflow runs the build and browser tests before deploying a push to main.

[MIT License](../LICENSE)
