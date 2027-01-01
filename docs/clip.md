# 把一次波形变化放进问题报告

[打开时序触发器](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger) · [波形分析](waveforms.md) · [English](#english)

## 给一次超时加上标注

1. 在示例中点击 **超时**，再点 **导出片段**。A 和 B 分别位于 235 ns 和 265 ns，相差 30 ns。B 标记的是观察窗口结束时刻。接收端到 275 ns 才恢复握手。
2. 保留 `clk`、`m_valid`、`m_ready` 和 `m_data`。试着写下图注「235 ns 开始等待，3 拍内没有握手，第 4 拍恢复」。让结束时间覆盖 275 ns，读者可以自己判断。
3. 选 A 或 B，点击预览图放置游标，或聚焦滑块后按方向键微调。用 **两游标间** 裁到关注区间，**全部时间** 恢复完整时段。移出时间范围的游标不会画到图中。
4. 如果需要区分时钟沿前后的值，建议在左右各留出一个采样步长。举例来说，想知道 235 ns 的上升沿读取了什么，需要保留 234 ns 这一点。

![导出窗口中为一次反压添加图注，显示两条游标的时间差](clip.png)

在普通波形页或独立查看器也可以打开 **导出波形片段**。先在波形中调好显示信号和顺序，再从中选择 1 到 16 条。默认选中前 16 条。

| 格式 | 适用场合 | 时间与内容 |
| --- | --- | --- |
| SVG | 文档、代码评审 | 矢量图，保留原时间、图注和范围内的游标。支持浅色和深色。 |
| PNG | 演示文稿、聊天 | 按预览的两倍分辨率绘制。 |
| VCD | 继续检查各时刻的值 | 起点归零，文件注释注明原始起止刻度，保留原时间精度和已选数字信号。 |

## 分享前怎样核对

- 时间输入遵循原始刻度。例如 `10ps` 只能在 10 ps 的整数倍上截取。若原精度是 `1ns`，截取 235 至 265 ns 时，VCD 的 0 和 30 分别对应原始时刻 235 和 265 ns。两端都包含在内，起点使用该时刻已经生效的值。
- VCD 在首帧写入当前值，即使窗口内信号从未变化也会保留。它记录已解析的数字波形，包括 X 和 Z。层级按 module、变量按 wire 输出。不会重建仿真器内部事件队列或同一刻度内的求值过程。
- 图中标有 **ACTIVITY** 的通道只标出变化发生的区域。要读精确电平，缩小时间范围或重新打开 VCD。长信号名和图注可能截短，请检查预览。
- 变化超过 150,000 次或保守估算超过 12 MiB 时会停用 VCD 下载。可缩短区间或减少信号。分享前检查信号名、层级与数据中是否包含敏感信息。片段不含源工程或 RTL。需要重跑仿真时，请另附[复现包](review.md)。

## English

Open the [stream trigger](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger), select the timeout and choose **Export clip**. The two cursors mark 235 and 265 ns. Include 275 ns to show the actual handshake. In Waves or the standalone viewer choose **Export waveform clip**. Select up to 16 displayed signals. Click the plot or adjust either cursor with the slider.

SVG and double-resolution PNG use the original times. **ACTIVITY** marks regions that contain transitions. Zoom in to inspect individual levels. A digital VCD clip preserves the timescale, hierarchy, ranges and four-state values. Both endpoints are inclusive. Tick zero contains the values already in effect at the start. A comment records the original tick range. The writer normalizes scopes and declarations to modules and wires, with no sub-tick simulation events. Shorten the interval or select fewer channels if it exceeds 150,000 changes or the conservative 12 MiB budget. Review names and values for sensitive data before sharing.
