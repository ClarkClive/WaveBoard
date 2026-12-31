# WaveBoard CLI

批量运行自检测试台可用 `npm run regress -- demo --fixed`。参阅[回归测试与退出码](regression.md)。

[English](#english)

在 WaveBoard 源码目录使用 Node.js 24。首次安装依赖运行 `npm ci`。CLI 直接调用项目中的 Icarus、Yosys 和波形分析代码，无需启动网页。

```sh
npm run wb -- list
npm run wb -- --help
npm run wb -- stream stream --out .local/stream
npm run wb -- properties fifo --out .local/properties
npm run wb -- paths pwm --out .local/paths
npm run wb -- reduce stream --fault --out .local/reduced
```

上面四条分析命令可以直接放在 CI 中作为冒烟测试。`stream stream` 的第一个词是命令，第二个是工程 ID。`--fault` 只允许在内置 `stream` 示例上切换到自带的故障版本，原文件不变。最后一条命令预期能缩减并复现故障。

## 读取机器可用的结果

四条分析命令都会将已得到的报告以 JSON 写入标准输出。需要重定向时用 `npm run --silent wb -- …` 关闭 npm 的命令回显，也可直接运行 `node --experimental-strip-types scripts/waveboard.ts …`。`--out` 指定**目录**，会创建缺失的目录并保存同一份 JSON 及附加文件。

| 命令         | 退出 0     | 退出 1       | 退出 2 的分析状态                         | `--out` 产物                                     |
| ------------ | ---------- | ------------ | ----------------------------------------- | ------------------------------------------------ |
| `stream`     | `pass`     | `fail`       | `inconclusive`                            | `stream.json`、`stream.csv`                      |
| `properties` | `pass`     | `fail`       | `unknown`、`uncovered`、`pending`         | `properties.json`                                |
| `paths`      | `complete` | —            | `partial`、`unavailable`                  | `paths.json`                                     |
| `reduce`     | `minimal`  | `no-failure` | `budget`、`timeout`、`stopped`、`unknown` | `reduction.json`，有复现候选时另存 `reduced.zip` |

输入非法、无法读取文件、工具启动失败等没有产生报告的错误也返回 2。此时看标准错误中的诊断。每次任务建议使用独立的输出目录，失败后不要读取上一次留下的同名文件。输出路径与输入文件指向同一个文件时，命令会拒绝覆盖。

## 数据流检查

```sh
npm run wb -- export stream --out .local/projects
npm run wb -- stream .local/projects/stream.zip --out .local/check
npm run wb -- run stream --out .local/sim
npm run wb -- stream .local/sim/stream/trace.vcd --out .local/from-vcd
```

示例与工程 ZIP 会启动 Icarus 重新仿真。VCD 直接解析，不执行工程代码。保留原始 `timescale`，时间字段按整数 tick 给出。例如时标为 `10ps` 时，`edge = 75` 对应 750 ps。符合条件的分离引脚会组合成总线。

测试台需要单比特 `tb.clk`、`tb.rst`，以及 `tb.s_` 和 `tb.m_` 两端的 `valid`、`ready`、`data`、`last`。两端数据位宽相等且为 1–64 位。先让复位在上升沿有效，再释放。分析器在每个有效上升沿之前一个 tick 取样。

- 默认示例传输 24 个数据拍、4 个数据包。检查 `accepted`、`emitted`、`packets`、`latency` 和 `transactions`，CSV 每行记录一对输入输出。
- 运行 `npm run wb -- stream stream --fault` 可以观察反压错误，预期退出 1。`errors` 中第一次 `hold` 违例发生在 75 ns，取样点是 74 ns。
- 捕获不完整、时钟不确定、流量为空等情况可能得到 `inconclusive`。详细范围见[数据流实验](stream.md)。

## 时序规则

```sh
npm run wb -- properties stream
npm run wb -- properties fifo --out .local/first
npm run wb -- properties fifo .local/first/properties.json --out .local/recheck
npm run wb -- properties .local/sim/stream/trace.vcd rules.txt
```

自动规则依据 `tb` 下的信号接口选择。只有明确识别为单一的 `stream` 或 `fifo` 接口才使用预设。其他波形请提供 UTF-8 规则文本或从工作台导出的 JSON。下列 `rules.txt` 用于前面的数据流示例。

```text
clock tb.clk posedge before
disable tb.rst=1
Keep valid: if tb.m_valid=1 & tb.m_ready=0 -> 1 expect tb.m_valid=1
Keep data: if tb.m_valid=1 & tb.m_ready=0 -> 1 stable tb.m_data
```

`properties.json` 包含 `version: 1` 和 `source`，可以再次作为规则文件，也可导入网页。命令每次都对当前波形重算结果。`rules[].events` 提供触发时刻、响应时刻与证据。没有覆盖的规则、还有待观察的响应或含未知值的结果不会被判成通过。详见[规则语法](properties.md)。

## 组合逻辑路径

```sh
npm run wb -- paths pwm --out .local/levels
npm run wb -- paths .local/projects/stream.zip
```

命令只综合工程的 RTL 和数据文件。Yosys 在独立 Worker 中运行，整体限时 60 秒。`depth` 为完整结果的最长层数，单位是通用门级数。没有器件时延模型，不能推算纳秒或最高频率。遇到组合环、未映射存储器等限制时先查看 `warnings`。`partial` 的 `knownDepth` 只覆盖可解析的终点。详见[路径报告字段](paths.md)。

## 缩减失败输入

```sh
npm run wb -- reduce stream --fault --out .local/reduced
npm run wb -- stream .local/reduced/reduced.zip
```

第一条命令反复运行 Icarus，将故障示例的 11 个反压周期缩减到 `kept = [4]`。第二条重新仿真缩减工程，预期仍在 75 ns 检出保持错误，退出 1。缩减成功表示找到了能复现同一错误、再删除任一保留项都无法复现的输入集合。它不保证全局最小，也不表示故障已修复。

普通工程需通过 `wb_stim.vh` 使用时间线激励，且存在可复现的波形断言失败。默认选取时间最早的有效失败，或者按以下方式指定。

```sh
npm run wb -- reduce project.zip --check 1 --budget 64 --timeout 60000 --out .local/case
```

| 参数          | 说明                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| `--check N`   | 从 **1** 开始的波形断言序号。报告的 `checkIndex` 从 0 开始。内置数据流缩减固定追踪保持错误，不接受此参数。 |
| `--budget N`  | 1–256 次试验，含基线，默认 64。                                                                            |
| `--timeout N` | 整体时限 1–300000 毫秒，默认 60000。                                                                       |

`target` 描述目标错误，`trials` 记录每次尝试，`proof` 记录单项删除验证。预算或时限耗尽时，如果已经复现目标，仍可导出当前候选。此时 `minimal` 为 `false`。`reduced.zip` 是可导入工作台的工程，包含缩减记录。仅为原版或故障版内置数据流测试台提供反压周期缩减。

## 原有命令和文件限制

| 命令                                                        | 用途                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `list`                                                      | 列出内置工程 ID。                                                                                                                     |
| `run <lab 或工程.zip> [--synth] [--out 目录]`               | 仿真、检查波形断言和向量，可附加综合。用 `--all` 替代工程名可遍历全部示例。结果位于输出目录的工程 ID 子目录，外部工程使用 `project`。 |
| `export <lab> --out 目录`                                   | 将内置示例导出为工程 ZIP。                                                                                                            |
| `prove <lab 或工程.zip> <参考模块> <待测模块> [--out 目录]` | [组合逻辑等价验证](formal.md)。                                                                                                       |
| `replay <review.zip> [--out 目录]`                          | 检查并重跑[复现包](review.md)。                                                                                                       |

普通工程 ZIP 最大 4 MiB，解压源码合计最大 2 MiB，最多 64 个文件。VCD 最大 32 MiB，规则文件最大 16 MiB，规则正文最多 32,768 个字符。外部工程会运行或综合其中的代码，请先审阅文件。需单独分析归档波形时，可提取 `trace.vcd` 再调用 `stream` 或 `properties`。

## English

Use Node.js 24, run `npm ci` in the repository root and try the first command block. Use `npm run --silent wb --` followed by the command for JSON-only standard output. The four analysis commands accept `--out directory` to write a matching JSON report and any extra artifacts. Use a fresh directory for each CI run.

- `stream` takes a lab, project ZIP or VCD and writes `stream.json` and `stream.csv`. It samples the `tb.s_*` and `tb.m_*` ready/valid interfaces one integer tick before rising edges. Retain `timescale` when interpreting evidence. A detected violation exits 1, an inconclusive run exits 2.
- `properties` takes the same inputs and an optional UTF-8 rules file or exported JSON. The stream and FIFO interfaces have built-in rules. Other traces require explicit rules. The emitted `properties.json` can be reused as input. A failed rule exits 1. Unknown, pending or uncovered checks exit 2.
- `paths` takes a lab or project ZIP. A 60-second worker runs Yosys. Only complete results exit 0. A partial or unavailable result exits 2. Depth counts generic gate levels, with no physical timing estimate.
- `reduce` takes a project using the generated stimulus include or the stock stream fixture. Select a trace check with one-based `--check N`. Defaults are `--budget 64` and `--timeout 60000` milliseconds. Exit 0 means one-deletion minimality was demonstrated. No target failure exits 1, unresolved or limited runs exit 2. A reproduced candidate can still be exported as `reduced.zip` when `minimal` is false. Check `reduction.json` before relying on a candidate.

Use `--fault` only with the built-in stream lab. The faulty capture should fail stream and property checks. Reducing that failure is expected to succeed. A command unable to produce an analysis report exits 2 and prints a diagnostic to standard error. Review outside projects before executing their HDL. Input limits are 4 MiB for project ZIPs, 32 MiB for VCD and 16 MiB for rule files, with up to 32,768 characters of rule source.
