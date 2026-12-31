# 点亮灯塔 · Beacon Circuit

[开始游戏](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon) · [电路游乐场](https://clarkclive.github.io/WaveBoard/?view=learn) · [English](#english)

夜里没有日光，灯塔却要发亮。第一关的日光传感器叫 A，白天输出 1，夜里输出 0。怎样让灯恰好相反？

## 第一关，先试开关

1. 点击 **A 日光**。看左边的数字、导线和海面一起变化。直连线会把输入原样送给灯，白天亮、夜里灭。
2. 选 **非门 NOT**，再试一次开关。非门把 0 变成 1，把 1 变成 0。
3. 点击**真值表**中的任意一行，电路就会切到那组输入。两行的灯光都和目标相同，才算找到了合适的电路。手机上向下滚动可以看到这张表。
4. 点 **验证电路**。Icarus Verilog 会仿真全部输入，读回波形，核对每一行。通过后可以继续下一关，也可以点 **打开工程** 查看这次搭出的电路。

| A 日光 | 目标 | 直连线 | 非门 |
| ---: | ---: | ---: | ---: |
| 0，夜晚 | 1 | 0 | 1 |
| 1，白天 | 0 | 1 | 0 |

**只点亮一次还不够。** 真值表每行对应一种输入。一个开关有两种状态，两个开关有四种组合，三个开关有八种组合。每一行都要满足题意。

## 六关练习

| 关卡 | 可以试的输入 | 要观察的事 |
| --- | --- | --- |
| 1 · 日落开灯 | 0、1 | 能否让灯光和日光正好相反？ |
| 2 · 夜航来客 | 01、10、11 | 夜晚和来船只满足一项时应该怎样？ |
| 3 · 雾中航标 | 01、10、11 | 上一关的电路还能应对大雾吗？ |
| 4 · 双站校准 | 00、11 | 两站都报 1 时，和两站都报 0 时，灯光相同吗？ |
| 5 · 备用电源 | 101、111 | 只切换中间的供电开关 B，结果为什么改变？ |
| 6 · 紧急引航 | 000、011、100 | 没有船也没到夜晚，求救信号能单独开灯吗？ |

前四关可以点电路中的 G1 轮换逻辑门，也可以直接点下方的门。后两关先给 G1 选择一对输入。余下的一根线会绕过 G1，与 G1 的输出一起接到 G2。点击 G1 或 G2 选中要修改的位置，再从下方换门。输入在图中的位置会随接线调整，真值表始终按 A、B、C 排列。

<details>
<summary>展开参考接法</summary>

| 关卡 | G1 输入 | G1 | G2 的另一输入 | G2 |
| --- | --- | --- | --- | --- |
| 1 | A | 非门 NOT | — | — |
| 2 | A、B | 与门 AND | — | — |
| 3 | A、B | 或门 OR | — | — |
| 4 | A、B | 异或门 XOR | — | — |
| 5 | A、C | 或门 OR | B | 与门 AND |
| 6 | B、C | 与门 AND | A | 或门 OR |

</details>

点 **提示** 可以查看本关的推理方法。**撤销** 会返回上一次接线、选门或输入状态，**重置** 会恢复本关的初始电路。关卡进度保存在当前浏览器中，清除站点数据可能丢失进度。重新载入或修改电路后，需再次验证才能打开对应工程。

| 键盘 | 操作 |
| --- | --- |
| A、B、C | 切换对应输入 |
| 1、2、3 | 按从左到右的顺序选择当前可用的门 |
| Tab 或 Shift + Tab | 在按钮之间移动焦点 |
| 空格或回车 | 操作当前按钮 |
| Ctrl + Z 或 ⌘ + Z | 撤销 |

## 在专业工作台继续

打开工程会创建一个本机副本。`beacon.v` 是你搭出的电路，`tb.v` 是测试平台。工作台根据激励时间线产生 `wb_stim.vh`。每隔 10 ns 切换一组输入，在每段中间的 5、15、25 ns 等时刻检查 `tb.lamp`。开发板最低位 LED 与灯塔输出相连。若没有自动生成波形，可以在工作台点 **运行仿真**。

以第一关为例，把 `assign lamp = ~A;` 中的 `~` 删掉。重新仿真后，验证页的两项检查都会失败。观察 5 ns 的 `tb.A` 和 `tb.lamp`，再撤销改动并重跑。

游戏即时预览按二值逻辑计算。过关验证使用生成的 Verilog 和 Icarus 的 VCD，逐项核对输入和灯光。输入缺失、波形不完整、灯光为 X 或 Z 都不能通过。这里检查的是组合逻辑稳定后的输出，未检查短暂毛刺、真实器件延迟或电路板接线。

## English

[Play Beacon Circuit](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon). In the first level, switch A means daylight. Set it to 0 for night. A wire copies the input, so the lamp stays dark. Pick **Invert (NOT)** to make it light up. Try both rows of the truth table. **Verify circuit** runs every input combination through Icarus Verilog. A mismatch selects the first failing input.

The six levels cover inversion, AND, OR, XOR and two circuits with three inputs. In the last two, choose two inputs for G1. The remaining switch feeds G2 directly alongside the output of G1. Select G1 or G2 before choosing a gate. The diagram rearranges the switches to keep the wiring readable. The table always uses A, B, C order.

Use A, B and C to toggle inputs, number keys 1–3 for the available gates, and Ctrl or ⌘ + Z to undo. Tab and Shift + Tab move focus. Press Space or Enter to activate a control. Use **Hint** for an explanation or **Reset level** to restore the initial wiring. Progress stays in this browser.

After verification, **Open project** creates a local Studio copy with your circuit, a testbench, stimulus and checks. Each setting lasts 10 ns. Inspect `tb.lamp` at 5 ns, 15 ns and so on. The lowest LED mirrors the lamp. The game checks the settled output for each binary input. Unknown and high-impedance outputs fail. Passing gives no guarantee about glitches, physical delays or board wiring.
