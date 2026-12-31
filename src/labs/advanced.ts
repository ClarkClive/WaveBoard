import { defaults, type DesignFile, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'

function rtl(name: string, source: string): DesignFile {
  return { name: name + '.v', role: 'rtl', text: '`timescale 1ns/1ns\n' + source }
}

function bench(duration: number, body: string, interactive = true): DesignFile {
  const inputs = interactive
    ? `  reg [7:0] sw;
  reg [3:0] key;
  \`include "wb_stim.vh"
`
    : ''
  return {
    name: 'tb.v',
    role: 'tb',
    text: `\`timescale 1ns/1ns
module tb;
  reg clk = 0, rst = 1;
  wire [7:0] led;
  wire [23:0] digits;
${inputs}
  always #5 clk = ~clk;
  initial #20 rst = 0;

${body}
  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    #${duration};
    $display("PASS  LED=%h  DISPLAY=%h", led, digits);
    $finish;
  end
endmodule
`,
  }
}

const cpu = rtl(
  'tiny_cpu',
  `module tiny_cpu(
  input wire clk, rst,
  output reg halted,
  output reg [7:0] led,
  output wire [23:0] digits
);
  // One byte per instruction: opcode [7:4], literal or address [3:0].
  // Starter ROM: LDA 0, LDB 10, ADD B, OUT, DEC B, JNZ 2, HALT.
  reg [7:0] rom [0:15];
  initial $readmemh("program.hex", rom);
  reg [3:0] pc;
  reg [7:0] a, b;
  wire [7:0] instruction = rom[pc];
  wire [3:0] op = instruction[7:4];
  wire [3:0] arg = instruction[3:0];
  assign digits = {4'd0, pc, b, a};

  always @(posedge clk) begin
    if (rst) begin
      pc <= 0;
      a <= 0;
      b <= 0;
      led <= 0;
      halted <= 0;
    end else if (!halted) begin
      // Branches and HALT override the default next address.
      pc <= pc + 1'b1;
      case (op)
        4'h1: a <= {4'd0, arg};
        4'h2: b <= {4'd0, arg};
        4'h3: a <= a + b;
        4'h4: led <= a;
        4'h5: b <= b - 1'b1;
        4'h6: if (b != 0) pc <= arg;
        4'hf: begin halted <= 1; pc <= pc; end
        default: ; // NOP
      endcase
    end
  end
endmodule
`,
)

const cpuBench = bench(
  500,
  `  wire halted;
  tiny_cpu dut(.clk(clk), .rst(rst), .led(led), .digits(digits), .halted(halted));

  // Only the starter program must sum 10, 10+9, 10+9+8, ..., 55.
  wire starter = {dut.rom[0], dut.rom[1], dut.rom[2], dut.rom[3],
                  dut.rom[4], dut.rom[5], dut.rom[6]} == 56'h102a30405062f0;
  integer term = 10;
  integer sum = 0;
  always @(negedge clk) begin
    if (!rst && ^{digits, led, halted, dut.instruction} === 1'bx)
      $fatal(1, "Undefined ROM instruction or CPU state");
  end
  always @(led) begin
    if (!rst) begin
      if (starter) begin
        sum = sum + term;
        term = term - 1;
        if (led !== sum[7:0] || term < 0)
          $fatal(1, "Incorrect partial sum: got %d expected %d", led, sum);
      end
      $display("OUT %d at %0d ns", led, $time);
    end
  end

  initial begin
    #490;
    if (starter && (halted !== 1 || led !== 55 || term != 0))
      $fatal(1, "The supplied program must halt with 1+...+10 = 55");
    if (!starter) $display("Custom ROM: starter sum check skipped");
  end
`,
  false,
)

const uart = rtl(
  'uart_tx',
  `module uart_tx #(
  parameter integer CLOCKS_PER_BIT = 4
)(
  input wire clk, rst, start,
  input wire [7:0] data,
  output wire tx,
  output reg busy,
  output reg [7:0] led,
  output wire [23:0] digits
);
  localparam WIDTH = CLOCKS_PER_BIT > 1 ? $clog2(CLOCKS_PER_BIT) : 1;
  reg [WIDTH-1:0] ticks;
  reg [3:0] symbol;
  reg [9:0] frame;
  assign tx = frame[0];
  assign digits = {led, 4'd0, symbol, 6'd0, busy, tx};

  always @(posedge clk) begin
    if (rst) begin
      busy <= 0;
      ticks <= 0;
      symbol <= 0;
      led <= 0;
      frame <= 10'h3ff; // Line idles high.
    end else if (!busy) begin
      if (start) begin
        // Shift right: start bit, eight data bits (LSB first), stop bit.
        frame <= {1'b1, data, 1'b0};
        busy <= 1;
        led <= data;
      end
    end else if (ticks == CLOCKS_PER_BIT - 1) begin
      ticks <= 0;
      frame <= {1'b1, frame[9:1]};
      if (symbol == 9) begin
        busy <= 0;
        symbol <= 0;
      end else symbol <= symbol + 1'b1;
    end else ticks <= ticks + 1'b1;
  end
endmodule
`,
)

const uartBench = bench(
  1000,
  `  localparam BIT_CYCLES = 4;
  wire tx, busy;
  uart_tx #(.CLOCKS_PER_BIT(BIT_CYCLES)) dut(
    .clk(clk), .rst(rst), .start(key[0]), .data(sw), .tx(tx),
    .busy(busy), .led(led), .digits(digits)
  );

  // Independently sample every cycle. A request during a frame is ignored.
  integer age = -1;
  reg [9:0] expected;
  always @(posedge clk) begin
    if (!rst) begin
      if (age < 0 && key[0]) begin
        expected = {1'b1, sw, 1'b0};
        age = 0;
        $display("Sending %h at %0d ns", sw, $time);
      end
      #1; // Wait for nonblocking assignments to settle.
      if (age >= 0 && age < 10 * BIT_CYCLES) begin
        if (busy !== 1'b1 || tx !== expected[age / BIT_CYCLES])
          $fatal(1, "Unexpected UART output at cycle %0d", age);
        age = age + 1;
      end else begin
        if ({busy, tx} !== 2'b01) $fatal(1, "The idle line must be high");
        age = -1;
      end
    end
  end
`,
)

const fifo = rtl(
  'fifo4',
  `module fifo4(
  input wire clk, rst,
  input wire [7:0] data_in,
  input wire in_valid, out_ready,
  output wire in_ready, out_valid,
  output wire [7:0] data_out,
  output reg [2:0] level
);
  reg [7:0] mem [0:3];
  reg [1:0] wr, rd;
  assign out_valid = (level != 0);
  assign data_out = out_valid ? mem[rd] : 8'h00;
  wire pop = out_valid && out_ready;
  // A simultaneous read frees a slot even when the queue starts full.
  assign in_ready = (level < 4) || pop;
  wire push = in_valid && in_ready;

  always @(posedge clk) begin
    if (rst) begin
      wr <= 0;
      rd <= 0;
      level <= 0;
    end else begin
      if (push) begin
        mem[wr] <= data_in;
        wr <= wr + 1'b1;
      end
      if (pop) rd <= rd + 1'b1;
      case ({push, pop})
        2'b10: level <= level + 1'b1;
        2'b01: level <= level - 1'b1;
        default: ; // Both or neither: level stays constant.
      endcase
    end
  end
endmodule
`,
)

const fifoTop = rtl(
  'fifo_demo',
  `module fifo_demo(
  input wire clk, rst,
  input wire [7:0] sw,
  input wire [3:0] key,
  output wire ready, valid,
  output wire [2:0] level,
  output wire [7:0] front,
  output reg [7:0] led,
  output wire [23:0] digits
);
  // KEY0 offers a byte. KEY1 consumes the oldest available byte.
  fifo4 queue(
    .clk(clk), .rst(rst), .data_in(sw),
    .in_valid(key[0]), .in_ready(ready),
    .out_ready(key[1]), .out_valid(valid),
    .data_out(front), .level(level)
  );
  always @(posedge clk) begin
    if (rst) led <= 0;
    else if (valid && key[1]) led <= front;
  end
  assign digits = {5'd0, level, front, led};
endmodule
`,
)

const fifoBench = bench(
  220,
  `  wire ready, valid;
  wire [2:0] level;
  wire [7:0] front;
  fifo_demo dut(
    .clk(clk), .rst(rst), .sw(sw), .key(key),
    .ready(ready), .valid(valid), .level(level), .front(front),
    .led(led), .digits(digits)
  );

  // Model the queue by shifting an array instead of using ring pointers.
  reg [7:0] model [0:3];
  reg [7:0] last = 0;
  integer used = 0;
  integer i;
  always @(posedge clk) begin
    if (!rst) begin
      if (used > 0 && key[1]) begin
        last = model[0];
        for (i = 1; i < used; i = i + 1) model[i-1] = model[i];
        used = used - 1;
        $display("Read %h at %0d ns", last, $time);
      end
      if (ready !== (used < 4)) $fatal(1, "Incorrect backpressure");
      if (used < 4 && key[0]) begin
        model[used] = sw;
        used = used + 1;
      end
      #1;
      if (level !== used || valid !== (used != 0)) $fatal(1, "Incorrect queue size");
      if (front !== (used ? model[0] : 8'd0)) $fatal(1, "Wrong head of queue");
      if (led !== last) $fatal(1, "Read bytes are out of order");
    end
  end
`,
)

export const advanced: Sample[] = [
  {
    id: 'cpu',
    level: 3,
    title: ['八位微型 CPU', '8-bit CPU'],
    description: [
      '从 ROM 取指，循环累加 10 到 1。观察程序计数器、B 和 A。',
      'Trace the program counter and registers B and A as a ROM program sums 10 down to 1.',
    ],
    design: {
      ...defaults,
      name: 'Tiny CPU · ROM',
      top: 'tiny_cpu',
      active: cpu.name,
      duration: 500,
      files: [
        cpu,
        {
          name: 'program.hex',
          role: 'data',
          text: '10 2a 30 40 50 62 f0 00\n00 00 00 00 00 00 00 00\n',
        },
        cpuBench,
      ],
      checks: [
        newCheck('tb.led', 55, '0x0a'),
        newCheck('tb.led', 415, '55'),
        { kind: 'count', signal: 'tb.led', at: 20, until: 415, expected: '10' },
        newCheck('tb.halted', 445, '1'),
        { kind: 'stable', signal: 'tb.digits', at: 445, until: 500, expected: '' },
      ],
    },
  },
  {
    id: 'uart',
    level: 2,
    title: ['UART 串口发送器', 'UART transmitter'],
    description: [
      'KEY0 发送开关值，每位 40 ns。观察起始位、低位先发和停止位。',
      'Send the switches with KEY0. Inspect 8N1 frames, LSB first, at 40 ns per bit.',
    ],
    design: {
      ...defaults,
      name: 'UART · 8N1',
      top: 'uart_tx',
      active: uart.name,
      duration: 1000,
      files: [uart, uartBench],
      stimulus: [
        { time: 0, port: 'sw', value: 0xa5 },
        { time: 50, port: 'key', value: 1 },
        { time: 60, port: 'key', value: 0 },
        { time: 100, port: 'sw', value: 0x3c },
        { time: 120, port: 'key', value: 1 },
        { time: 130, port: 'key', value: 0 },
        { time: 500, port: 'key', value: 1 },
        { time: 510, port: 'key', value: 0 },
      ],
      checks: [
        newCheck('tb.tx', 55, '0'),
        newCheck('tb.tx', 95, '1'),
        newCheck('tb.led', 135, '0xa5'),
        newCheck('tb.busy', 455, '0'),
        newCheck('tb.led', 505, '0x3c'),
        { kind: 'count', signal: 'tb.busy', at: 20, until: 1000, expected: '4' },
      ],
    },
  },
  {
    id: 'fifo',
    level: 3,
    title: ['四级同步 FIFO', 'Four-entry FIFO'],
    description: [
      'KEY0 写入，KEY1 读取。队列已满时，试试同一拍读写。',
      'Write with KEY0, read with KEY1. Try both on the same edge while the queue is full.',
    ],
    design: {
      ...defaults,
      name: 'FIFO · Ready / Valid',
      top: 'fifo_demo',
      active: fifoTop.name,
      duration: 220,
      files: [fifoTop, fifo, fifoBench],
      stimulus: [
        { time: 30, port: 'sw', value: 0x11 },
        { time: 30, port: 'key', value: 1 },
        { time: 40, port: 'sw', value: 0x22 },
        { time: 50, port: 'sw', value: 0x33 },
        { time: 60, port: 'sw', value: 0x44 },
        { time: 70, port: 'sw', value: 0x55 },
        { time: 90, port: 'key', value: 3 },
        { time: 100, port: 'sw', value: 0x66 },
        { time: 110, port: 'key', value: 0 },
        { time: 120, port: 'key', value: 2 },
        { time: 170, port: 'key', value: 0 },
      ],
      checks: [
        newCheck('tb.level', 65, '4'),
        newCheck('tb.ready', 75, '0'),
        newCheck('tb.front', 95, '0x22'),
        { kind: 'stable', signal: 'tb.level', at: 65, until: 124, expected: '' },
        newCheck('tb.led', 155, '0x66'),
        newCheck('tb.valid', 155, '0'),
      ],
    },
  },
]
