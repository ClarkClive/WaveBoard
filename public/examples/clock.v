`timescale 1ns/1ns
// Accelerated 24-hour clock. Each rising edge advances one second.
// Run: iverilog -g2012 -o clock.vvp clock.v && vvp clock.vvp
module tb;
  reg clk = 0;
  reg [7:0] sw = 8'h25;
  reg [3:0] key = 0;
  reg [7:0] hours, minutes, seconds;
  reg [7:0] led = 8'b10110100;

  // One nibble per decimal digit, most significant digit on the left.
  reg [23:0] digits;
  always @* digits = {hours, minutes, seconds};
  wire enable = sw[0] && !key[0];
  wire blink = seconds[0];
  wire tick = seconds[3:0] == 0;  // Marks the start of each ten-second span.
  wire carry = seconds == 8'h59;

  function [7:0] next_bcd;
    input [7:0] bcd;
    begin
      if (bcd[3:0] == 9)
        next_bcd = {bcd[7:4] + 4'd1, 4'd0};
      else
        next_bcd = bcd + 1'b1;
    end
  endfunction

  always #25 clk = ~clk;
  always @(posedge clk) begin
    if (enable) begin
      seconds <= carry ? 0 : next_bcd(seconds);
      if (carry) begin
        minutes <= minutes == 8'h59 ? 0 : next_bcd(minutes);
        if (minutes == 8'h59)
          hours <= hours == 8'h23 ? 0 : next_bcd(hours);
      end
      led <= sw[7] ? {led[0], led[7:1]} : {led[6:0], led[7]};
    end
  end

  initial begin
`ifdef __ICARUS__
    $dumpfile("clock.vcd");
    $dumpvars(1, tb);
`endif
    hours = 8'h12;
    minutes = 8'h34;
    seconds = 8'h40;
    #200 sw[7] = 1;    // Reverse the LED rotation for four steps.
    #200 sw[7] = 0;
    #700 key[0] = 1;   // Hold the clock shortly after the minute rollover.
    #100 key[0] = 0;
    #400;
    #0 $finish;        // Record the last falling clock edge.
  end
endmodule
