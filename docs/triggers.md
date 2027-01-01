# 时序触发器 · 从波形里找一次事件

[打开 AXI4-Stream 触发器](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger) · [English](#english)

在专业工作台选择 **分析 → 时序触发器**。它按顺序扫描已有 VCD 中的时钟沿。可以直接用仿真结果，也可以先导入一份数字波形。每次修改条件后，结果自动更新。此页只读当前采集，不会操作开发板或修改 RTL。

## 第一次搜索，找出最长的反压

示例中，接收端有时会拉低 `m_ready`，让发送端等待。如果约定恢复窗口为 3 拍，哪一次会等得更久？

1. 打开上面的示例。默认时钟是 `tb.clk`，选择上升沿前采样。A 要求 `m_valid = 1` 且 `m_ready = 0`。B 要求 `m_valid = 1` 且 `m_ready = 1`。
2. 第一条记录中，A 在 65 ns 成立，B 在 95 ns 成立。等待 3 拍正好落在窗口末端。点击 **末次采样** 回到 94 ns 检查数据，也可以点 **B** 直接跳到 95 ns，观察寄存器更新后的结果。
3. 点击 **超时**。第 4 次采集从 235 ns 开始，到 265 ns 仍没有握手。下方会标出窗口外观测到 B 的 275 ns。点击时间可直接检查。
4. 将 B 后续等待窗口从 3 拍改成 4 拍。此时 5 次采集全部命中。原来的超时只说明等待超过了你设置的预算。这个实验允许下游施加反压。
5. 点击 **预设**，为条件命名并保存。切回 **设计**，修改测试平台并运行仿真，再回到触发器查看新结果。

[![过滤结果只显示一次超时，查看截止时间与后续握手](trigger-timeout.png)](clip.md)

| 起点 A | 3 拍内的停止时刻 | 结果 | 等待 | 窗口改成 4 拍 |
| ---: | ---: | --- | ---: | --- |
| 65 ns | 95 ns | 命中 | 3 拍 | 不变 |
| 115 ns | 125 ns | 命中 | 1 拍 | 不变 |
| 165 ns | 185 ns | 命中 | 2 拍 | 不变 |
| 235 ns | 265 ns | 超时 | 3 拍 | 275 ns 命中 |
| 335 ns | 345 ns | 命中 | 1 拍 | 不变 |

上电后第一次沿前采样时，`m_valid` 尚未初始化。**A 有 1 拍因 X/Z 无法判定** 这条提示可以跳转到 4 ns。若要排除复位期间的 A，点 **同时满足** 再添加 `tb.rst = 0`。

## 搜索故障，找出被提前覆盖的数据

在同一示例中打开 **预设 → 反压后下一拍数据变化**。A 仍是一次有效反压，B 改为下一拍的 `m_data` 相比前一拍发生变化。正常工程中命中数为 0。此处超时意味着一次窗口结束后没有观察到变化。

回到 **设计**，点 **注入故障**，仿真结束后再次打开 **分析 → 时序触发器**。这次会找到 4 个数据变化，采样时间分别为 74、174、244 和 344 ns。第一条记录的起点是 65 ns，结束沿是 75 ns。对比 64 ns 和 74 ns 的采样值，数据从 `A102` 变成了 `A103`。还原正常版后可以再次比较。

这条触发器不会检查等待窗口内的新起点。要检查所有相邻周期的数据保持，请运行[时序断言](properties.md)。

## 如何配置

- **时钟** 要求一位数字信号。沿前读取边沿前一个 VCD 刻度，沿后读取边沿所在时刻所有已记录更新结束后的值。选定时钟含 X/Z 时拒绝扫描。第一条电平记录不会当作边沿。
- **起点 A** 支持最多三个条件同时成立。连续达到指定拍数才启动一次采集，A 标记在满足拍数的最后一个边沿。若长时间为真，结束后可以再次开始。
- **单级触发** 使用 B 行末尾的 × 移除 B，达到 A 即命中。示例中 11 个反压周期都是单独的触发点。把 A 改为连续 2 拍，会得到 4 个互不重叠的双拍片段。
- **两级触发** 在 A 之后的第 1 拍开始等待 B，包括第 W 拍。每次只跟踪一个窗口。窗口里再次满足 A 不会启动新的采集。B 命中或窗口结束后，从下一拍重新累计 A。若要判断每一个重叠的前件，可用[时序断言](properties.md)。
- **观察通道与抑制** 可附加一个只看的信号，并设置每次采集结束后跳过多少个时钟沿。跳过期间不会累计 A。跳变条件仍与前一个实际采样比较。
- **条件** 中的 ↑ 和 ↓ 检查相邻采样之间的一位上升或下降。Δ 检查数值发生变化，支持总线。首个采样没有前值，三者均不匹配。相邻两次读到的数值若含未知位，跳变无法判定。X/Z 则可单独查找含任一未知或高阻位的样本。
- **比较值** 支持十进制、带负号的十进制、`0b` 二进制和 `0x` 十六进制。窄值在左侧补零，负数按位宽表示为补码。`?` 表示忽略相应位，例如 `0xA1??` 表示高字节为 `A1`，低字节任意。显式的 `x` 和 `z` 与对应状态精确匹配。
- **未知位** 与普通 0 或 1 比较时无法确证相等或不等，除非其他位已经能证明不等。多个条件中只要有一个确定为假，整体就为假。否则无法判定的 A 会中断连续累计，无法判定的 B 会留下标记。

## 如何解读记录

| 状态 | 含义 |
| --- | --- |
| 命中 | 单级触发已满足，或窗口内观测到确定的 B。若此前出现未知样本，会另行提示。 |
| 超时 | 等待窗口完整，全部采样均确认不满足 B。选中该记录时，界面还会在窗口外向后查找最多 8 拍。这个提示不影响结果或下一次采集。 |
| 不确定 | 窗口完整，没有观测到确定的 B，且至少有一拍无法判定。 |
| 未决 | 记录在等待窗口结束之前终止，尚未观测到确定的 B。 |

全程概览按真实时间比例绘制，点击可就近定位。密集区间会合并标记，列表与 JSON 保留所有事件。详情图采用**每格一拍**的等距采样视图，图上数字是边沿时刻。符号 ⋯ 表示中间省略了部分拍。要检查两次采样之间的毛刺，应跳到完整波形。

## 导出和边界

- **导出片段** 会把时钟、条件涉及的信号和附加观察通道送到片段导出器，窗口覆盖连续判定、等待过程以及前后各最多 3 拍。A、B 都有独立时刻时显示双标记。超时记录的结束标记代表检查截止沿。
- **JSON** 保存当前条件、通道、采样数量和全部结果。列表中的筛选不会裁剪报告。`arm` 与 `stop` 是边沿刻度，`sampleA` 和 `sampleStop` 是实际采样刻度，`distance` 以拍计。绝对时间等于刻度乘以 `timescale`。报告不包含完整源波形，长期复查请一并导出 VCD。
- 本机每个工程最多保存 12 份预设，名称最多 48 个字符，存储上限为 96 × 1024 个 UTF-16 码元。载入时核对通道标识、位宽和声明方向。预设不包含触发结果，清除站点存储或删除原工程会移除预设。
- 连续拍数和窗口长度为 1–4096，抑制为 0–4096。选中边沿最多 100,000 个。扫描预算为 16 × 1024 × 1024 位，用采样数乘以全部条件位宽之和估计，Δ 总线按双倍计。达到预算可缩短波形或减少条件位宽。

## English

Open the [AXI4-Stream trigger example](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger) or choose **Analyze → Trace triggers**. This scans an existing VCD offline. It neither controls hardware nor schedules additional simulations.

The default setup arms on `m_valid && !m_ready` and looks for `m_valid && m_ready` over the next three rising edges. Four captures hit and one times out. Select **Timeout** to inspect the interval from 235 to 265 ns. B appears one cycle late at 275 ns. Increase the window to four cycles and all five captures hit. A timeout describes the chosen budget. Backpressure is allowed in this example.

In the same example, choose **Presets → Data changed one cycle after stall**. The original design has zero hits. Inject the fault in Design and open the trigger again. Four captures now expose overwritten data, with the first changed sample at 74 ns.

Hold A for N consecutive samples. The Nth edge arms the trigger. Remove B to capture immediately, or wait for B on edges 1 through W after A. This engine has one active window. A is ignored during that window and the following holdoff. The clock must be scalar with no X/Z. Before means one VCD tick before the edge. After reads the final settled value at the edge. Rise, fall and change compare neighboring samples and require known values. Values may be decimal, binary (`0b`) or hexadecimal (`0x`). Use `?` to mask bits and explicit X/Z to match those states.

A completed window without a definite B is unknown if any B sample was inconclusive. Short captures are pending. An earlier unknown is flagged even if B later matches. The timeout hint inspects at most eight extra samples without extending the window. The overview is proportional to elapsed time. The detail plot is sampled in equal cycle columns. Inspect raw waves for changes between samples.

Click a timestamp to seek the waveform, or **Export clip** for the selected interval and channels. **JSON** includes all records regardless of the active filter. Times are VCD ticks, while `distance` counts cycles. Save named settings under **Presets** for this project. Each load checks signal IDs, widths and ranges.
