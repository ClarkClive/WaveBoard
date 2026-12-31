import { defaults, type Sample, type Draft } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'

const prelude = '`timescale 1ns/1ns\n'
const ports = `  input wire clk,
  input wire rst,
  input wire [7:0] sw,
  input wire [3:0] key,
  output wire [7:0] led,
  output wire [23:0] digits`

function starter(name: string, top: string, rtl: string, duration: number, initial = 0): Draft {
  const testbench =
    prelude +
    `module tb;
  reg clk = 0;
  reg rst = 1;
  reg [7:0] sw;
  reg [3:0] key;
  wire [7:0] led;
  wire [23:0] digits;

  ${top} dut (.clk(clk), .rst(rst), .sw(sw), .key(key),
             .led(led), .digits(digits));
  always #5 clk = ~clk;
  initial #12 rst = 0;

  // Edit inputs with the board or timeline.
  \`include "wb_stim.vh"

  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    #${duration};
    $display("LED=%h  DISPLAY=%h", led, digits);
    $finish;
  end
endmodule
`
  return {
    ...defaults,
    name,
    top,
    duration,
    active: top + '.v',
    stimulus: [{ port: 'sw', time: 0, value: initial }],
    files: [
      {
        name: top + '.v',
        text: prelude + 'module ' + top + '(\n' + ports + '\n);\n' + rtl + '\nendmodule\n',
        role: 'rtl',
      },
      { name: 'tb.v', text: testbench, role: 'tb' },
    ],
  }
}

const counter = starter(
  'Orbit · Ring counter',
  'orbit',
  `  // SW7 reverses the rotation. KEY0 holds the value.
  reg [7:0] ring;
  reg [7:0] count;
  always @(posedge clk) begin
    if (rst) begin
      ring  <= sw;
      count <= 0;
    end else if (!key[0]) begin
      ring  <= sw[7] ? {ring[0], ring[7:1]}
                     : {ring[6:0], ring[7]};
      count <= count + 1'b1;
    end
  end

  assign led = ring;
  assign digits = {sw, count, ring};`,
  320,
  0x35,
)
counter.stimulus.push(
  { port: 'key', time: 92, value: 1 },
  { port: 'key', time: 122, value: 0 },
  { port: 'sw', time: 212, value: 0xb5 },
)
counter.checks = [
  newCheck('tb.led', 10, '0x35'),
  newCheck('tb.led', 20, '0x6a'),
  { kind: 'stable', signal: 'tb.led', at: 92, until: 122, expected: '' },
  newCheck('tb.dut.count', 160, '12'),
  newCheck('tb.led', 220, '0x35'),
  { kind: 'known', signal: 'tb.digits', at: 5, until: 320, expected: '' },
]
const pwm = starter(
  'Lumen · PWM',
  'pwm8',
  `  // SW[3:0] controls duty. KEY0 mutes the output.
  reg [3:0] phase;
  always @(posedge clk) begin
    if (rst) phase <= 0;
    else phase <= phase + 1'b1;
  end
  wire pulse = (phase < sw[3:0]) && !key[0];
  assign led = {8{pulse}};
  assign digits = {sw, 4'h0, phase, 7'd0, pulse};`,
  660,
  4,
)
pwm.stimulus.push({ port: 'sw', time: 322, value: 12 })
pwm.checks = [
  newCheck('tb.led', 10, '255'),
  newCheck('tb.led', 45, '0'),
  newCheck('tb.led', 420, '255'),
  { kind: 'count', signal: 'tb.dut.pulse', at: 6, until: 166, expected: '2' },
]
const fsm = starter(
  'Crosswalk · FSM',
  'crossing',
  `  // Synchronous controller. KEY0 requests pedestrian red.
  localparam RED = 0, GREEN = 1, AMBER = 2;
  reg [1:0] state;
  reg [3:0] timer;

  always @(posedge clk) begin
    if (rst) begin
      state <= RED;
      timer <= 3;
    end else if (timer == 0 || (key[0] && state == GREEN)) begin
      case (state)
        RED:   begin state <= GREEN; timer <= sw[3:0]; end
        GREEN: begin state <= AMBER; timer <= 1; end
        default: begin state <= RED; timer <= 3; end
      endcase
    end else timer <= timer - 1'b1;
  end

  assign led = (state == RED) ? 8'b1000_0001 :
               (state == GREEN) ? 8'b0010_0100 : 8'b0100_0010;
  assign digits = {6'b0, state, sw, 4'b0, timer};`,
  360,
  8,
)
fsm.stimulus.push({ port: 'key', time: 82, value: 1 }, { port: 'key', time: 102, value: 0 })
fsm.checks = [
  newCheck('tb.led', 10, '0x81'),
  newCheck('tb.led', 45, '0x24'),
  newCheck('tb.led', 85, '0x42'),
  newCheck('tb.led', 105, '0x81'),
]
const alu = starter(
  'Prism · ALU',
  'alu',
  `  // Two four-bit operands on the switches.
  wire [3:0] a = sw[7:4];
  wire [3:0] b = sw[3:0];
  reg [7:0] result;
  always @* begin
    case (key[1:0])
      0: result = a + b;
      1: result = a - b;
      2: result = a * b;
      3: result = a ^ b;
      default: result = 0;
    endcase
  end
  assign led = result;
  assign digits = {4'b0,a,4'b0,b,result};`,
  200,
  0xc5,
)
alu.stimulus.push(...[1, 2, 3].map((value) => ({ port: 'key' as const, value, time: value * 50 })))
alu.checks = [17, 7, 60, 9].map((n, i) => newCheck('tb.led', i * 50, String(n)))
export const empty = starter(
  'New design',
  'top',
  `  // Replace these connections with your own logic.
  assign led = sw;
  assign digits = {12'b0, key, sw};`,
  500,
  0x42,
)
export const core: Sample[] = [
  {
    id: 'orbit',
    level: 1,
    title: ['双向环形计数器', 'Bidirectional ring'],
    description: [
      '用 SW7 改变方向，KEY0 暂停。数码管依次显示开关、计数和灯光。',
      'Reverse via SW7 and pause with KEY0. Read switches, count and LEDs in hex.',
    ],
    design: counter,
  },
  {
    id: 'pwm',
    level: 1,
    title: ['PWM 脉宽调制', 'PWM generator'],
    description: [
      '比较 25% 和 75% 占空比，试试更改低 4 位开关。',
      'Compare 25% and 75% duty cycles. Adjust the four lower switches.',
    ],
    design: pwm,
  },
  {
    id: 'alu',
    level: 1,
    title: ['四位算术逻辑单元', 'Four-bit ALU'],
    description: [
      '8 个开关提供两个操作数，按键选择加、减、乘或异或。',
      'Set two operands and select add, subtract, multiply or XOR.',
    ],
    design: alu,
  },
  {
    id: 'fsm',
    level: 2,
    title: ['路口状态机', 'Traffic controller'],
    description: [
      '观察红、绿、黄三态切换与按键提前触发。',
      'Inspect red, green and amber transitions and early requests.',
    ],
    design: fsm,
  },
]
