<p align="center"><img src="public/waveboard.svg" width="56" alt="" /></p>
<h1 align="center">WaveBoard</h1>
<p align="center">在浏览器里写 Verilog，点亮一座灯塔，编一段节奏，或找出一个漏测的进位。</p>
<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/"><strong>在线体验</strong></a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=studio">直接进入工作台</a> ·
  <a href="docs/labs.md">实验手册</a> ·
  <a href="https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip">下载离线版</a> ·
  <a href="docs/README.en.md">English</a>
</p>
<p align="center"><a href="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml"><img alt="测试与部署" src="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml/badge.svg"></a></p>

[![探索页上的灯塔实验与精选电路](docs/explore.png)](https://clarkclive.github.io/WaveBoard/)

WaveBoard 是一套开源 FPGA 实验工作台。浏览器在本机运行 Icarus Verilog 和 Yosys，提供多文件编辑、激励、仿真、协议分析、逻辑综合与组合电路等价验证。无需登录。工程、快照和通关进度保存在当前浏览器中。

## 从一个像素开始

[打开海湾](https://clarkclive.github.io/WaveBoard/)，切换 **KEY0**，再点一下光束中的像素。点击 **进入电路**。工作台会把开关状态写入测试平台，重新仿真，并把波形游标放到这个像素对应的时钟沿。

探索页的 12 帧预览来自 4 组输入的真实仿真。构建检查会重新采集每组的 3 帧画面，逐像素比对 RGB 与波形，还会检查同步和 LED 读数。[生成脚本](scripts/capture.ts) · [Verilog 源码](src/labs/video.ts)

## 选一个感兴趣的实验

| 想试什么 | 动手做 |
| --- | --- |
| [Pulse 音序器](https://clarkclive.github.io/WaveBoard/?lab=pulse) | 点亮底鼓第二格，写入 ROM。听一听节拍，再去 65 ns 核对 LED。可以导出 WAV 或分享乐谱。[教程](docs/pulse.md) |
| [迷你 CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu&focus=feature) | 看一段 7 字节程序怎样经过 43 条指令算出 55。改写汇编，回放寄存器变化。[教程](docs/labs.md#lab05) |
| [失踪的进位](https://clarkclive.github.io/WaveBoard/?challenge=carry) | 从 60 ns 的第一个错误出发，修改位宽，重新判题。还有时序、流水线和有符号数等[六道挑战](docs/challenges.md)。 |
| [饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature) | 四个采样点都通过了。能找到一个让电路算错的输入吗？[验证流程](docs/formal.md) |

[![六轨音序器，触发来自实际仿真，音色由浏览器合成](docs/pulse.png)](https://clarkclive.github.io/WaveBoard/?lab=pulse)

## 四项检查全过，仍有一个边界错误

1. 打开[饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature)，四次采样分别覆盖和为 42、255、257、270 的情况。它们都通过了。
2. 点击 **验证等价性**。Yosys 的 SAT 求解器会给出一组反例。例如 `248 + 8 = 256`，参考电路输出 255，待测电路却截成了 0。
3. 点击 **复现反例**。Icarus 重新运行，10 ns 处的波形检查失败，结果变成 **3/4**。
4. 在 `sat_add.v` 中把 `sum > 9'd256` 改成 `sum >= 9'd256`，重新仿真并再次验证。在这里的二值组合逻辑模型下，两个电路对全部 4096 种输入均等价。

[![SAT 反例与仿真检查并排显示](docs/formal.png)](docs/formal.md)

等价性结论针对 Yosys 展开的无延时组合网表。遇到时序单元、不支持的逻辑、端口不匹配或超时，工作台会报告无法判定。排错题的通过状态仅代表给定测试覆盖的行为。

## 自己写一个工程

[![设计工作台里的代码、虚拟开发板与波形](docs/studio.png)](https://clarkclive.github.io/WaveBoard/?lab=orbit)

按 **Ctrl / ⌘ + K** 搜索文件、操作或实验。使用 **Ctrl / ⌘ + Enter** 运行仿真。

| 工作区 | 可以完成的事 |
| --- | --- |
| 设计 | 导入 HDL、创建多文件工程、生成测试平台、跳转编译诊断。拨动开关或按键，按游标时间写入输入事件。 |
| 波形 | 浏览层级、逐通道设置进制、搜索边沿和 X/Z、添加书签、测量周期、映射引脚、查看 VGA。 |
| 验证 | 定点值和区间断言、首次差异定位、最多 64 组独立输入、失败复现、组合逻辑等价验证。 |
| 协议 | 解码 UART、SPI 和七位地址 I²C，筛选帧，点击记录跳到波形，导出 CSV。 |
| 综合 | 浏览 Yosys 分层网表，查看单元、连接和源代码位置，下载 JSON。[查看原理图](docs/synthesis.png) |
| 硬件 | 导入字面 QSF 引脚位置或 CSV，检查重复分配，导出包含设计、QPF、QSF 和可选 SDC 的 Quartus 工程。 |

**保存与复查**　[命名快照](docs/revisions.md)支持逐行比较，恢复时创建独立副本。多标签页写入同一个工程时会检查版本冲突。通过[复现包](docs/review.md)导出源码、波形、日志、断言结果、可打印报告和校验清单。接收者可以核对记录并独立重跑。分享前请检查归档中的全部文件。

**更多实验**　[环形计数器](https://clarkclive.github.io/WaveBoard/?lab=orbit) · [PWM](https://clarkclive.github.io/WaveBoard/?lab=pwm) · [ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) · [路口状态机](https://clarkclive.github.io/WaveBoard/?lab=fsm) · [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) · [UART](https://clarkclive.github.io/WaveBoard/?lab=uart) · [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) · [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c) · [VGA](https://clarkclive.github.io/WaveBoard/?lab=video)

## 安装与离线使用

- [在线版](https://clarkclive.github.io/WaveBoard/)按需下载工具。浏览器、端口和站点之间的工程独立，迁移前请导出工程 ZIP。
- [完整离线版](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip)解压后使用 Node.js 24 运行 `node start.mjs`，访问 `http://127.0.0.1:4178/`。无需 npm 安装。离线版的灯塔和乐谱链接在本地生成，收件人联网后可在公开站点打开。
- [独立 VCD 查看器](https://clarkclive.github.io/WaveBoard/?view=scope)也有[单文件离线版](https://clarkclive.github.io/WaveBoard/WaveBoard.html)，另存后双击即可回放波形和[四个预录示例](docs/examples.md)。

从源码开发需要 Git 和 Node.js 24。

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

## 命令行与持续集成

```sh
npm run wb -- list
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
```

`run` 可读取浏览器导出的工程。仿真、断言、测试向量或综合失败会返回非零退出码。另有两个适合独立核对的命令。

```sh
npm run wb -- prove equiv sat_ref sat_add --out .local/proof
npm run wb -- replay review.zip --out .local/replay
```

第一条命令使用故意带缺陷的示例，预期得到 `different` 和退出码 1。第二条读取你导出的复现包。请先审阅收到的工程。包内哈希只检查文件一致性，无法验证发送者身份。

[GitHub Actions](.github/workflows/pages.yml)会运行单元与集成测试、重新采集首页画面、仿真并综合十二个实验、构建离线包，然后进行浏览器测试。详见[开发说明](docs/workflow.md)、[参与贡献](CONTRIBUTING.md)与[版本记录](CHANGELOG.md)。

## 适用范围

工程上限为 64 个源码及数据文件、合计 2 MiB，单份 VCD 上限为 32 MiB。大型作业仍可能耗尽内存。仿真使用 Icarus `-g2012`，SystemVerilog 语法支持取决于工具。自动生成测试平台和引脚识别适合位宽明确的 ANSI 端口。

Yosys 显示通用 RTL 单元。具体 FPGA 的资源、布局布线、时序与烧录需要厂商工具。上板前请按实际原理图核对型号、引脚、电气标准、时钟与复位。

WaveBoard 原创代码采用 [MIT](LICENSE)。打包的工具链和其他组件保留各自的[许可证与对应源码](docs/third-party.md)。
