`timescale 1ns/1ns
// A bouncing one-hot light. The display reads turns : steps : LED number.
// Run: iverilog -g2012 -o chaser.vvp chaser.v && vvp chaser.vvp
module tb;
  reg clk = 0;
  reg [7:0] sw = 8'h01;
  reg [3:0] key = 0;
  reg [2:0] position;
  reg [7:0] turns, steps;
  reg direction, divider;
  reg [7:0] led;
  reg [23:0] digits;

  wire enable = sw[0] && (!sw[1] || divider);
  wire at_end = direction ? position == 0 : position == 7;

  always #25 clk = ~clk;
  always @* begin
    led = 8'b00000001 << position;
    digits = {turns, steps, 4'd0, position + 4'd1};
  end

  always @(posedge clk) begin
    divider <= !divider;
    if (key[0]) begin
      position <= 0;
      direction <= 0;
      turns <= 0;
      steps <= 0;
    end else if (enable) begin
      // Count steps in BCD. A carry skips the six non-decimal codes.
      steps <= steps[3:0] == 9 ? steps + 8'h07 : steps + 1'b1;
      if (at_end) begin
        direction <= !direction;
        turns <= turns + 1'b1;
        position <= direction ? 1 : 6;
      end else begin
        position <= direction ? position - 1'b1 : position + 1'b1;
      end
    end
  end

  initial begin
`ifdef __ICARUS__
    $dumpfile("chaser.vcd");
    $dumpvars(1, tb);
`endif
    position = 0;
    direction = 0;
    divider = 0;
    turns = 0;
    steps = 0;
    #600 sw[1] = 1;   // Half speed for eight clock cycles.
    #400 sw[1] = 0;
    #300 key[0] = 1;  // Synchronous reset.
    #50  key[0] = 0;
    #250;
    #0 $finish;
  end
endmodule
