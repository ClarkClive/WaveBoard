import { defaults, type DesignFile, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'

// Each scan includes one horizontal and one vertical sync pulse. This tiny
// simulation raster deliberately omits porches and board-specific PLL logic.
const period = 10
const frame = 97 * 55 * period
const duration = 10 + frame * 3

function file(name: string, text: string): DesignFile {
  return {
    name: name + '.v',
    role: name === 'tb' ? 'tb' : 'rtl',
    text: '\x60timescale 1ns/1ns\n' + text,
  }
}

const harbor = file(
  'harbor',
  `// Scan a 96 x 54 RGB444 image. Use a pixel clock as the input.
// SW0 selects night, KEY0 lights the beacon, KEY1 holds the sailboat.
module harbor(
  input wire pclk, rst,
  input wire [7:0] sw,
  input wire [3:0] key,
  output wire hsync, vsync,
  output wire [3:0] r, g, b,
  output wire [7:0] led,
  output wire [23:0] digits
);
  reg [6:0] col;
  reg [5:0] row, frame;
  reg night, lamp;

  // Advance on the falling edge. RGB settles before the rising edge.
  always @(negedge pclk) begin
    if (rst) begin
      col <= 0;
      row <= 0;
      frame <= 0;
      night <= 0;
      lamp <= 0;
    end else begin
      // Latch controls in vertical blanking to avoid tearing.
      if (row == 0 && col == 0) begin
        night <= sw[0];
        lamp <= key[0];
      end
      if (col == 96) begin
        col <= 0;
        if (row == 54) begin
          row <= 0;
          if (!key[1]) frame <= frame + 1'b1;
        end else row <= row + 1'b1;
      end else col <= col + 1'b1;
    end
  end

  // Row and column zero carry active-low sync. Coordinates start at (0,0).
  assign hsync = col != 0;
  assign vsync = row != 0;
  wire [6:0] x = col - 1'b1;
  wire [5:0] y = row - 1'b1;
  wire [11:0] background, shore, pixel;

  coast sky(x, y, night, background);
  beacon light(x, y, night, lamp, background, shore);
  boat sprite(x, y, frame[1:0], night, shore, pixel);

  assign {r,g,b} = hsync && vsync ? pixel : 12'h000;
  assign led = {lamp, night, frame};
  assign digits = {2'b0, frame, 1'b0, col, 2'b0, row};
endmodule
`,
)

const coast = file(
  'coast',
  `// Distant layers: gradient sky, stars, sun/moon, mountains and sea.
module skybox(
  input wire [6:0] x,
  input wire [5:0] y,
  input wire night,
  output reg [11:0] rgb
);
  wire [6:0] dx = (x > 70) ? x - 70 : 70 - x;
  wire [5:0] dy = (y > 14) ? y - 14 : 14 - y;
  wire [13:0] radius2 = dx*dx + dy*dy;
  wire [6:0] wave = x + {y[2:0],3'b000};

  always @* begin
    case (y[5:2])
      0: rgb = night ? 12'h113 : 12'h649;
      1: rgb = night ? 12'h114 : 12'h859;
      2: rgb = night ? 12'h225 : 12'ha69;
      3: rgb = night ? 12'h226 : 12'hc69;
      4: rgb = night ? 12'h236 : 12'he78;
      5: rgb = night ? 12'h337 : 12'hf87;
      6: rgb = night ? 12'h347 : 12'hfa7;
      default: rgb = night ? 12'h458 : 12'hfc8;
    endcase

    // Deterministic pinpricks, with a larger four-point star.
    if (night) begin
      if (wave[4:0] == y[4:0] && y[0]) rgb = 12'h9be;
      if ((x == 44 && y >= 5 && y <= 9) ||
          (y == 7 && x >= 43 && x <= 45)) rgb = 12'hdff;
    end
    if (radius2 < 72) rgb = night ? 12'h347 : 12'hfa7;
    if (radius2 < 50) rgb = night ? 12'hcef : 12'hffe;
    if (night && radius2 < 27 && x > 70) rgb = 12'hade;
    if ((y == 10 && x >= 21 && x <= 36) ||
        (y ==  9 && x >= 26 && x <= 32) ||
        (y == 18 && x >= 52 && x <= 66) ||
        (y == 21 && x >= 73 && x <= 81))
      rgb = night ? 12'h446 : 12'hfba;

  end
endmodule

module coast(
  input wire [6:0] x,
  input wire [5:0] y,
  input wire night,
  output reg [11:0] rgb
);
  wire [11:0] sky_color;
  skybox sky(x, y, night, sky_color);
  wire [6:0] dx = (x > 70) ? x - 70 : 70 - x;
  wire [6:0] hill = x > 35 ? x - 35 : 35 - x;
  wire [6:0] peak = x > 87 ? x - 87 : 87 - x;
  wire [6:0] wave = x + {y[2:0],3'b000};

  always @* begin
    rgb = sky_color;
    // Piecewise linear ridges. Later layers paint over earlier ones.
    if (y >= 21 + (hill >> 1)) rgb = night ? 12'h336 : 12'hb68;
    if (y >= 26 + (dx >> 1)) rgb = night ? 12'h336 : 12'ha58;
    if (y >= 18 + peak) rgb = night ? 12'h225 : 12'h646;
    if (y >= 25 + (x >> 2)) rgb = night ? 12'h124 : 12'h536;
    if (y >= 32) rgb = night ? 12'h224 : 12'h536;

    // Horizontal glints get wider towards the viewer.
    if (y >= 34) begin
      rgb = night ? 12'h135 : 12'h558;
      if (y >= 40) rgb = night ? 12'h124 : 12'h347;
      if (y >= 48) rgb = night ? 12'h113 : 12'h236;
      if (wave[4:0] < 9 && y[0]) rgb = night ? 12'h247 : 12'h77a;
      if (dx < (y - 30)/2 && y[0] && wave[2:0] != 0)
        rgb = night ? 12'h69b : 12'hfb8;
      if (dx < 3 && y[1:0] == 1) rgb = night ? 12'hbef : 12'hfed;
    end
  end
endmodule
`,
)

const beacon = file(
  'beacon',
  `// Composite the striped lighthouse, beam and foreground rocks.
module beacon(
  input wire [6:0] x,
  input wire [5:0] y,
  input wire night, lamp,
  input wire [11:0] behind,
  output reg [11:0] rgb
);
  wire [6:0] dx = x > 16 ? x - 16 : 16 - x;
  wire [6:0] beam_y = 14 + ((x - 7'd18)*3 >> 4);
  wire [6:0] dy = y > beam_y ? y - beam_y : beam_y - y;
  wire [6:0] point = x > 24 ? x - 24 : 24 - x;
  always @* begin
    rgb = behind;
    if (lamp && x > 18 && dy <= ((x - 18) >> 4))
      rgb = dy < ((x-18) >> 5) ? 12'hfec : 12'hfa6;

    if (dx <= 3 && y >= 18 && y <= 34) begin
      rgb = x < 16 ? 12'h9ad : 12'hfed;
      if (y[2:0] < 4) rgb = x < 16 ? 12'h923 : 12'he54;
      if (x == 17 && (y == 21 || y == 28)) rgb = 12'h224;
    end
    if (dx <= 5 && (y == 17 || y == 11)) rgb = 12'h223;
    if (dx <= 3 && y >= 12 && y <= 16) begin
      rgb = 12'h223;
      if (dx <= 2 && y >= 13 && y <= 15) rgb = lamp ? 12'hffe : 12'h479;
    end
    if (dx <= 4 && dx + 7 <= y && y < 11) rgb = 12'hf54;
    if (x == 16 && y >= 5 && y <= 7) rgb = 12'h223;

    if ((y < 40 && y >= 32 + (dx >> 1)) ||
        (x < 34 && y >= 35 + (point >> 1) && y < 41))
      rgb = night ? 12'h113 : 12'h224;
    if (x < 24 && y == 32 + (dx >> 1)) rgb = night ? 12'h256 : 12'h577;
    if (y >= 38 + (x >> 2)) rgb = night ? 12'h112 : 12'h123;
    if (y >= 36 + x) rgb = 12'h112;
  end
endmodule
`,
)

const boat = file(
  'boat',
  `// A compact moving sprite. Subtract the origin for local coordinates.
module boat(
  input wire [6:0] x,
  input wire [5:0] y,
  input wire [1:0] phase,
  input wire night,
  input wire [11:0] behind,
  output reg [11:0] rgb
);
  wire [6:0] mast = 37 + 12*phase;
  wire [6:0] dx = x > mast ? x - mast : mast - x;
  always @* begin
    rgb = behind;
    if (y >= 46 && y <= 48 && dx < 11 && y[0]) rgb = 12'h268;
    if (x == mast && y >= 26 && y <= 42) rgb = 12'h322;
    if (y == 26 && x > mast && dx <= 4) rgb = 12'hf34;
    if (y >= 28 && y <= 40 && dx > 0 && dx <= (y-26)/2)
      rgb = x < mast ? 12'hfee : 12'hf83;
    if (y == 42 && dx <= 10) rgb = 12'hf96;
    if ((y == 43 && dx <= 9) || (y == 44 && dx <= 7)) rgb = 12'h212;
    if (y == 45 && dx <= 12) rgb = night ? 12'h5ac : 12'hadf;
  end
endmodule
`,
)

const bench = file(
  'tb',
  `module tb;
  reg pclk = 0, rst = 1;
  reg [7:0] sw;
  reg [3:0] key;
  wire hsync, vsync;
  wire [3:0] r, g, b;
  wire [7:0] led;
  wire [23:0] digits;
  harbor dut(pclk, rst, sw, key, hsync, vsync, r, g, b, led, digits);
  always #5 pclk = ~pclk;
  initial #12 rst = 0;
  \x60include "wb_stim.vh"

  integer pixels = 0;
  always @(posedge pclk)
    if (hsync && vsync) pixels <= pixels + 1;

  initial begin
    $dumpfile("trace.vcd");
    // Save just the pins, not every internal arithmetic transition.
    $dumpvars(1, pclk, rst, sw, key, hsync, vsync, r, g, b, led, digits);
    #${duration};
    if (pixels !== 96*54*3) $fatal(1, "Incorrect visible pixel count");
    $display("PASS  Three frames, %0d visible pixels", pixels);
    $finish;
  end
endmodule
`,
)

export const video: Sample[] = [
  {
    id: 'video',
    level: 3,
    title: ['灯塔与帆船 · VGA', 'Beacon Bay · VGA'],
    description: [
      '在 VGA 预览中看帆船驶入夜色。SW0 切换夜景，KEY0 点灯，KEY1 暂停小船。',
      'Follow the sailboat through three frames. SW0 toggles night, KEY0 lights the beacon, KEY1 holds the boat.',
    ],
    design: {
      ...defaults,
      name: 'Beacon Bay · RGB444',
      top: 'harbor',
      active: harbor.name,
      files: [harbor, coast, beacon, boat, bench],
      duration,
      clock: period,
      timeout: 10000,
      stimulus: [
        { port: 'sw', time: frame + 12, value: 1 },
        { port: 'key', time: 2 * frame + 12, value: 1 },
      ],
      checks: [
        newCheck('tb.led', 1000, '0x00'),
        newCheck('tb.led', frame + 1000, '0x41'),
        newCheck('tb.led', 2 * frame + 1000, '0xc2'),
        newCheck('tb.vsync', 15, '0'),
        newCheck('tb.hsync', 995, '1'),
        { signal: 'tb.r', at: 15, until: duration - 5, kind: 'known', expected: '' },
      ],
    },
  },
]
