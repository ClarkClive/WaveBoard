import { defaults, type DesignFile, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'

function rtl(name: string, source: string): DesignFile {
  return { name: name + '.v', role: 'rtl', text: '`timescale 1ns/1ns\n' + source }
}

function bench(duration: number, body: string): DesignFile {
  return {
    name: 'tb.v',
    role: 'tb',
    text: `\`timescale 1ns/1ns
module tb;
  reg clk = 0, rst = 1;
  reg [7:0] sw;
  reg [3:0] key;
  wire [7:0] led;
  wire [23:0] digits;
  \`include "wb_stim.vh"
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

const spi = rtl(
  'spi_master',
  `module spi_master(
  input wire clk, rst, start, miso,
  input wire [7:0] data,
  output reg cs_n, sclk,
  output wire mosi,
  output reg [7:0] led,
  output wire [23:0] digits
);
  // SPI mode 0: clock idles low. Transfer the most significant bit first.
  reg [7:0] sent, received;
  reg [2:0] index;
  assign mosi = cs_n ? 1'b0 : sent[7-index];
  assign digits = {sent, received, led};

  always @(posedge clk) begin
    if (rst) begin
      cs_n <= 1;
      sclk <= 0;
      index <= 0;
      sent <= 0;
      received <= 0;
      led <= 0;
    end else if (cs_n) begin
      if (start) begin
        cs_n <= 0;
        sent <= data; // Later switch changes must not corrupt this word.
        index <= 0;
        received <= 0;
      end
    end else if (!sclk) begin
      // Rising edge: sample the peripheral's reply.
      sclk <= 1;
      received <= {received[6:0], miso};
    end else begin
      // Falling edge: present the next bit or finish this transfer.
      sclk <= 0;
      if (index == 7) begin
        cs_n <= 1;
        led <= received;
      end else index <= index + 1'b1;
    end
  end
endmodule
`,
)

const spiBench = bench(
  480,
  `  wire cs_n, sclk, mosi, miso;
  spi_master dut(
    .clk(clk), .rst(rst), .start(key[0]), .data(sw),
    .cs_n(cs_n), .sclk(sclk), .mosi(mosi), .miso(miso),
    .led(led), .digits(digits)
  );

  // A peripheral replies with the previous request, initially 0x96.
  reg [7:0] reply = 8'h96;
  reg [7:0] request, expected_reply, captured;
  integer samples = 0;
  assign miso = cs_n ? 1'bz : reply[7];

  always @(negedge cs_n) begin
    if (sclk !== 0) $fatal(1, "SCLK must idle low");
    request = sw;
    expected_reply = reply;
    captured = 0;
    samples = 0;
  end
  always @(posedge sclk) begin
    if (cs_n !== 0) $fatal(1, "Clock outside chip select");
    captured = {captured[6:0], mosi};
    samples = samples + 1;
  end
  always @(negedge sclk)
    if (!cs_n) reply = {reply[6:0], 1'b0};

  always @(posedge cs_n) begin
    if (!rst) begin
      if (samples != 8 || captured !== request)
        $fatal(1, "Expected MOSI=%h, got %h in %0d clocks", request, captured, samples);
      reply = captured;
      #1;
      if (led !== expected_reply) $fatal(1, "Incorrect MISO sampling");
      $display("SPI  MOSI=%h  MISO=%h", captured, led);
    end
  end
`,
)

const i2c = rtl(
  'i2c_write',
  `module i2c_write #(
  parameter [6:0] ADDRESS = 7'h50
)(
  input wire clk, rst, start, sda_in,
  input wire [7:0] data,
  output reg scl, drive_low, nack,
  output reg [7:0] led,
  output wire [23:0] digits
);
  // Teaching master: one-byte writes without arbitration or clock stretching.
  // Only drive SDA low. The external pull-up supplies each logic 1.
  localparam IDLE=0, SETUP=1, HIGH=2, ACK_SETUP=3, ACK_HIGH=4,
             STOP_SETUP=5, STOP_HIGH=6, STOP_END=7;
  reg [2:0] state, index;
  reg [7:0] payload, shift;
  reg sending_data;
  assign digits = {payload, 7'd0, nack, led};

  always @(posedge clk) begin
    if (rst) begin
      state <= IDLE;
      scl <= 1;
      drive_low <= 0;
      nack <= 0;
      led <= 0;
      index <= 0;
      sending_data <= 0;
      payload <= 0;
      shift <= 0;
    end else case (state)
      IDLE: if (start) begin
        drive_low <= 1; // START: SDA falls while SCL is high.
        payload <= data;
        shift <= {ADDRESS, 1'b0}; // Write direction.
        sending_data <= 0;
        nack <= 0;
        index <= 0;
        state <= SETUP;
      end
      SETUP: begin
        scl <= 0;
        drive_low <= !shift[7];
        state <= HIGH;
      end
      HIGH: begin
        scl <= 1;
        shift <= {shift[6:0], 1'b0};
        if (index == 7) state <= ACK_SETUP;
        else begin index <= index + 1'b1; state <= SETUP; end
      end
      ACK_SETUP: begin
        scl <= 0;
        drive_low <= 0; // Release SDA for the target's ninth bit.
        state <= ACK_HIGH;
      end
      ACK_HIGH: begin
        scl <= 1;
        if (sda_in) begin
          nack <= 1;
          state <= STOP_SETUP;
        end else if (sending_data) begin
          led <= payload; // Keep the previous value on NACK.
          state <= STOP_SETUP;
        end else begin
          shift <= payload;
          sending_data <= 1;
          index <= 0;
          state <= SETUP;
        end
      end
      STOP_SETUP: begin scl <= 0; drive_low <= 1; state <= STOP_HIGH; end
      STOP_HIGH: begin scl <= 1; state <= STOP_END; end
      STOP_END: begin
        drive_low <= 0; // STOP: SDA rises while SCL is high.
        state <= IDLE;
      end
    endcase
  end
endmodule
`,
)

const i2cBench = bench(
  1000,
  `  wire scl, sda, drive_low, nack;
  reg target_low = 0;
  pullup(sda);
  assign sda = drive_low  ? 1'b0 : 1'bz;
  assign sda = target_low ? 1'b0 : 1'bz;
  i2c_write dut(
    .clk(clk), .rst(rst), .start(key[0]), .data(sw),
    .scl(scl), .sda_in(sda), .drive_low(drive_low), .nack(nack),
    .led(led), .digits(digits)
  );

  // The target always acknowledges address 0x50. KEY1 at START asks it
  // to reject the payload. The LEDs then retain the last accepted byte.
  integer count = 0;
  reg active = 0, reject;
  reg [7:0] expected, captured, last = 0;
  always @(negedge sda) begin
    if (!rst && scl) begin
      count = 0;
      active = 1;
      reject = key[1];
      expected = sw;
      captured = 0;
    end
  end
  always @(negedge scl)
    target_low = active && (count == 8 || (count == 17 && !reject));

  always @(posedge scl) begin
    if (active) begin
      if (count < 8 || (count > 8 && count < 17))
        captured = {captured[6:0], sda};
      if (count == 7  && captured !== 8'ha0) $fatal(1, "Incorrect address or direction");
      if (count == 8  && sda !== 0) $fatal(1, "Missing address ACK");
      if (count == 16 && captured !== expected) $fatal(1, "Incorrect data byte");
      if (count == 17 && sda !== reject) $fatal(1, "Incorrect data ACK");
      count = count + 1;
    end
  end

  always @(posedge sda) begin
    if (!rst && active && scl) begin
      active = 0;
      // 18 sampling edges and one extra edge to prepare STOP.
      if (count != 19 || nack !== reject) $fatal(1, "Premature STOP or wrong ACK status");
      if (!reject) last = expected;
      if (led !== last) $fatal(1, "Incorrect LED update");
      $display("I2C  address=50  data=%h  NACK=%b", captured, nack);
    end
  end
`,
)

export const serial: Sample[] = [
  {
    id: 'spi',
    level: 2,
    title: ['SPI 全双工收发', 'SPI full duplex'],
    description: [
      'KEY0 发送拨码值，LED 显示回传字节。协议页选择 tb.sclk、mosi、miso、cs_n，模式 0，高位先发。',
      'Send switches with KEY0 and read the reply on LEDs. Decode tb.sclk, mosi, miso and cs_n in mode 0, MSB first.',
    ],
    design: {
      ...defaults,
      name: 'SPI · Mode 0',
      top: 'spi_master',
      active: spi.name,
      duration: 480,
      files: [spi, spiBench],
      stimulus: [
        { time: 0, port: 'sw', value: 0xa6 },
        { time: 50, port: 'key', value: 1 },
        { time: 60, port: 'key', value: 0 },
        { time: 100, port: 'sw', value: 0x3d },
        { time: 250, port: 'key', value: 1 },
        { time: 260, port: 'key', value: 0 },
      ],
      checks: [
        newCheck('tb.cs_n', 55, '0'),
        newCheck('tb.mosi', 65, '1'),
        newCheck('tb.led', 215, '0x96'),
        newCheck('tb.miso', 225, 'z'),
        newCheck('tb.led', 415, '0xa6'),
        { kind: 'count', signal: 'tb.sclk', at: 20, until: 480, expected: '32' },
      ],
    },
  },
  {
    id: 'i2c',
    level: 3,
    title: ['I²C 写入与应答', 'I²C write and ACK'],
    description: [
      'KEY0 向 0x50 写入，KEY1 模拟拒收。协议页选择 tb.scl 和 tb.sda，比较两次写入的 ACK 与 NACK。',
      'KEY0 writes to 0x50. KEY1 makes the target reject data. Decode tb.scl and tb.sda to compare ACK and NACK.',
    ],
    design: {
      ...defaults,
      name: 'I²C · ACK / NACK',
      top: 'i2c_write',
      active: i2c.name,
      duration: 1000,
      files: [i2c, i2cBench],
      stimulus: [
        { time: 0, port: 'sw', value: 0x5a },
        { time: 50, port: 'key', value: 1 },
        { time: 60, port: 'key', value: 0 },
        { time: 200, port: 'sw', value: 0xc3 },
        { time: 550, port: 'key', value: 3 },
        { time: 560, port: 'key', value: 0 },
      ],
      checks: [
        newCheck('tb.sda', 55, '0'),
        newCheck('tb.sda', 235, '0'),
        newCheck('tb.led', 415, '0x5a'),
        newCheck('tb.sda', 915, '1'),
        newCheck('tb.nack', 915, '1'),
        { kind: 'stable', signal: 'tb.led', at: 415, until: 1000, expected: '' },
      ],
    },
  },
]
