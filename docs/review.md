# 复现一次仿真 · Review and replay a run

[打开 WaveBoard](https://clarkclive.github.io/WaveBoard/?view=studio) · [English](#english)

复现包把同一次实验的工程、波形、日志和波形断言放进 `review.zip`。同学或老师可以先核对包内记录，再用归档源码重新仿真，检查每个数字信号的取值是否一致。

## 导出自己的实验

1. 运行仿真。在「验证 → 波形与等价验证」检查信号、采样时刻和期望值。可以导出含有失败断言的实验，方便请别人帮忙定位。
2. 打开工作台右上角的「… → 复现包」，选择「下载复现包」。网页只为最新一次成功且仍与当前源码、测试平台和激励匹配的仿真提供导出。修改代码后请重新仿真。导入的 VCD、历史波形或失败的运行无法直接导出。
3. 如需纸质报告，解压自己生成的包，打开 `report.html`，用浏览器打印或另存为 PDF。报告最多选取六条单比特信号。中间电平同时表示 X 和 Z，窄脉冲可能重叠。精确取值与时刻请看 `trace.vcd`。

打包和核对在本地完成，工作台不会自动上传工程。分享前请检查**全部源码、头文件、数据文件、配置、引脚、控制台输出与波形**，确认可以公开给接收人。若需要删减内容，先修改工程再仿真并导出新包。直接编辑归档文件会使校验记录失效。

| 文件            | 用途                                                             |
| --------------- | ---------------------------------------------------------------- |
| `project.zip`   | 工程文件、测试平台、`waveboard.json` 和适用时生成的 `wb_stim.vh` |
| `trace.vcd`     | 本次记录的数字波形                                               |
| `console.txt`   | 工作台保留的运行日志，长日志可能已截断                           |
| `checks.json`   | 导出时的波形断言、实际值、通过状态和失败位置                     |
| `report.html`   | 静态可打印报告，可离线阅读                                       |
| `manifest.json` | 格式版本、仿真器信息、时间、耗时及其他五个文件的 SHA-256 校验值  |

## 收到一个复现包

在「复现包」中点击「选择复现包」，选择外层的 `review.zip`。此步骤校验文件清单，并用包内 VCD 重新计算波形断言。它不会执行 HDL 或打开包内 HTML。确认「文件与记录一致」后，可点击「新建副本，先审阅代码」，在独立工程里检查 RTL、测试平台和输入。

SHA-256 校验值用于发现文件意外损坏。清单没有数字签名，无法证明作者身份，也无法单独确认这份波形由该工程产生。收到陌生来源的包时，请先核对来源和源码，再决定是否打开其中的 HTML 或运行工程。

## 独立重跑

在已安装项目依赖的 WaveBoard 源码目录中运行以下命令。请将路径换成收到的**外层复现包**，保留内部的 `project.zip`。如果路径含空格，请用引号括起来。

```sh
npm run wb -- replay path/to/review.zip --out .local/report
```

CLI 核对归档后，用 Icarus 重新编译并执行测试平台。完成比较后，终端显示结果，`.local/report/replay.json` 保存同一份数据。省略 `--out` 可以只看终端输出。若解析或运行失败，请以本次错误信息为准，之前生成的同名文件可能仍在。

| 退出码 | 含义                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------- |
| `0`    | 数字波形与逐项断言结果一致，两次运行的所有断言均通过。允许没有断言，此时 `total` 与 `passed` 都是 0。 |
| `1`    | 波形或逐项断言结果出现差异，或至少一项波形断言失败。                                                  |
| `2`    | 无法完成核对或重跑，例如解析失败、校验值不符、编译失败、没有产生 VCD 或时间单位不一致。               |

阅读 `replay.json` 时，可按以下顺序排查。

- **先看 `matches`。** 只有数字波形一致（`traceMatches` 为 `true`）且每条断言的结果都一致（`checkDiff` 为空），才表示复现成功。
- **对照断言结果。** `originalPassed` 和 `passed` 分别是归档和重跑时通过的断言数，`total` 是断言总数。即使 `matches` 为 `true`，若两次都在同一处失败，退出码仍为 1。
- **检查 `checkDiff`。** 每条差异的 `index` 对应 `checks.json` 中从 0 开始的序号。`original` 和 `replay` 分别列出归档与重跑时的断言、通过状态、原因、实际值和定位时刻。通过数相同也可能有差异。
- **再看信号与时长。** `added`、`removed` 列出新增或缺失的信号。`ranges` 记录下标变化，如 `[3:0]` 变成 `[0:3]`。`range` 表示两次的结束时刻是否一致，具体值见 `originalEnd` 与 `replayEnd`。
- **最后看 `diff`。** 每个变化的信号列出共同记录区间内首次不一致的时刻和两侧取值。时间按 `timescale` 计，例如 `time = 7` 且 `timescale = 1ns` 表示 7 ns。位宽改变也会记为差异。

### 为什么三项断言全通过，仍然会返回 1？

假设只在 0、10、19 ns 取样，某条总线在 7 到 9 ns 之间从原来的 `0bXZ01` 变成了 `0bZX01`。三个采样点都没变，断言仍是 3/3。重跑会比较记录中的信号事件，区分 0、1、X、Z，因此能报告 7 ns 的差异。可以把光标移到 7 ns，改用二进制查看具体哪一位变化。

### 为什么波形值相同，变化次数却不同？

假设某信号在 11 ns 前一直为 X。归档在 5 ns 首次记录 X，重跑在 0 ns 首次记录 X。第一次记录前，读取信号也会得到 X，所以 `traceMatches` 为 `true`。变化次数断言统计区间 `(0, 10]` 内的记录，归档计入 5 ns 的一次，重跑不计入 0 ns 的记录。若期望为 0，只有重跑通过。此时 `checkDiff` 显示两次实际值分别为 `1` 和 `0`，`matches` 为 `false`，退出码为 1。

比较依据是解析后的数字信号及其事件。同一时刻以波形记录的最终取值为准。文件头日期、注释、日志文字、运行耗时和 VCD 字节布局不参与波形判定。结论仅覆盖这份测试平台和已记录的信号。批量向量、挑战评分、综合、[形式验证](formal.md)及板卡实测需分别进行。

### 格式限制

外层 ZIP 上限 44 MiB，必须包含表中的六个文件，名称区分大小写，不能重复或增加其他文件。归档成员分别受限，`trace.vcd` 最大 32 MiB，`project.zip` 最大 4 MiB，`console.txt` 最大 256 KiB，`checks.json` 最大 5 MiB，`report.html` 最大 6 MiB，`manifest.json` 最大 8 KiB。大工程可缩短测试时间或缩小 `$dumpvars` 的记录范围后重试。

## English

Run the current revision successfully, then open **Review bundle → Download bundle**. External or outdated traces and failed runs cannot be exported. The browser works locally. Review all project files, settings, logs and signals before sharing. The ZIP includes a self-contained printable report, the project ZIP, VCD, saved console output, check results and a SHA-256 manifest.

Use **Choose review ZIP** to check the files and recalculate assertions from the archived VCD without running HDL or opening the HTML. Choose **Open copy for inspection** to read the sources. Checksums help detect accidental damage. The manifest is unsigned and cannot establish who created the archive.

After reviewing the design, run `npm run wb -- replay path/to/review.zip --out .local/report` from a WaveBoard checkout with dependencies installed. Use the **outer** ZIP. The CLI reruns Icarus and writes `replay.json`. Exit code 0 means the digital traces and individual check results agree and all configured checks pass in both runs. Zero checks are allowed. Exit code 1 indicates a waveform difference, a changed check result or a failed check. Exit code 2 indicates a parsing, integrity, execution or comparison error.

`matches` requires both `traceMatches` and an empty `checkDiff`. Compare `originalPassed` (archive) and `passed` (replay) against `total`. Each entry in `checkDiff` identifies the zero-based `index` in `checks.json` and includes the full `original` and `replay` results, including actual values and failure times. Even identical failures produce exit code 1.

For example, suppose a signal stays X until 11 ns. Its first explicit X is recorded at 5 ns in the archive and 0 ns in the replay. The signal reads X in both traces before 11 ns. A count check over `(0, 10]` counts one event in the archive and zero in the replay. Here `traceMatches` is true but `matches` is false.

The trace comparison includes signal presence, widths, index ranges, end time and digital values across event times, including X and Z. A change between assertion samples can still cause a mismatch. Log text, runtime and changing VCD header dates do not affect waveform equality. The result covers only the recorded run.
