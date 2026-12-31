# 组合逻辑等价验证 · Combinational equivalence

[在工作台打开饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv) · [English](#english)

假设一条数据通道只有 8 位，最大值就是 255。如果两个输入相加得到 256，直接保留低 8 位会得到 0。这个实验希望结果停在 255，同时把 `clipped` 置为 1。

## 先找一个仿真漏掉的错误

1. 打开示例，进入「验证」。四个采样点的和分别是 42、255、257、270，所以四项波形断言都通过了。
2. 在「组合逻辑等价验证」中，选择参考模块 `sat_ref` 和待测模块 `sat_add`，点击「验证等价性」。验证读取工程里的 RTL，和当前波形、激励、仿真是否成功无关。
3. 查看反例。例如 `sw = 248`、`key = 8` 时，和恰为 256。求解器也可能给出别的输入对。可以在结果区切换无符号十进制、十六进制和二进制，或下载 JSON。
4. 点击「复现反例」。这会替换 0 ns 的 SW 和 KEY 激励，保留后续激励，重新运行 Icarus 仿真并跳到 10 ns。此时 `tb.mismatch` 应为 1，波形断言从 4/4 变成 3/4。可在设计页撤销激励。
5. 在设计页打开 `sat_add.v`，修改比较条件，返回验证页重新求解。

一键复现适用于示例的 `sat_ref` → `sat_add` 比较。若修改了测试平台或端口映射，或 0 ns 之后到 10 ns（含）之间还有激励，复现按钮会隐藏。此时可按反例输入手动设置测试平台并检查采样时刻。

| 当和为 256 | `sat_ref` | 修复前的 `sat_add` |
| ---------- | --------: | -----------------: |
| `led`      |       255 |                  0 |
| `clipped`  |         1 |                  0 |

修复时只需要把 `>` 改成 `>=`。

```verilog
assign clipped = sum >= 9'd256;
```

参考模块检查第九位 `sum[8]`。待测模块直接和 256 比较。修复后这两种写法对全部 4096 种二值输入产生相同的 9 位输出。验证结果属于运行时选定的两份设计，修改源码或切换模块后需要重新验证。请在离开验证页前导出需要保留的反例。

## 如何解读结论

WaveBoard 分别按默认参数展开两个模块，检查连接和组合单元，再用 Yosys `miter -equiv -make_outputs` 让两边共享同一组输入。只要有一个同名输出位不同，比较电路的 `trigger` 就为 1。SAT 求解器寻找让它为 1 的二值输入。

| 结果           | 含义                                                       | CLI 退出码 |
| -------------- | ---------------------------------------------------------- | ---------: |
| `equivalent`   | 求解器证明所有 0/1 输入下 `trigger` 均为 0。               |          0 |
| `different`    | 找到完整反例，至少有一个输出位不同。                       |          1 |
| `inconclusive` | 无法取得明确结论。请看提示，检查端口、设计类型或时间限制。 |          2 |

这一结论只适用于当前两份 **Yosys 展开的无延时组合网表**。两个模块可能共享同一个错误，参考实现仍需独立检查。证明不涉及四态仿真、延时、毛刺、上电行为、时序收敛或真实板卡。不要依赖仿真专用语法、综合器忽略的构造或不同的预处理分支。

- 选择两个不同的 RTL 模块，端口的名称、方向、位宽、下标顺序、起始下标和有符号属性须一致。声明顺序可以不同。每位输入独立取 0 或 1。测试平台不参与证明。
- 支持常见位运算、加减乘、比较、移位和二选一。只接受明确支持的单元。寄存器、锁存器、存储器、双向端口、黑盒、组合环、多驱动、未驱动连接、X/Z 常量连接及不支持的单元都会使证明无法继续。除法、取余、部分动态选位和综合成 `$pmux` 的 `case` 也会被拒绝。
- 每个顶层最多有 64 个端口，输入和输出各 1 到 256 位，最多 8192 个逻辑单元。内部单条连接最多 2048 位，单份网表上限 8 MiB。源文件合计最多 100 个、2 MiB。
- SAT 单次求解限制为 15 秒。页面和 CLI 的 Worker 最多运行 45 秒，包含引擎加载及展开。取消或超时不会产生等价结论。

## CLI 与 TypeScript API

使用项目源码和已安装的依赖执行下列命令。未修复的示例会返回退出码 1。把修改后的工程导出为 ZIP 即可在 CLI 验证自己的修复。

```sh
npm run wb -- prove equiv sat_ref sat_add --out .local/proof
npm run wb -- prove project.zip sat_ref sat_add --out .local/proof
```

查看 `.local/proof/proof.json`。出现反例时，`witness.inputs`、`witness.reference` 和 `witness.candidate` 以端口名为键，值为保留位宽的二进制字符串，最高有效位在左侧。单元测试可以直接调用同一引擎。

```ts
import { prove } from './src/formal/engine.ts'
import { formalLab } from './src/formal/index.ts'
import { inputFiles } from './src/studio/project.ts'

const proof = await prove(inputFiles(formalLab.design, true), 'sat_ref', 'sat_add')
console.log(proof.status, proof.witness)
```

直接调用 `prove` 时保留 SAT 内部限时。若需要 45 秒的整体限制，请像工作台或 CLI 那样在独立 Worker 内调用，到期终止 Worker。

## English

**Replay witness** replaces SW and KEY at 0 ns, preserves later events, reruns Icarus and jumps to the first 10 ns sample. The original design then fails one of four checks. The shortcut requires the original testbench and port mapping with no intervening stimulus up to and including 10 ns.

Open the [saturating adder lab](https://clarkclive.github.io/WaveBoard/?lab=equiv), choose **Verify**, then compare `sat_ref` with `sat_add`. The four trace checks cover sums of 42, 255, 257 and 270. They miss 256. For any counterexample whose inputs sum to 256, the faulty design returns 0 with `clipped=0`. The reference returns 255 with `clipped=1`. Change `sum > 9'd256` to `sum >= 9'd256` in `sat_add.v` and rerun. The repaired design matches the reference for all 4096 binary assignments. Export a JSON report before leaving the panel if you want to keep the witness.

The proof compares two untimed, default-parameter combinational netlists elaborated by Yosys. Inputs are independent binary bits. Port names, widths, directions, index ranges and signedness must match. The result covers neither four-state simulation nor timing or physical hardware. The reference itself can contain bugs.

Registers, latches, memories, black boxes, inouts, X/Z connections, invalid drivers and unsupported cells yield no proof. Conservative exclusions include division, remainders, variable selects and parallel multiplexers. Each top accepts 1–256 input bits, 1–256 output bits, up to 64 ports and 8,192 cells. SAT has a 15-second solver limit and the UI and CLI terminate the worker after 45 seconds.

Run `npm run wb -- prove equiv sat_ref sat_add --out .local/proof` or replace `equiv` with a project ZIP. The CLI writes `proof.json` in the output directory. Exit codes are 0 for equivalent, 1 for a counterexample and 2 for inconclusive. Witness values are full-width binary strings with the most significant bit first.
