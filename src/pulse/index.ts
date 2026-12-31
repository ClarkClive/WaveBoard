import { defaults, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'
import { encodePattern, patternFile, presets } from './pattern.ts'

const rtl = `\`timescale 1ns/1ns
module pulse16 (
  input  wire clk, rst,
  output reg strobe,
  output reg [3:0] step,
  output reg [5:0] gates,
  output reg [7:0] note,
  output wire [7:0] led,
  output wire [23:0] digits
);
  // One word per sixteenth. [15:8] MIDI root, [7:6] reserved.
  // [5:0] = {keys, bass, rim, hat, snare, kick}
  reg [15:0] rom [0:15];
  initial $readmemh("pattern.hex", rom);

  reg [1:0] divider;
  reg [3:0] address;
  wire [15:0] word = rom[address];

  // Two timing lights, then the six trigger lamps.
  assign led = {step == 0, step[1:0] == 0, gates};
  assign digits = {4'b0, step, note, led};

  always @(posedge clk) begin
    if (rst) begin
      divider <= 0;
      address <= 0;
      step    <= 0;
      gates   <= 0;
      note    <= 0;
      strobe  <= 0;
    end else begin
      // A single-cycle enable every four clocks. The address wraps at 16.
      divider <= divider + 1'b1;
      strobe  <= divider == 0;
      if (divider == 0) begin
        step    <= address;
        gates   <= word[5:0];
        note    <= word[15:8];
        address <= address + 1'b1;
      end
    end
  end
endmodule
`

const bench = `\`timescale 1ns/1ns
module tb;
  reg clk = 0, rst = 1;
  wire strobe;
  wire [3:0] step;
  wire [5:0] gates;
  wire [7:0] note, led;
  wire [23:0] digits;

  pulse16 dut (
    .clk(clk), .rst(rst), .strobe(strobe), .step(step),
    .gates(gates), .note(note), .led(led), .digits(digits)
  );
  always #5 clk = ~clk;
  initial #20 rst = 0;

  // Sample after the nonblocking updates at the preceding positive edge.
  integer count = 0;
  always @(negedge clk) begin
    if (!rst && strobe) begin
      if (step !== count[3:0]) $fatal(1, "Unexpected step at %0t", $time);
      if (^{gates, note, led} === 1'bx) $fatal(1, "Unknown data at %0t", $time);
      $display("STEP %02d   NOTE %0d   GATES %06b   LED %02h", step, note, gates, led);
      count = count + 1;
    end
  end

  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    // 16 triggers and the first trigger of the next bar define the loop.
    #690;
    if (count != 17) $fatal(1, "Expected 17 triggers, got %0d", count);
    $display("PASS  One complete bar and wraparound");
    $finish;
  end
endmodule
`

export const pulseLab: Sample = {
  id: 'pulse',
  level: 2,
  title: ['Pulse · 16 步音乐工作站', 'Pulse · 16-step studio'],
  description: [
    '点亮六轨节奏，写入 ROM。让 Verilog 读取乐谱，从仿真波形回放鼓点、贝斯和琴音。',
    'Draw a six-track groove in ROM. Listen to the drum, bass and key triggers in the simulated Verilog waveform.',
  ],
  design: {
    ...defaults,
    name: 'Pulse · 16',
    top: 'pulse16',
    active: 'pulse16.v',
    duration: 690,
    files: [
      { name: 'pulse16.v', role: 'rtl', text: rtl },
      { name: patternFile, role: 'data', text: encodePattern(presets[0].words) },
      { name: 'tb.v', role: 'tb', text: bench },
    ],
    checks: [
      newCheck('tb.step', 25, '0'),
      newCheck('tb.step', 65, '1'),
      newCheck('tb.step', 625, '15'),
      newCheck('tb.step', 665, '0'),
      { kind: 'count', signal: 'tb.strobe', at: 20, until: 690, expected: '34' },
      { kind: 'known', signal: 'tb.digits', at: 25, until: 690, expected: '' },
    ],
  },
}
