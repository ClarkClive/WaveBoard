# 萤火道口 · Firefly Crossing

[开始游戏](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) · [电路游乐场](https://clarkclive.github.io/WaveBoard/?view=learn) · [English](#english)

夜班列车快到道口了。你来设计控制器，让信号灯和栏杆在合适的时刻响应传感器。

## 第一关怎么玩

1. 点两次 **走一拍**，看左下方的状态从放行变成拦停。车来了，红灯亮了，栏杆却没动。
2. 找到表格中的 **拦停** 行，把栏杆动作改成 **落下**。再点第一拍和第二拍的状态格，比较栏杆的动作。
3. 展开 **这一拍的 Verilog**，看看控制器是怎样记录当前状态的。试着把传感器的一格从 `1` 改成 `0`。整段时序会随之更新。
4. 点 **运行验收**。通过后可以去下一关，或者用 **打开工程** 在专业工作台里查看你写出的电路和仿真波形。即使开了新工程，游戏进度也会留在同一浏览器。

**传感器**每拍只有一个输入位。`1` 表示列车接近或占用道口，`0` 表示空闲。每次 **走一拍** 都在时钟上升沿读取这个输入位。控制器根据刚才的状态和当前输入，决定自己的下一状态。场景根据这一步得到的新状态更新。

![控制器验收未通过时，逐拍检查最短反例](counterexample.png)

## 四关的规律

| 关卡 | 你来决定什么 | 可以试的输入 |
| --- | --- | --- |
| 第一班车 | 放行和拦停分别输出什么栏杆动作 | `011100` |
| 换班信号 | 选择当前状态遇到 0 和 1 时的下一状态 | `011010` |
| 先亮灯，再落杆 | 首次有车先预警，连续第二拍有车才拦停，中途空闲就解除预警 | `01011100` |
| 雾中的尾灯 | 拦停后连续两拍空闲才放行，等待期间再次见到车则立即拦停 | `11011000` |

最后一关有个很容易漏掉的细节。**拦停**和**等待**的信号灯都是红色，栏杆也都落下。为什么还要分开？再来一个 `0` 就知道了。拦停刚收到第一个空闲信号，需要再等一拍。等待已经记住上一拍空闲，这一拍可以放行。

## 验收失败后怎么查

比如在第四关看到 **最短反例 `110`**，点击回放或逐拍前进。

| 拍数 | 输入 | 期望状态 | 栏杆 |
| --- | --- | --- | --- |
| 1 | 1 | 预警 | 抬起 |
| 2 | 1 | 拦停 | 落下 |
| 3 | 0 | 等待 | 落下 |

如果第三拍直接放行，就要检查 **拦停** 行的 **空闲 0** 这一格。错误规则会有红色轮廓。点击 **返回我的时序** 可以回到自己编排的输入。编辑任意规则或输入会清空本次验收结果，重新验收即可。误改时可以点撤销按钮或按 Ctrl / ⌘ + Z。

## 从游戏走到电路

打开工程后，`crossing.v` 里只有一个时钟和一个两位状态寄存器。`OPEN` 为 `00`，`WARN` 为 `01`，`BLOCK` 为 `10`，`WAIT` 为 `11`。每关只使用需要的状态。`gate_down` 为 1 表示落杆，`lamp` 为 1 表示红灯。

下例来自第三关的一种转移。问号后是传感器为 1 的分支，冒号后是 0 的分支。

```verilog
WARN:   next_state = sensor ? BLOCK : OPEN;
```

`tb.v` 将你的时序放在最前面，然后逐条运行验收输入。每组输入前都重新同步复位到放行。仿真时钟周期为 10 ns，第一组复位沿在 5 ns，第一拍在 15 ns。游戏时间条上的时间永远相对当前这组输入计算。单独回放反例时，新的第一拍仍记作 15 ns。LED 的第 3、2 位显示状态编码，第 1 位表示红灯，第 0 位表示栏杆落下。

## 为什么能找出短反例

[关卡模型](../src/learn/crossing/model.ts)从参考控制器的放行状态开始，按广度优先搜索找到抵达每个可达状态的最短输入序列。每个序列后分别追加 `0` 和 `1`，这样四关依次有 4、4、6、8 条待检查的转移。只反复切换一个输入格，或者把自己的时序全部改成空闲，都不会跳过这些检查。

[验收程序](../src/learn/crossing/circuit.ts)把玩家的规则生成为 Verilog，再由 Icarus 运行。程序先在 VCD 的每个整数纳秒检查时钟、输入、状态和输出是否与预览一致，复位前未定义的寄存器除外。之后按每个上升沿后的状态和栏杆动作与关卡目标比较，选出离复位最近的第一个错误。某个信号缺失、取值未知或记录不完整时，验收会停止。

对于这些固定编码、固定输出规则的确定性状态机，未来行为只取决于当前状态和输入。前面的每一步都正确时，玩家电路与参考电路必然到达相同的状态。若某条转移有误，到达其源状态的最短序列加这一个输入即可暴露错误，或者更早就已出现差异。这里的“最短”从释放复位后第一次采样开始计拍，只在本游戏的有限规则和观测信号范围内成立。

场景中的车速、距离和栏杆动画仅用于说明数字逻辑。该模型未实现真实交通控制所需的传感器、时间约束或硬件保护。

## English

[Play Firefly Crossing](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) and switch the header language to English. The four levels cover Moore outputs, a transition table, a one-beat warning and a two-beat clearance delay.

1. Step twice and watch the red light. Set the gate to **Down** in **Stop** and leave it **Up** in **Open**.
2. Click sensor bits to edit your trip. Select a state cell to seek to that beat. **Verilog for this beat** shows the actual lines used to build the circuit.
3. Choose **Verify**. The app runs your trip and the shortest paths exercising every reachable transition in Icarus. A mismatch loads a shortest failing trip and highlights the relevant rule. You can replay the failure, return to your own trip and correct the rule.
4. Choose **Open in Studio** to inspect the generated RTL and testbench. Each test starts with a synchronous reset. The clock period is 10 ns and the first sample after reset is at 15 ns.

The checker observes the full encoded state and the outputs on this fixed, deterministic model. The shortest-failure argument depends on those assumptions. The scenery illustrates logic only. This training circuit is unsuitable for real traffic control.
