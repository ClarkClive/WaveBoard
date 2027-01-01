# 波形探针、活动概览与区间对比

[打开流水线](https://clarkclive.github.io/WaveBoard/?lab=stream) · [时序触发器](triggers.md) · [导出波形片段](clip.md) · [English](#english)

## 从源码跟踪信号

仿真结束后，按住 Alt 点击 `s_data`，或将编辑光标置于标识符上再按 Alt + Enter。测试平台与被测模块里都有这个端口。看清层级后选择 `tb.dut.s_data`，再点击 **监视**。工作台将这个信号置于波形首行。移动游标，同时检查左侧的监视值和右侧的传输。探针使用 VCD 中已有的名称，无法推断未导出的内部网络。找不到信号时先检查测试平台的 `$dumpvars`。

## 找到第一次分叉

1. 在设计页等到 6/6 后点击 **注入故障**。如果已经改动了示例，请重新打开上面的链接，保留自己的版本。
2. 点击 **波形**，在 **波形对比** 中选择故障注入前的运行。如果只有一份记录，可以从设计页的 **历史与基准** 选择一份[保存的基准](golden.md)进行对比。
3. 跳到首个差异。默认十条通道中只有 `tb.m_data` 标红，四段连续差异分别从 65、165、235 和 335 ns 开始。选择 **下一处差异** 逐一查看。
4. 在下方活动概览上拖选 40 到 120 ns。缩放后的时间轴上，阻塞从 65 ns 上升沿开始影响输出。两次仿真在 95 ns 的上升沿之后重新一致，但接收端在该沿之前已经看到了错误的值。具体握手请参阅[事务分析](stream.md)。

![以正常版本为基准，在故障波形中标记变化的时间段](compare.png)

## 怎样读图

- 控件右侧按 **基准 → 当前** 显示当前游标处的一条差异。若同时有多条，悬停可展开其余信号。含 X/Z 时显示二进制，否则显示十六进制。
- 色带按通道分别计数，连续不相等合并为一段，即使两侧在段内继续变化。上下跳转按不重复的起始时间定位。色带的右边界为恢复一致的首个时刻。直到最后一个 tick 都不同也会计入。
- 比较仅限当前显示的通道。要求时间精度、结束时间一致，且信号层级路径唯一，位宽、引脚和下标方向一致。跳过的通道不参与结果，悬停可查看名单。两组波形累计超过 200 万条待比较的变更记录或 2 万段差异时，工具会要求减少通道数量。
- 读取器合并同一 tick 内的写入，保留该时刻的最终值。没有初值时按 X 处理。两个 X 视为相同的记录值。比较一致只描述所见的这两次采集，无法证明电路对其他输入等价。
- 活动概览按时间均分为 140 格，每个显示通道独立计数，排除首次赋值。同一网络的多个别名会各计一次。总线改变一次记一次，不按翻转的比特数计。单击定位，拖动框选。聚焦概览后，方向键移动、加减号缩放、0 复原。

## English

After simulation, Alt-click an identifier or use Alt + Enter in the editor. If a name matches several nets, select the full hierarchy and add it to the watch list. Probes can only locate signals present in the VCD.

Run the [pipeline](https://clarkclive.github.io/WaveBoard/?lab=stream), inject the error and open Waves. Select the previous run. The comparison tool appears when another capture is available in the current session. The first mismatch on `tb.m_data` starts at 65 ns, the stability check fails at the 75 ns edge and the first incorrect transfer completes at 95 ns. At the last of these edges, the post-update values agree again. The receiver already sampled the wrong data.

The overlay compares visible channels only. Durations and timescales must be identical. Paths must be unique, with the same width, pin and bit ordering. Skipped signals are listed on hover. Comparison stops above two million change records or 20,000 differing intervals. A disagreement is one continuous interval per signal until the values agree, even if they change while unequal. Jump controls use distinct start times. A mismatch at the final tick counts. Readouts show baseline → active. The parser keeps the final value within each tick, with X before initialization. Matching X states say nothing about physical equality or functional equivalence.

The activity plot has 140 equal time bins. Each visible channel counts changes after its first assignment, including aliases. A bus change counts once. Click to seek or drag to zoom. Focus the overview and use arrow keys to move, plus/minus to zoom and 0 to reset.
