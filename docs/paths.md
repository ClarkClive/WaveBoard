# 组合逻辑路径 · Logic paths

[打开 PWM 路径实验](https://clarkclive.github.io/WaveBoard/?lab=pwm&tool=paths) · [English](#english)

## 从一条路径读懂电路

1. 打开 PWM 工程，进入「路径」，点击「分析路径」。工具对当前 RTL 做一次 Yosys 综合，不依赖仿真波形或测试平台。
2. 搜索 `led[0]` 并选择对应终点。图中从左到右依次是起点、各级通用门、输出端。点击某一级，或用左右按钮移动。若有文件名和行号，点击即可打开对应源码。
3. 观察比较表达式生成了哪些门。一个 Verilog 运算符可能对应多层门，多级门也可能指向同一行。没有可定位的源码时，界面会说明。
4. 切换到「扇出热点」，搜索 `clk`。时钟能同时驱动多个触发器。即使扇出较高，时钟引脚也不作为数据路径终点。
5. 表头支持切换排序。下载 JSON 可以保存当前分析的全部节点、前驱关系、终点与警告，下载内容不受界面搜索或分页限制。

**层数不等于纳秒。** 它描述通用门网表的连接结构。这里没有选定 FPGA 的查找表结构、布局、布线、时钟约束或器件延迟。不能据此推算最高频率、时序裕量或板卡是否满足要求。

## 计算规则

| 项目   | 含义                                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------------------- |
| 起点   | 顶层输入位或触发器 Q，初始深度为 0。                                                                            |
| 终点   | 顶层输出位或触发器 D。触发器内部没有从 D 到 Q 的组合边。                                                        |
| 组合门 | 已识别的单比特通用门各计 1 层，输入依赖包含多路选择器的选择引脚。                                               |
| 连线   | 按 Yosys 位编号连接。别名、总线拆分与直连不增加层数。                                                           |
| 扇出   | 一个网络位连接的负载引脚数，包含顶层输出、时钟、复位和使能。控制端与顶层输出另列计数。常量不参加热点排序。      |
| 源码   | 只接受项目内、行号有效的 Yosys 源码位置。合并后的门可能只保留一处来源。`n42` 一类名称表示没有可用别名的网表位。 |

分析复用原理图的 RTL 网表。Yosys 展开层级（`flatten`），再通过 `techmap` 和 `opt` 映射与优化单比特通用门。分析器按拓扑顺序计算每个门的最大输入深度加一，为每个终点保留一条最深路径。并列时只显示其中一条。「从输入出发」「从 Q 出发」按保留下来的路径筛选。此过程不求解逻辑条件，结构上最长的路径未必能由某组输入激活。

例如 `assign w = a & b;`、`assign d = w ^ c;` 后接 `always @(posedge clk) q <= d;`，若映射结果保留 AND 和 XOR，则输入到 D 最长为两层。再接 `assign y = ~q;` 时，Q 到输出仅一层。这两段路径被触发器分开。

## 结果与限制

- `complete` 表示获得完整的受支持结构分析。`depth` 是最深路径的门数，直连时可以为 0。
- `partial` 表示存在警告或无法解析的部分。`depth` 为 `null`，`knownDepth` 只统计已解析的终点。
- `unavailable` 表示没有得到可解析的输入或 Q 至输出或 D 的路径。纯常量驱动的终点标为 `CONST`，没有对应的输入起点。
- 组合环及其下游、未知驱动、X/Z、锁存器、未映射的存储器等会限制分析。受影响的深度标为 `?`。双向或方向不明的引脚可能导致分析终止。综合优化可能消除原始 RTL 中的逻辑，结果只描述映射后的网表。
- 页面在独立 Worker 中运行，60 秒后停止。展开前会估算层级复制和宽运算的成本。映射后网表最多 20 MiB，最多 50,000 个信号节点、32,768 个终点、250,000 个单元引脚。超限可改选较小的顶层模块。

## TypeScript API

```ts
import { analyzePaths, backtrace } from '../src/paths/engine.ts'
import { inputFiles } from '../src/studio/project.ts'
import { core } from '../src/labs/core.ts'

const pwm = core.find((sample) => sample.id === 'pwm')!.design
const report = await analyzePaths(inputFiles(pwm, true), pwm.top)
const endpoint = report.endpoints[0]
if (endpoint && endpoint.depth !== null) {
  const chain = backtrace(report, endpoint.node)
  console.log(
    report.status,
    endpoint.name,
    chain.map((i) => report.nodes[i].name),
  )
}
```

`waveboard/paths/1` 的 `endpoints` 按层数降序排列。`endpoint.node`、`node.start` 和 `node.previous` 都是 `nodes` 数组中从 0 开始的索引。`node.bit` 是网表位编号或常量。`backtrace` 依次返回起点至驱动端的索引，终点信息由 `endpoint` 提供。直接调用 API 时请自行设置外层超时，并处理综合失败或规模超限抛出的错误。

## English

Open **Paths** and select **Analyze paths**. The tool uses the current synthesizable project files. Yosys flattens the RTL hierarchy, maps logic into generic bit gates and optimizes the resulting netlist. Select an endpoint, then click a stage to see its signal, fanout and project source location when available. Search the fanout table for `clk` to inspect register control loads. JSON export includes all results, even when the view is filtered.

Top inputs and flip-flop Q pins start at depth zero. Each supported generic gate adds one level. Wires and aliases add none. Paths end at outputs or D pins. Each endpoint retains one deepest structural path, including one representative in a tie. Source filters apply to those retained paths. Fanout counts load pins per bit, including top outputs and control pins.

Levels measure connectivity only. They do not predict physical delay, slack, operating frequency or whether a path can be sensitized. The analysis covers the mapped netlist, which may differ from the original RTL after optimization. Check device timing in the vendor tools.

`complete` supplies `depth`. A `partial` result exposes only `knownDepth` for resolved paths. `unavailable` means no eligible path was resolved. Constants have no launch point. Combinational loops and their dependents, latches, unmapped memories and unknown drivers can make paths unresolved. The page applies a 60-second worker timeout and rejects excessive expansion or unsupported connectivity. The API above uses zero-based node indices and requires a caller-managed timeout.
