import { defaults, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'

const header = (name: string) =>
  '\u0060timescale 1ns/1ns\n' +
  `module ${name}(
  input wire [7:0] sw,
  input wire [3:0] key,
  output wire [7:0] led,
  output wire clipped
);
  wire [8:0] sum = {1'b0, sw} + {5'b0, key};
`

export const formalLab: Sample = {
  id: 'equiv',
  title: ['饱和加法器 · 形式验证', 'Saturating adder · Equivalence'],
  description: [
    '四项仿真检查都通过了。用 SAT 找出遗漏的边界输入，修正比较条件后再次证明。',
    'Four trace checks pass. Find the missing edge case with SAT, fix the comparison and prove it again.',
  ],
  level: 2,
  design: {
    ...defaults,
    name: 'Limit · Saturating adder',
    top: 'sat_add',
    active: 'sat_add.v',
    duration: 80,
    files: [
      {
        name: 'sat_add.v',
        role: 'rtl',
        text:
          header('sat_add') +
          `  // Bug: consider the first sum that does not fit in 8 bits.
  assign clipped = sum > 9'd256;
  assign led = clipped ? 8'hff : sum[7:0];
endmodule
`,
      },
      {
        name: 'sat_ref.v',
        role: 'rtl',
        text:
          header('sat_ref') +
          `  // The ninth bit detects unsigned overflow.
  assign clipped = sum[8];
  assign led = sum[8] ? 8'hff : sum[7:0];
endmodule
`,
      },
      {
        name: 'tb.v',
        role: 'tb',
        text: `\`timescale 1ns/1ns
module tb;
  reg [7:0] sw;
  reg [3:0] key;
  wire [7:0] led, expected;
  wire clipped, expected_clip;

  sat_add dut(sw, key, led, clipped);
  sat_ref model(sw, key, expected, expected_clip);
  wire mismatch = {clipped, led} != {expected_clip, expected};

  \`include "wb_stim.vh"
  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    repeat (4) begin
      #10;
      $display("sw=%d key=%d expected=%d led=%d mismatch=%b", sw, key, expected, led, mismatch);
      #10;
    end
    $finish;
  end
endmodule
`,
      },
    ],
    stimulus: [
      { time: 0, port: 'sw', value: 40 },
      { time: 0, port: 'key', value: 2 },
      { time: 20, port: 'sw', value: 250 },
      { time: 20, port: 'key', value: 5 },
      { time: 40, port: 'key', value: 7 },
      { time: 60, port: 'sw', value: 255 },
      { time: 60, port: 'key', value: 15 },
    ],
    checks: [10, 30, 50, 70].map((at) => newCheck('tb.mismatch', at, '0')),
  },
}
