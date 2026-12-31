import { defaults, type Draft } from '../studio/project.ts'
import { header, include, defaults as config } from './contract.ts'

const meter = `\`timescale 1ns/1ns
// Registered magnitude for an audio level meter. Range 0..127.
// When disabled, hold the previous output.
module pcm_meter (
    input wire clk, rst, enable,
    input wire signed [7:0] pcm,
    output reg [7:0] magnitude
);
    always @(posedge clk) begin
        if (rst)
            magnitude <= 8'd0;
        else if (enable)
            magnitude <= pcm[7] ? -pcm : pcm;
    end
endmodule
`

const bench = `\`timescale 1ns/1ns
module tb;
    \`include "wb_regression.vh"

    reg clk = 0, rst = 1, enable = 0;
    reg signed [7:0] pcm = 0;
    reg [7:0] expected = 0;
    reg [31:0] rng;
    integer cycle, reference, accepted, corners;
    wire [7:0] led;
    wire [7:0] sw = pcm;
    wire [3:0] key = {3'd0, enable};
    wire [23:0] digits = {sw, expected, led};

    pcm_meter dut (.clk(clk), .rst(rst), .enable(enable),
                   .pcm(pcm), .magnitude(led));
    always #5 clk = ~clk;

    initial begin
        $dumpfile("meter.vcd");
        $dumpvars(0, tb);
        rng = WB_SEED;
        accepted = 0;
        corners = 0;
        for (cycle = 1; cycle <= WB_CYCLES; cycle = cycle + 1) begin
            // Deterministic 32-bit LCG. Drive half a cycle before capture.
            @(negedge clk);
            rst = 0;
            rng = rng * 32'd1664525 + 32'd1013904223;
            pcm = rng[31:24];
            enable = |rng[23:22];

            // Independent reference uses a wider signed integer.
            if (enable) begin
                accepted = accepted + 1;
                reference = $signed(pcm);
                if (reference < 0) reference = -reference;
                if (reference > 127) begin
                    reference = 127;
                    corners = corners + 1;
                end
                expected = reference[7:0];
            end
            @(posedge clk);
            #1;
            if (led !== expected) begin
                $display("WB_FAIL seed=%0d cycle=%0d tick=%0d sample=%0d expected=0x%02h actual=0x%02h",
                         WB_SEED, cycle, $time, $signed(pcm), expected, led);
                $fatal(1, "Saturating magnitude mismatch");
            end
        end
        $display("WB_PASS seed=%0d cycles=%0d accepted=%0d corners=%0d",
                 WB_SEED, WB_CYCLES, accepted, corners);
        $finish;
    end
endmodule
`

export function meterDesign(fixed = false): Draft {
  const rtl = fixed
    ? meter.replace(
        'pcm[7] ? -pcm : pcm;',
        `(pcm == 8'h80) ? 8'd127 :
                         (pcm[7] ? -pcm : pcm);`,
      )
    : meter
  return {
    ...defaults,
    name: fixed ? 'PCM meter · saturating' : 'PCM meter · original',
    top: 'pcm_meter',
    active: 'pcm_meter.v',
    duration: config.cycles * 10 + 6,
    files: [
      { name: 'pcm_meter.v', text: rtl, role: 'rtl' },
      { name: 'tb.v', text: bench, role: 'tb' },
      { name: header, text: include(config.first, config.cycles), role: 'data' },
    ],
  }
}
