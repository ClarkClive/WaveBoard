# WaveBoard 示例实验

[打开独立回放器](https://clarkclive.github.io/WaveBoard/?view=scope) · [十三个交互实验](labs.md) · [English](#english) · [重新生成波形 / Regenerate traces](#simulation)

把下面的 VCD 文件拖进独立回放器，暂停后移动时间游标。前三个示例的 `digits[23:0]` 每 4 位存一个十进制数字，共六位。选十六进制查看这条总线，例如 `123456` 对应数字时钟的 `12:34:56`。

| 示例 | 动手试一试 |
| --- | --- |
| 数字时钟 · [源码](../public/examples/clock.v) · [VCD](../public/examples/clock.vcd) | 从 925 ns 走到 975 ns。观察 `carry` 从 1 变为 0，时间从 `12:34:59` 变为 `12:35:00`。再看 1100–1200 ns，`key[0]` 按下，两个时钟上升沿都没有改变秒数。 |
| 流水灯 · [源码](../public/examples/chaser.v) · [VCD](../public/examples/chaser.vcd) | 比较 325 ns 和 375 ns 的 `led`。亮灯从最高位折返，十六进制值从 `80` 变为 `40`。800 ns 的 `01 14 01` 分别表示折返 1 次、走了 14 步、亮的是第 1 盏灯。 |
| PWM 调光 · [源码](../public/examples/pwm.v) · [VCD](../public/examples/pwm.vcd) | 放大 790–950 ns。一个周期有 8 个时钟拍，`pwm_out` 在 910 ns 下降，高电平持续 120 ns，占空比为 120/160 = 75%。800 ns 的 `06 02 00` 表示高电平 6 拍、低电平 2 拍、当前相位为 0。 |
| VGA 彩条 · [源码](../public/examples/raster.v) · [VCD](../public/examples/raster.vcd) | 比较 1000、16000 和 32000 ns，黄色标记每帧右移 16 像素。这个 48 × 30 的教学示例在 `pclk` 上升沿采样 RGB444，行同步和场同步均为低有效，省略了前后消隐区。 |

想改变按键时序？复制 `clock.v`，把 `#100 key[0] = 0;` 的延时改成 `#150`，按下方命令重新仿真，再拖入新 VCD。1225 ns 的时间应从原来的 `12:35:03` 变为 `12:35:02`。回放期间的输入状态来自仿真记录。

## English

Drop a linked VCD into the [standalone viewer](https://clarkclive.github.io/WaveBoard/?view=scope), pause, then move the cursor. In the first three examples, each nibble of `digits[23:0]` stores one decimal digit. Inspect this bus in hex to read all six digits directly.

| Example | What to try |
| --- | --- |
| Digital clock · [Verilog](../public/examples/clock.v) · [VCD](../public/examples/clock.vcd) | Step from 925 to 975 ns. As `carry` falls, `12:34:59` rolls over to `12:35:00`. Holding `key[0]` from 1100 to 1200 ns suppresses two increments. |
| LED chaser · [Verilog](../public/examples/chaser.v) · [VCD](../public/examples/chaser.vcd) | Compare 325 and 375 ns. The light bounces off the top bit, moving from hex `80` to `40`. At 800 ns, `01 14 01` means one turn, fourteen steps and LED number one. |
| PWM dimmer · [Verilog](../public/examples/pwm.v) · [VCD](../public/examples/pwm.vcd) | Zoom into 790–950 ns. The falling edge at 910 ns gives a high time of 120 ns and a duty cycle of 120/160 = 75%. At 800 ns, `06 02 00` means six high ticks, two low ticks and phase zero. |
| VGA pattern · [Verilog](../public/examples/raster.v) · [VCD](../public/examples/raster.vcd) | Compare 1000, 16000 and 32000 ns. The yellow marker moves 16 pixels right per frame. This 48 × 30 teaching example samples RGB444 on rising `pclk` edges, with active-low sync and no porches. |

Try changing the delay in `#100 key[0] = 0;` to `#150` in a copy of `clock.v`. Simulate again and load the new VCD. At 1225 ns the clock should now show `12:35:02` instead of `12:35:03`. Playback follows the recorded inputs.

## Simulation

将四个 `.v` 文件复制到一个空目录，在该目录中任选一套命令执行。每个文件都定义了 `tb`，请分别编译。只试一个示例时，运行对应的两行即可，ModelSim 还需先运行一次 `vlib work`。

Copy the four `.v` files into a fresh directory and run either set of commands there. Each source defines its own `tb`, so compile them separately. To try just one example, run its two lines and, for ModelSim, run `vlib work` once first.

### Icarus Verilog

```sh
iverilog -g2012 -o clock.vvp clock.v
vvp clock.vvp
iverilog -g2012 -o chaser.vvp chaser.v
vvp chaser.vvp
iverilog -g2012 -o pwm.vvp pwm.v
vvp pwm.vvp
iverilog -g2012 -o raster.vvp raster.v
vvp raster.vvp
```

### ModelSim

```sh
vlib work
vlog clock.v
vsim -c -t 1ns -onfinish stop work.tb -do "vcd file clock.vcd; vcd add /tb/*; run -all; vcd flush; quit -f"
vlog chaser.v
vsim -c -t 1ns -onfinish stop work.tb -do "vcd file chaser.vcd; vcd add /tb/*; run -all; vcd flush; quit -f"
vlog pwm.v
vsim -c -t 1ns -onfinish stop work.tb -do "vcd file pwm.vcd; vcd add /tb/*; run -all; vcd flush; quit -f"
vlog raster.v
vsim -c -t 1ns -onfinish stop work.tb -do "vcd file raster.vcd; vcd add /tb/pclk /tb/hsync /tb/vsync /tb/r /tb/g /tb/b; run -all; vcd flush; quit -f"
```
