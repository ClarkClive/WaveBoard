<p align="center"><img src="public/waveboard.svg" width="58" alt="" /></p>
<h1 align="center">WaveBoard</h1>
<p align="center">在浏览器里写 Verilog、运行仿真、读懂波形，追到电路里的每一拍。</p>
<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/"><strong>打开开发工作台</strong></a> ·
  <a href="docs/labs.md">十个实验</a> ·
  <a href="https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip">下载离线版</a> ·
  <a href="docs/README.en.md">English</a>
</p>
<p align="center"><a href="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml"><img alt="测试与部署" src="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml/badge.svg"></a></p>

[![环形计数器的代码、交互输入、开发板和波形](docs/studio.png)](https://clarkclive.github.io/WaveBoard/?lab=orbit)

WaveBoard 把代码编辑器、Icarus Verilog、虚拟开发板、波形分析和 Yosys 逻辑综合放进同一个工程。编译、仿真、协议解码和综合都在本机完成。在线版首次使用时下载相应工具，无需登录或上传 HDL 文件。

## 第一次调试只需改一个开关

1. 打开[双向环形计数器](https://clarkclive.github.io/WaveBoard/?lab=orbit)，等底部出现 **6/6**。进入「验证」，点击 **固定当前波形**。
2. 回到「设计」，单击波形工具栏的绿色时间，输入 `0` 并回车。点开发板最右边的 **SW0**。输入由 `35` 变成 `34`，仿真自动重跑。
3. 打开「验证」，在「差异定位」里点 `tb.led`。游标落在 **5 ns**。拨码开关在 0 ns 就变了，LED 要等第一个时钟上升沿才会变。
4. 回到「设计」，点时间线左侧的 **撤销激励**，六项检查重新通过。

## 实验库

每个链接会建立独立副本。实验都包含可编辑的设计、测试平台和自动检查。[实验手册](docs/labs.md)给出了每个改动的预期读数和时间点。

| 实验 | 可以观察什么 | 实验 | 可以观察什么 |
| --- | --- | --- | --- |
| [环形计数器](https://clarkclive.github.io/WaveBoard/?lab=orbit) | 同步复位、反向与暂停 | [UART](https://clarkclive.github.io/WaveBoard/?lab=uart) | 从 `tx` 解出 `A5` 和 `3C` |
| [PWM 调光](https://clarkclive.github.io/WaveBoard/?lab=pwm) | 相位与占空比 | [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) | 同时读写、满和空 |
| [四位 ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) | 组合逻辑、批量测试 | [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) | 双向收发与采样边沿 |
| [路口状态机](https://clarkclive.github.io/WaveBoard/?lab=fsm) | 按键请求与状态跳转 | [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c) | 地址 `0x50` 的 ACK 与 NACK |
| [八位 CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu) | 修改汇编、追踪 43 条指令 | [灯塔与帆船](https://clarkclive.github.io/WaveBoard/?lab=video) | 由 RGB444 和同步信号重建三帧画面 |

[![VGA 实验第二帧，灯塔、夜空和航行中的帆船](docs/harbor.png)](https://clarkclive.github.io/WaveBoard/?lab=video)

## 从代码到硬件工程

| 工作区 | 操作与产物 |
| --- | --- |
| 设计 | 多文件编辑、模块大纲、生成测试平台、编译诊断跳转。用开关和按键向时间线写入绝对时刻的激励，重新运行 Icarus。 |
| 波形 | 层级信号树、独立进制、边沿与数值搜索、X/Z 检查、书签、周期和时间差测量、引脚映射。可导入已有 VCD。 |
| 验证 | 检查定点值、稳定区间、变化次数和未知态。固定一份基线，比较每个信号的首次差异。批量测试最多 64 组独立输入，可筛选并复现失败项。 |
| 协议 | 解码 UART、SPI、七位地址 I²C。按数据和异常筛选，点击记录返回波形，导出 CSV。 |
| 综合 | Yosys 生成分层 RTL 网表。浏览模块、单元和连接，追溯源码，下载 JSON。 |
| 硬件 | 读取 QSF 中的引脚位置或导入 CSV，检查重复分配，预览并导出包含 RTL、QPF、QSF 和可选 SDC 的 Quartus 工程。 |

| [调试 CPU](docs/labs.md#lab05) | [检查综合结果](docs/workflow.md#synthesis) |
| --- | --- |
| [![汇编、ROM 与执行轨迹](docs/cpu.png)](docs/cpu.png) | [![Yosys 生成的网表](docs/synthesis.png)](docs/synthesis.png) |

## 选择一种运行方式

- **在线**　[打开工作台](https://clarkclive.github.io/WaveBoard/)。工程自动保存在当前浏览器的 IndexedDB。通过「实验库 → 导出当前工程」备份 ZIP，换设备或换地址后重新导入。
- **完整离线版**　下载 [WaveBoard-Studio.zip](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip)，解压后使用 Node.js 24 运行 `node start.mjs`，访问 `http://127.0.0.1:4178/`。无需下载 npm 依赖。
- **只看波形**　[打开独立查看器](https://clarkclive.github.io/WaveBoard/?view=scope)，或另存 [WaveBoard.html](https://clarkclive.github.io/WaveBoard/WaveBoard.html) 后双击，离线回放自己的 VCD 或[四个预录示例](docs/examples.md)。

从源码启动需要 Git 和 Node.js 24。

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

## 用命令行做回归

```sh
npm run wb -- list
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
```

最后一条命令也可读取浏览器导出的工程。结果写到 `.local/reports/project/`，包括 `trace.vcd`、`report.json`、`netlist.json` 和日志。检查失败时退出码为非零，适合放进 CI。

## 范围与限制

- 仿真使用 Icarus 的 `-g2012` 模式。SystemVerilog 语法支持取决于所用工具。测试平台生成器和引脚识别适用于位宽明确的 ANSI 风格端口。
- 单个工程最多 64 个源码及数据文件，合计 2 MiB。单份 VCD 上限 32 MiB。大型仿真仍可能耗尽内存，请只运行已审阅的设计。
- Yosys 统计的是通用 RTL 单元。具体 FPGA 的资源、布局布线、时序收敛和烧录需要厂商工具。导出草稿前后都要按原理图核对器件、引脚、时钟和 I/O 标准。

[工程格式、批量验证与开发说明](docs/workflow.md) · [实验手册](docs/labs.md) · [工具链源码与许可](docs/third-party.md)

WaveBoard 原创代码采用 [MIT](LICENSE) 许可。打包的仿真器、综合器和其他组件分别保留上游许可证。
