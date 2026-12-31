import { defaults, type Draft, type Sample, type DesignFile } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'
export { analyzeStream, streamCsv } from './analyze.ts'
export type { Beat, SamplePoint, StreamIssue, StreamReport, Transaction } from './analyze.ts'

const rtl = `\`timescale 1ns/1ns
// Two elastic registers. Each beat includes both TDATA and TLAST.
module axis_pipe (
  input  wire        clk, rst,
  input  wire        s_valid,
  output wire        s_ready,
  input  wire [15:0] s_data,
  input  wire        s_last,
  output reg         m_valid,
  input  wire        m_ready,
  output reg  [15:0] m_data,
  output reg         m_last
);
  reg        mid_valid;
  reg [15:0] mid_data;
  reg        mid_last;

  wire advance = !m_valid || m_ready;
  assign s_ready = !mid_valid || advance;

  always @(posedge clk) begin
    if (rst) begin
      mid_valid <= 0;
      mid_data  <= 0;
      mid_last  <= 0;
      m_valid   <= 0;
      m_data    <= 0;
      m_last    <= 0;
    end else begin
      // A stalled output must hold all three signals.
      if (advance) begin
        m_valid <= mid_valid;
        m_data  <= mid_data;
        m_last  <= mid_last;
      end
      if (s_ready) begin
        mid_valid <= s_valid;
        mid_data  <= s_data;
        mid_last  <= s_last;
      end
    end
  end
endmodule
`

const bench = `\`timescale 1ns/1ns
module tb;
  reg clk = 0, rst = 1;
  reg s_valid = 0, s_last = 0, m_ready = 0;
  reg [15:0] s_data = 0;
  wire s_ready, m_valid, m_last;
  wire [15:0] m_data;

  axis_pipe dut (
    .clk(clk), .rst(rst),
    .s_valid(s_valid), .s_ready(s_ready), .s_data(s_data), .s_last(s_last),
    .m_valid(m_valid), .m_ready(m_ready), .m_data(m_data), .m_last(m_last)
  );

  always #5 clk = ~clk;

  integer cycle, sent = 0, received = 0, packets = 0, errors = 0;
  reg [16:0] expected [0:23];
  reg pause = 0, stalled = 0;
  reg [16:0] held = 0;

  // Sample the signals before nonblocking DUT updates. Match by ordinal
  // position, so a duplicated payload cannot hide a dropped beat.
  always @(posedge clk) if (!rst) begin
    if (stalled && {m_valid, m_last, m_data} !== {1'b1, held}) begin
      errors = errors + 1;
      $display("HOLD at %0t expected=%h got=%h", $time, held, {m_last,m_data});
    end
    stalled = m_valid && !m_ready;
    held = {m_last, m_data};

    if (m_valid && m_ready) begin
      if (received >= sent || {m_last,m_data} !== expected[received]) begin
        errors = errors + 1;
        $display("MISMATCH at %0t index=%0d expected=%h got=%h",
                 $time, received, expected[received], {m_last,m_data});
      end
      received = received + 1;
      if (m_last) packets = packets + 1;
    end

    pause = s_valid && s_ready && s_last;
    if (s_valid && s_ready) begin
      expected[sent] = {s_last, s_data};
      sent = sent + 1;
    end
  end

  // Drive on falling edges. Four packet lengths: 5, 7, 4, 8.
  // A gap follows each packet. A blocked beat stays on the input bus.
  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    repeat (2) @(negedge clk);
    rst = 0;
    for (cycle = 0; cycle < 44; cycle = cycle + 1) begin
      case (cycle)
        4, 5, 6, 9, 14, 15, 21, 22, 23, 24, 31: m_ready = 0;
        default: m_ready = 1;
      endcase
      s_valid = (sent < 24) && !pause;
      s_last = s_valid && (sent == 4 || sent == 11 || sent == 15 || sent == 23);
      if (!s_valid)       s_data = 0;
      else if (sent < 5)  s_data = 16'hA100 + sent;
      else if (sent < 12) s_data = 16'hB200 + sent - 5;
      else if (sent < 16) s_data = 16'hC300 + sent - 12;
      else                s_data = 16'hD400 + sent - 16;
      @(negedge clk);
    end
    if (errors == 0 && sent == 24 && received == 24 && packets == 4 && !m_valid)
      $display("PASS 24 beats, 4 packets, no payload or hold violations");
    else
      $display("FAIL sent=%0d received=%0d packets=%0d errors=%0d", sent, received, packets, errors);
    $finish;
  end
endmodule
`

const gate = 'if (advance) begin'
const broken = rtl.replace(gate, 'if (advance || mid_valid) begin')
export const streamFaultLine = rtl.slice(0, rtl.indexOf(gate)).split('\n').length

export const streamLab: Sample = {
  id: 'stream',
  title: ['AXI4-Stream · 弹性流水线', 'AXI4-Stream · Elastic pipeline'],
  description: [
    '跟踪四个数据包，检查反压下的数据保持，定位并修复一次错误覆盖。',
    'Trace four packets through two stages, check backpressure and isolate a stalled overwrite.',
  ],
  level: 2,
  design: {
    ...defaults,
    name: 'AXI4-Stream · Elastic pipeline',
    top: 'axis_pipe',
    active: 'axis_pipe.v',
    clockSignal: 'clk',
    duration: 460,
    files: [
      { name: 'axis_pipe.v', role: 'rtl', text: rtl },
      { name: 'tb.v', role: 'tb', text: bench },
    ],
    checks: [
      newCheck('tb.sent', 459, '24'),
      newCheck('tb.received', 459, '24'),
      newCheck('tb.packets', 459, '4'),
      newCheck('tb.errors', 459, '0'),
      newCheck('tb.m_valid', 459, '0'),
      { kind: 'known', signal: 'tb.m_data', at: 20, until: 459, expected: '' },
    ],
  },
}

// Never patch user RTL by searching for an expression. Only the two exact
// shipped revisions are interchangeable. Preserve the user's filenames,
// file order, editor selection, custom checks and other project metadata.
export function streamMode(p: Draft): 'clean' | 'fault' | undefined {
  if (p.top !== 'axis_pipe' || p.bench !== 'tb' || p.files.length !== 2 || p.stimulus.length) return
  if (!p.files.some((f) => f.name === 'tb.v' && f.role === 'tb' && f.text === bench)) return
  const file = p.files.find((f) => f.name === 'axis_pipe.v' && f.role === 'rtl')
  if (file?.text === rtl) return 'clean'
  if (file?.text === broken) return 'fault'
}
export function injectFault(p: Draft, enable: boolean): DesignFile[] | undefined {
  if (!streamMode(p)) return
  return p.files.map((f) => ({ ...f, text: f.role === 'rtl' ? (enable ? broken : rtl) : f.text }))
}
