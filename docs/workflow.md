# 在 WaveBoard 里运行自己的工程

[工作台](https://clarkclive.github.io/WaveBoard/?view=studio) · [工程库](https://clarkclive.github.io/WaveBoard/?view=library) · [实验手册](labs.md) · [返回首页](../README.md)

[首页](https://clarkclive.github.io/WaveBoard/?view=home)可选专业工作台或电路游乐场。左上角的 WaveBoard 标志会回到选择页。进入专业工作台后，首次使用会自动运行 [AXI4-Stream 流水线](https://clarkclive.github.io/WaveBoard/?lab=stream)，再次访问会打开上次的工程。点击工程名或从「…」菜单查看[我的工程](https://clarkclive.github.io/WaveBoard/?view=projects)。按 **Ctrl / ⌘ + K** 可搜索文件、实验和操作。按 **Ctrl / ⌘ + Shift + F** 查找当前工程的源码和测试台内容，支持区分大小写、完整标识符和文件类型筛选。多窗口修改同一工程时，如果另一窗口先保存，当前窗口会提示另存副本。保留冲突副本后再离开页面。

[版本快照](revisions.md) · [排错挑战](challenges.md) · [音乐工作站](pulse.md) · [组合逻辑等价验证](formal.md) · [复现与报告](review.md)

## 导入与编译

1. 点击工作台顶部的工程名，选「导入 ZIP 或 HDL」。整包导入保留子目录。多选源码只使用文件名，适合单层目录。
2. 核对文件的类型。RTL 是设计，TB 是测试平台，辅助文件放头文件或初始化数据。例如 `top.v`、`tb.v` 和 `program.hex`。用项目相对路径引用数据。
3. 打开齿轮图标对应的「工程配置」。综合顶层填写设计模块名，例如 `top`。仿真顶层填写测试平台模块名，例如 `tb`。这里填模块名，省略文件扩展名。
4. 若只有设计文件，点击文件区的魔棒按钮，生成一个测试平台。生成器识别常见的时钟、复位命名和固定宽度端口。请检查时钟周期、复位极性以及需要添加的激励。参数位宽、接口和非 ANSI 端口建议手写测试平台。
5. 点击「编译检查」或用 **Ctrl / ⌘ + Enter** 仿真。控制台里的文件和行号能跳到代码。没有波形时，先确认测试平台执行了 `$dumpfile`、`$dumpvars` 和 `$finish`。

下面的例子可在「新建工程」中替换同名文件。

```verilog
// top.v
`timescale 1ns/1ns
module top(
  input wire clk,
  input wire [7:0] sw,
  input wire [3:0] key,
  output reg [7:0] led
);
  always @(posedge clk)
    if (!key[0]) led <= sw;
endmodule
```

```verilog
// tb.v
`timescale 1ns/1ns
module tb;
  reg clk = 0;
  reg [7:0] sw;
  reg [3:0] key;
  wire [7:0] led;
  top dut(.clk(clk), .sw(sw), .key(key), .led(led));
  always #5 clk = ~clk;
  `include "wb_stim.vh"
  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    #120;
    $finish;
  end
endmodule
```

这里 Verilog 指令开头的符号是反引号。`wb_stim.vh` 由工作台生成。时间线默认初始化 `sw` 和 `key` 为零，再按事件赋值。不要用其他 `initial` 块同时驱动这两条总线。把采样时刻与输入事件错开，避免同一仿真时刻的竞争。

将 0 ns 的 SW 改为 `3C`，在 12 ns 写入 `KEY=1`，22 ns 写入 `SW=A5`，32 ns 写入 `KEY=0`。应用后检查 `tb.led`。它应在 5 ns 锁存 `3C`，在按住 KEY0 期间保持不变，35 ns 更新为 `A5`。如果想保存本次实验的波形，点击运行栏里的 **VCD**。

## 怎样发现一次回归

点 **验证 → 回归测试** 可在不同种子下重复运行带自检的测试台。用[回归手册](regression.md)里的示例了解输入参数、逐例判定与单个种子的重放流程。需要检查一个时间点时，进入 **验证 → 波形与等价验证**。

[打开 ALU](https://clarkclive.github.io/WaveBoard/?lab=alu)，进入「验证」。批量测试使用相同的测试平台，每行从初始状态独立运行一次。设输入为 0 ns，采样为 10 ns，目标为 `tb.led`。

```text
C5,0,17
C5,1,7
C5,2,60
C5,3,0x09
21,2,8
FF,0
```

前两列是十六进制 SW 和 KEY。可省略的第三列是期望值，支持普通十进制、`0x`、`0b` 和通配位 `?`。前四行依次检查 12 与 5 相加、相减、相乘和异或。第五行故意写错了，2 × 1 得到 2。最后一行只记录采样值，不计通过或失败。

点击失败数筛选，再点「复现」。这会把该行输入写到当前工程时间线，保留其他时刻的激励，并在重跑后跳到 10 ns。「撤销激励」可恢复原输入。把第五行改为 `21,2,2` 再运行，应该得到 5 条通过和 1 条纯采样。

波形页支持[从源代码添加探针、框选活动区间和逐段对比历史运行](waveforms.md)。在当前工程内最多保留最近 6 次采集，较大的波形会更早释放。离开工程前，请先导出需要保留的 VCD 或复现包。

![定点和区间断言、波形对比与批量输入](verification.png)

### 检查规则

- VCD 的时间以文件的最小时间单位为一格。验证表单里的数值以格为单位。交互模板采用 1 ns。
- 定点值读取该时刻所有更新结束后的值。稳定、无未知态检查包含起点和终点。变化次数统计 `(起点, 终点]`。
- 固定基准后，再修改代码或开关。比较要求两个波形的时间单位相同，按信号完整标识对齐，并在共同区间找出各自第一处不同。X、Z 按位比较。
- 打开旧波形不会还原代码。历史与验证页临时固定的波形只在本次会话可用。跨会话比较请到 **设计 → 历史与基准** [另存一份基准](golden.md)。外部 VCD 可用当前工程的断言核对，开发板输入只读。
- 需要从长采集中找出一次事件时，可以在 **分析 → 时序触发器** [按时钟沿搜索](triggers.md)，再[导出波形片段](clip.md)。跨浏览器迁移整个工程时，点击工程名 → [备份与迁移](backup.md)。

### 定位跨时钟周期的故障

打开 [AXI4-Stream 事务页](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=stream)，选第 02 笔传输，再点「注入覆盖故障」。这次仿真仍传了 24 笔数据。要查清哪一笔被覆盖，可以依次查看三个页面。

| 页面 | 要找的证据 |
| --- | --- |
| [事务](stream.md) | 比较输入与输出。第 02 笔应为 `0xA102`，实际在 95 ns 传输了 `0xA103`。 |
| [时序断言](properties.md) | 查看 `M · DATA` 的首个失败。出口在 65 ns 被阻塞，75 ns 上升沿之前数据已被改写。 |
| [缩减](reducer.md) | 保留同一故障，逐步删除无关的反压周期。每次试验重新运行仿真，核对失败能否复现。 |

<a id="synthesis"></a>
## 综合与硬件约束

在「综合」中点击「运行综合」。Yosys 读取 RTL 和相关辅助文件，检查层级、展开过程、优化、收集存储器并输出 JSON。选取层级查看模块的直接单元，选中连接或单元查看属性。带有文件位置的单元可回跳源代码。一个综合后的寄存器单元可能代表多位数据。这里的统计无法预测特定器件上的逻辑元素占用和最高频率。

要追踪组合逻辑深度，打开 [PWM 路径实验](https://clarkclive.github.io/WaveBoard/?lab=pwm&tool=paths)，点击「分析路径」，搜索终点 `led[0]`。沿着各级门查看输入如何影响 LED。[逻辑路径分析](paths.md)统计通用网表中的门级数，实际延迟需要看目标器件布局布线后的时序报告。

在「硬件」中填写自己的器件型号。可以导入 `Signal,Location` CSV 或 QSF 文件里的字面引脚位置。导入不会执行 Tcl。按原理图逐项分配引脚，并单独选择硬件输入时钟和周期。50 MHz 的周期为 20 ns。板上时钟周期与测试平台的 `always #5` 可以不同。

导出的 ZIP 只包含设计与辅助文件、项目与约束、引脚清单和说明。端口识别不全或仍有空位时需确认草稿。解压，打开 QPF，检查引脚复用、器件系列、电压和约束，再用 Quartus 编译并检查报告。所有实验均以软件仿真为目标。初始值、仿真时钟频率、按键有效电平和显示接口都可能需要按实际电路调整。

## 工程文件与本地存储

WaveBoard 工程 ZIP 在根目录保存 `waveboard.json`，其中包括 `version: 2`、顶层、文件角色、输入事件、断言、可选批量测试 `suite`、器件和引脚。源文件以 UTF-8 保存。`wb_stim.vh` 是由时间线重新生成的文件。离线工作台和在线版的浏览器存储互相独立，切换前请导出工程。清空网站数据会移除本地工程。

```sh
npm run wb -- export --all --out .local/labs
npm run wb -- run .local/labs/alu.zip --out .local/results --synth
```

[命令行工具](cli.md)的 `run` 使用与网页相同的 Icarus、VCD 解析器、断言和可选向量测试。有 `--synth` 时运行 Yosys。工程上限为 64 个文件、源码和数据 2 MiB、压缩包 4 MiB、2048 条激励和 256 条检查。VCD 还受 10,000 个声明、单信号 4096 位、100 万次值更新等限制。输出限制在仿真完成后检查，无法约束运行时的内存峰值。

## 参与开发

| 目录 | 负责的部分 |
| --- | --- |
| [src/studio](../src/studio) | 工程管理、编辑器、生成器、时间线、检查与批量测试 |
| [src/simulator](../src/simulator) | Icarus WebAssembly 驱动、超时和诊断 |
| [src/analysis](../src/analysis) 与 [vcd.ts](../src/vcd.ts) | VCD 数字事件、信号检索和测量 |
| [src/labs](../src/labs) 与 [src/cpu](../src/cpu) | 十三个示例的目录、两遍汇编、反汇编与执行回放 |
| [src/stream](../src/stream)、[src/properties](../src/properties) 与 [src/reducer](../src/reducer) | 事务分析、时序断言和失败输入缩减 |
| [src/protocols](../src/protocols) | 三种总线解码器和导出器 |
| [src/synthesis](../src/synthesis)、[src/paths](../src/paths) 与 [src/hardware](../src/hardware) | Yosys、ELK 布图、逻辑路径分析、QSF 与 SDC |
| [scripts](../scripts) | 命令行、离线发行包、来源和许可声明 |

开发环境使用 Node.js 24。先执行 `npm ci`。浏览器测试默认使用 Playwright Chromium，也可以设置环境变量 `PW_CHANNEL=chrome` 使用现有 Chrome。

```sh
npm test
npm run capture -- --check
npm run wb -- run --all --synth
npm run build
npx playwright install chromium
npm run test:e2e
```

[部署工作流](../.github/workflows/pages.yml)在主分支发布前完成这些检查并收集对应的工具链源码。[第三方说明](third-party.md)列出了版本、上游源码、构建步骤和校验信息。
