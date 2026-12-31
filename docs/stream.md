# AXI4-Stream 事务分析 · AXI4-Stream analyzer

[打开设计](https://clarkclive.github.io/WaveBoard/?lab=stream) · [打开事务分析](https://clarkclive.github.io/WaveBoard/?lab=stream&focus=feature) · [English](#english)

先看传输序号 **02**。这笔数据在 45 ns 被输入端接收，在 95 ns 从输出端发出，延迟 5 拍。中间发生了什么？

## 从一次握手看懂反压

1. 打开「事务」。蓝色 S_AXIS 是流水线入口，绿色 M_AXIS 是出口。每列对应复位后的一个上升沿，周期与传输序号都从 0 开始。只有 `VALID=1` 且 `READY=1` 才会发生传输。
2. 点击时序条带中的 **02** 或传输表中的同一行。曲线按传输顺序连接两端。数据和 `TLAST` 是一起传递的。白色角标表示这一拍是包尾，斜线表示阻塞，底部柱形显示握手后仍在途的数据量。
3. 在检查器点击 **44 ns** 跳到输入采样点，查看 `s_data=0xA102`。回到事务页，点击 **94 ns** 查看输出的同一笔数据。每个采样点比时钟沿早一个 VCD 时间单位，避开时钟沿上非阻塞赋值对寄存器的更新。
4. 对比下表中间三行。接收方拉低 `m_ready` 后，发送方必须保持 `m_valid`、`m_data` 和 `m_last`，直到传输完成。这个过程称为反压。两级寄存器都占满时，入口也会暂停接收。

| 周期 | 采样点 | 上升沿 | 出口状态            | 传输序号 |
| ---: | -----: | -----: | ------------------- | -------: |
|    3 |  54 ns |  55 ns | 发出 `0xA101`       |       01 |
|    4 |  64 ns |  65 ns | 阻塞，保持 `0xA102` |       02 |
|    5 |  74 ns |  75 ns | 阻塞，保持 `0xA102` |       02 |
|    6 |  84 ns |  85 ns | 阻塞，保持 `0xA102` |       02 |
|    7 |  94 ns |  95 ns | 发出 `0xA102`       |       02 |

## 注入一个真实故障

点击「注入覆盖故障」。工作台把 `axis_pipe.v` 中输出寄存器的写使能从 `if (advance)` 改成 `if (advance || mid_valid)`，然后用 Icarus 重新编译、仿真。这个改动让第二级在阻塞时也可能被第一级覆盖。

- **74 ns 采样、75 ns 上升沿**出现首个保持错误。出口应继续保持 `0xA102 / 0`，实际已变为 `0xA103 / 0`。斜杠后是 LAST 位。点击诊断项可以定位到这次采样。
- **94 ns 采样、95 ns 上升沿**出现首个传输错误。此时 `READY` 恢复，错误数据真的被接收了。
- 完整波形中有 4 次保持错误和 4 次载荷不匹配。传输总数仍为 24，包尾计数也仍为 4。只检查数量会漏掉这个故障。
- 点击「修复并仿真」恢复原始门控。检查结果应重新通过。若修改了示例的任一源文件、测试平台、角色、文件集合、顶层或激励，工具不会替换这些文件。可以打开新示例再做实验。

测试平台在上升沿检查握手，将每次接收的 `{s_last, s_data}` 按顺序存入队列，并逐项核对输出。错误会写入控制台和 `tb.errors`，仿真继续运行到 460 ns，便于检查完整故障过程。事务分析仪只读取 VCD 中的接口信号，独立重建顺序并检查两端的保持条件。

## 读懂指标

| 指标     | 原始示例                      | 计算方法                                                                 |
| -------- | ----------------------------- | ------------------------------------------------------------------------ |
| 时钟     | 10 ns                         | 前两个上升沿处于高有效复位。第一个有效沿为 25 ns                         |
| 传输     | 输入 24，输出 24              | 各自统计有效握手                                                         |
| 输出包数 | 4                             | 出口握手且 LAST 为 1。各包长度为 5、7、4、8                              |
| 阻塞     | 输入 10 拍，输出 11 拍        | 数出各端 VALID 为 1 而 READY 为 0 的周期                                 |
| 吞吐率   | 24 / 44 = 54.55%              | 输出握手次数除以复位后的采集周期数，包括填充、空闲和排空时间             |
| 延迟     | 最短 2，最长 6，平均 2.875 拍 | 按序号配对，用输出周期减输入周期。仅统计数据和 LAST 匹配且先入后出的传输 |

「CSV」导出全部事务，不受表格筛选影响。`input_edge` 与 `output_edge` 表示上升沿，`input_sample` 与 `output_sample` 表示波形定位点。时间字段是 VCD 整数刻度，乘 `time_unit` 得到实际时间。例如时间单位为 10 ps 时，74 个刻度表示 740 ps。未配对或错误载荷的延迟留空。`hold_violation` 记录该序号是否涉及阻塞保持错误。

## 分析自己的波形

使用单时钟、等宽、保序且原样传递数据和包尾的通路。信号名需满足下表，宽度从 VCD 读取。可以直接载入数字 VCD，也可以仿真自己的 Verilog 工程。

| 用途       | 信号                                                        |
| ---------- | ----------------------------------------------------------- |
| 时钟与复位 | `tb.clk`、`tb.rst`，均为 1 位，启动时至少采到一次高有效复位 |
| 入口       | `tb.s_valid`、`tb.s_ready`、`tb.s_data`、`tb.s_last`        |
| 出口       | `tb.m_valid`、`tb.m_ready`、`tb.m_data`、`tb.m_last`        |

数据宽度支持 1–64 位，控制信号均为 1 位。建议在下降沿施加激励，保证上升沿前一个刻度已经稳定。示例在下降沿驱动，在上升沿采样。若外部测试平台在采样沿同时改变输入，VCD 无法还原同一时间刻度内的调度顺序。

每次最多分析连续 16384 个复位后周期。未知握手或有效载荷、时钟异常、采集中途复位、未排空的传输、末包没有 LAST、空记录或超过上限时，无法给出完整通过结论。已检测到的真实违例会保留。分析仅覆盖记录中的 VALID、READY、DATA 和 LAST，未检查可选侧带信号、跨时钟域、变宽、乱序或数据变换，也没有证明其他输入下的行为。

## English

Open the [transaction analyzer](https://clarkclive.github.io/WaveBoard/?lab=stream&focus=feature). The example is a synthesizable two-stage, 16-bit pass-through pipeline. Its testbench drives on falling edges and checks transfers at rising edges. The analyzer reconstructs handshakes independently from the VCD, sampling one tick before each rising edge so nonblocking updates do not obscure the accepted value.

Select beat **02**. The input edge is 45 ns and the output edge is 95 ns. Use the 44 ns and 94 ns sample links to inspect the payload. Downstream backpressure holds `0xA102` for three cycles. **Inject overwrite** changes the output register enable in the stock RTL and reruns Icarus. The first hold violation is visible at 74 ns. The wrong beat transfers at the 95 ns edge. Four stability errors and four payload errors occur despite unchanged totals. **Repair & run** restores the exact stock source. Customized files are never rewritten by this control.

The clean run transfers 24 beats in four packets across 44 active cycles. Input and output stalls occupy 10 and 11 cycles respectively. Throughput is 54.55% including idle cycles. Matched transfers take 2–6 cycles, averaging 2.875. CSV includes all transactions, with integer edge and sample ticks scaled by `time_unit`.

Use the exact testbench paths listed above, active-high initial reset, one clock and equal-width, in-order data (1–64 bits). The tool checks VALID, READY, DATA and LAST only. Unknowns, interrupted resets, missing transfers or packet endings, and captures over 16,384 active cycles prevent a clean pass. Results describe the captured trace.
