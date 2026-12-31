`timescale 1ns/1ns
// Eight-step PWM. The display reads high cycles : low cycles : phase.
// Run: iverilog -g2012 -o pwm.vvp pwm.v && vvp pwm.vvp
module tb;
  reg clk = 0;
  reg [7:0] sw;
  reg [3:0] key = 0;
  reg [2:0] phase;
  reg [3:0] duty;
  reg [7:0] led;
  reg [23:0] digits;

  wire enable = !key[0];
  wire pwm_out = phase < duty;
  always #10 clk = ~clk;
  always @(posedge clk) phase <= phase + 1'b1;

  always @* begin
    // Saturate the duty request at 8/8. Key 0 mutes the output.
    duty = enable ? (sw > 8 ? 4'd8 : sw[3:0]) : 4'd0;
    led = ~(8'hff << duty);
    digits = {4'd0, duty, 4'd0, 4'd8 - duty, 5'd0, phase};
  end

  initial begin
`ifdef __ICARUS__
    $dumpfile("pwm.vcd");
    $dumpvars(1, tb);
`endif
    phase = 0;
    sw = 1;
    // Set a new duty at each phase wrap.
    #150 sw = 2;
    repeat (6) #160 sw = sw + 1'b1;
    #160 sw = 4;
    #160 key[0] = 1;
    #80  key[0] = 0;
    #90;
    #0 $finish;
  end
endmodule
