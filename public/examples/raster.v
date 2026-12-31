`timescale 1ns/1ns
// A deliberately tiny raster for simulation: three 48 x 30 frames, RGB444.
// One extra column and row carry the active-low sync pulses. No porches.
// Run: iverilog -g2012 -o raster.vvp raster.v && vvp raster.vvp
module tb;
  reg pclk, hsync, vsync;
  reg [3:0] r, g, b;
  reg [11:0] rgb;
  integer frame, x, y, cursor, step_x;

  initial begin
`ifdef __ICARUS__
    $dumpfile("raster.vcd");
    $dumpvars(0, pclk, hsync, vsync, r, g, b);
`endif
    pclk = 0;
    for (frame = 0; frame < 3; frame = frame + 1) begin
      cursor = 7 + 16 * frame;
      for (y = -1; y < 30; y = y + 1) begin
        for (x = -1; x < 48; x = x + 1) begin
          hsync = (x >= 0);
          vsync = (y >= 0);
          rgb = 12'h000;
          if (hsync && vsync) begin
            // Scope graticule, time marker and a travelling square wave.
            rgb = (x % 6 == 0 || y % 6 == 0) ? 12'h234 : 12'h112;
            if (x == cursor) rgb = 12'hb85;
            if (y < 3 && x >= cursor-2+y && x <= cursor+2-y)
              rgb = 12'hfc6;
            step_x = (x + 2*frame + 4) % 16;
            if ((step_x < 8 && y >= 6 && y < 8) ||
                (step_x >= 8 && y >= 16 && y < 18) ||
                (step_x % 8 < 2 && y >= 6 && y < 18))
              rgb = 12'h5eb;

            // Eight swatches make channel permutations easy to spot.
            if (y >= 24) begin
              case (x / 6)
                0: rgb = 12'hfff;
                1: rgb = 12'hfd5;
                2: rgb = 12'h4df;
                3: rgb = 12'h5eb;
                4: rgb = 12'hf69;
                5: rgb = 12'hf74;
                6: rgb = 12'h76e;
                7: rgb = 12'h224;
              endcase
            end
          end
          {r,g,b} = rgb;
          #5 pclk = 1; // Sample after the pixel data settles.
          #5 pclk = 0;
        end
      end
    end
    #0 $finish;
  end
endmodule
