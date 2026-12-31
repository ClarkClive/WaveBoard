# 时钟快递 · Clock Courier

[打开时钟快递](https://clarkclive.github.io/WaveBoard/?view=learn&game=courier)。六关依次解锁，浏览器在本地保存进度和各关的发货单。

## 第一趟怎么送

1. 点「走一拍」，看蓝色时钟线的第一个 ↑。这里的 ↑ 表示时钟从 0 变成 1，也叫**上升沿**。
2. 在 D 行点第一格，把 0（空位）改成 1（有包裹）。上升沿一到，Q1 就记下这个值。再按「走一拍」，观察第二拍的空位。
3. 对照「预测 Q1」和「目标」，补齐带 × 的格子。点时钟线上的某一列可直接查看那一拍。播放会从当前位置继续，回到起点可以重看整趟。
4. 点「送去验收」。验收会生成 Verilog 电路和测试文件，用 Icarus 运行。通过后可进下一关，或点「看电路」在专业工作台打开独立工程。

键盘可用 Tab 选中控件、左右方向键在同一行移动、空格或回车切换。焦点在操作区内时按 Ctrl+Z 或 ⌘Z 可撤销。「重来」只恢复本关发货单，也可撤销。锁定行由关卡给出。

| 关卡           | 动手试试                                                                        |
| -------------- | ------------------------------------------------------------------------------- |
| 1 · 首趟快递   | 把 D 当成输入，Q1 当成记忆。每个 ↑ 只存一次。                                   |
| 2 · 迟到的包裹 | 改变上升沿 2 ns 后的 D，再改变 ↑ 时的 D，比较 Q1。                              |
| 3 · 双站接力   | Q1 和 Q2 同时更新。第二站拿到第一站更新前的值。                                 |
| 4 · 红灯停一拍 | EN 为 0，所有站都保持原值。扫描器每拍读末站，暂停时可能读到同一个包裹。         |
| 5 · 一键清仓   | RST 为 1，下一次 ↑ 把三站同时清零。                                             |
| 6 · 夜班调度员 | 同步复位优先于 EN。除末站逐拍匹配外，最后一拍的 Q1、Q2、Q3 也要依次为 1、0、1。 |

## 从游戏追到波形

- `courier.v` 用非阻塞赋值 `<=` 描述 1 到 3 个 D 触发器。`tb.v` 先在 5 ns 复位，再从 10 ns 起为每拍准备输入。第一拍在 15 ns，之后每隔 10 ns 一个上升沿。第二关的迟到输入在上升沿后 2 ns 驱动，下次采样前会重新设置 D。
- 编辑时即刻显示模型预测。验收时从 VCD 检查输入、各站、组合后的 `tb.stations` 和 LED，再对照目标。验收失败会定位到第一处末站不匹配。只有收工状态不匹配时，查看最后一拍。输入有改动或重新进入关卡后需再次验收。
- 工作台工程包含每拍末站目标与高电平期间的稳定性检查。第六关还会检查三站收工状态。在波形里放大 15–25 ns 并比较 `tb.clk`、`tb.d`、`tb.q1`，观察采样后 D 改变时 Q1 怎么保持。LED0 对应末站。
- 动画按拍慢放。图上的 D 显示采样时刻的值，Q 显示同一拍更新后的结果。仿真采用 1 ns 精度的理想数字模型，不用于估计器件的建立时间、保持时间或传播延迟。

## English

Open **Playground → Clock Courier** or append `?view=learn&game=courier` to the app URL. Set the D cells to load a parcel (1) or leave a gap (0). **Step** advances to the next rising edge. Click a clock column to inspect a beat or use **Play** to watch the sequence. Match every last-stop reading to its target, then select **Check run**. Each solved route unlocks the next. Progress and schedules are local to this browser.

The six routes teach a D flip-flop, edge sampling, a two-stage shift register, enable, synchronous reset and reset priority. All stages update together using their neighbours’ old values. Holding repeats the scanner reading. Reset clears the whole belt on the next rising edge, even when enable is low. Level 6 also requires terminal state `Q1 Q2 Q3 = 101`.

The moving diagram previews D at the selected edge and Q immediately afterwards. **Check run** runs the generated RTL and testbench in Icarus Verilog and cross-checks the VCD. **Open RTL** saves an independent Studio project with waveform checks. The clock resets the belt at 5 ns and samples at 15, 25, … ns. In level 2, inspect `tb.d` and `tb.q1` at 15 and 17 ns to see whether a late change affects the captured bit. This is ideal digital simulation with 1 ns resolution. It does not model physical setup, hold or propagation delays.

Use Tab to reach the grid, arrow keys to move along a row and Space or Enter to toggle a cell. Ctrl+Z or ⌘Z undoes an edit, including resetting the current route. Locked rows are fixed by the challenge. Reloading restores schedules without restoring a previous verification result.
