<p align="center"><img src="public/waveboard.svg" width="56" alt="" /></p>
<h1 align="center">WaveBoard</h1>
<p align="center">一套浏览器里的 FPGA 工作台和电路游乐场。从点亮第一盏灯，到重放一次失败的仿真。</p>
<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?view=studio"><strong>专业工作台</strong></a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=learn"><strong>电路游乐场</strong></a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?lab=stream&amp;tool=trigger">试用时序触发器</a> ·
  <a href="docs/labs.md">实验手册</a> ·
  <a href="https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip">下载离线版</a> ·
  <a href="docs/README.en.md">English</a>
</p>
<p align="center"><a href="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml"><img alt="测试与部署" src="https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml/badge.svg"></a></p>

[![WaveBoard 6.0 的两个入口。左侧为专业工作台，右侧为电路游乐场](docs/workspaces.png)](https://clarkclive.github.io/WaveBoard/?view=home)

WaveBoard 在本机用 WebAssembly 运行 **Icarus Verilog** 和 **Yosys**。从多文件编辑、仿真到波形分析、逻辑综合与等价验证，都可以在同一个工程中完成。无需注册。第一次进入时选一个空间，点左上角标志随时切换。勾选「下次直接进入所选空间」可以跳过选择页。

## 第一次接触电路？

[八盏小灯](https://clarkclive.github.io/WaveBoard/?view=learn&game=bits)从凑出 5 开始。试着打开 4 和 1，再看开关组合怎么变成 `00000101`。接下来有 16 道电路关卡，可以从感兴趣的主题开始。

| 路线 | 关数 | 你要解决的问题 |
| --- | ---: | --- |
| [点亮灯塔](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon) | 6 | 传感器在夜里输出 0，怎样让灯亮起来？[试着连接逻辑门](docs/beacon.md)。 |
| [时钟快递](https://clarkclive.github.io/WaveBoard/?view=learn&game=courier) | 6 | 包裹在哪一拍到站？[跟着上升沿观察寄存器](docs/courier.md)。 |
| [萤火道口](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) | 4 | 列车来了，红灯亮了，栏杆却没动。[为道口设计状态机](docs/crossing.md)。 |

[![萤火道口，用状态表控制灯和栏杆，逐拍观察列车经过道口](docs/crossing.png)](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing)

三款游戏都会把操作转成 Verilog 和测试台，交给 Icarus 仿真。**萤火道口**会探索控制器和参考电路能共同到达的所有状态组合。即使画面里这趟列车顺利通过，仍有可能找到一段[让它出错的最短输入](docs/counterexample.png)。逐拍回放，修好后就能把电路带进专业工作台。

## 一次暂停，等了几拍？

[打开时序触发器](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger)，找出下游拉低 `m_ready` 后，发送端等了多久才完成握手。5 次等待中，只有 1 次超过 3 拍。选 **超时**，可以看到它从 235 ns 等到 265 ns，直到 **275 ns** 才握手。把窗口改成 4 拍，5 次都命中。这里的 3 拍是你设置的观察窗口，协议允许更长的等待。

[![按时钟沿扫描仿真波形，在事件列表与波形之间跳转](docs/trigger.png)](docs/triggers.md)

真正的问题是等待时数据被改写。选 **预设 → 反压后下一拍数据变化**，正常版命中 0 次。在设计页注入故障再返回，能找到 4 次，第一处从 65 ns 到 75 ns。可[保存查询条件](docs/triggers.md)，也可以[导出带游标和图注的时序图或一小段 VCD](docs/clip.md)，附在问题报告里。

## 修改 RTL 后，怎么复现上周的失败？

[打开回归测试](https://clarkclive.github.io/WaveBoard/?view=studio&tool=regression)，在 **PCM 示例 · 原版** 运行默认 16 个种子。遇到 −128 时，8 位绝对值需要饱和到 127。种子 5 在 **296 ns** 暴露了错误，实际输出 `0x80`，预期 `0x7F`。点进这一行可以重放同一份源码和输入，也可以导出工程 ZIP。

[![PCM 回归结果，种子 5、7、15 失败。可查看失败输入与重放入口](docs/regression.png)](docs/regression.md)

切换到修正版，保持参数再次运行，检查 **转通过 3**。自己的测试台也能接入[种子回归接口](docs/regression.md)。每个工程在本机保留最近 12 批记录，总量最多 16 MiB。全通过只代表本批输入通过。

想保留一份正常波形，在设计页点 **历史与基准**，给当前采集命名并保存。以后重新打开同一工程，运行新版，再点 **对比 → 首个差异**。每个工程可保存 [4 份基准](docs/golden.md)，合计 32 MiB。普通工程 ZIP 只带当前工程。

## 换电脑或转到离线版

点击工程名 → [备份与迁移](https://clarkclive.github.io/WaveBoard/?view=studio&panel=backup)，保存 `.wbbackup` 文件。它包含当前编辑内容、命名快照和基准波形。恢复时先检查清单，再打开独立副本，原工程保留。文件未加密，回归报告需另存。[迁移步骤与边界](docs/backup.md)。

[![工作台。左侧编辑 RTL，右侧检查传输，底部是同一次仿真的波形](docs/studio.png)](https://clarkclive.github.io/WaveBoard/?lab=stream)

## 进了 24 笔，出了 24 笔。为什么数据还是错了？

[打开 AXI4-Stream 两级流水线](https://clarkclive.github.io/WaveBoard/?lab=stream)，等仿真显示 **6/6**，点击右侧监视器底部的 **注入故障**。工作台会改动 `axis_pipe.v` 的一处写使能，重新编译并仿真。这时仍有 24 次输出握手、4 个包尾，但检查变成了 **5/6**。

| 时间 | 在哪里看 | 发生了什么 |
| --- | --- | --- |
| 45 ns | 分析 → 数据流事务 → 02 | 入口接收 `0xA102`。序号从 0 开始。 |
| 65 ns | 波形 → 选择故障前的运行 → 首个差异 | 下游尚未就绪。错误版提前用 `0xA103` 覆盖了出口寄存器。 |
| 75 ns | 验证 → 时序断言 → M · DATA | 按 74 ns 的沿前采样值判定，阻塞期间的数据已经改变。 |
| 95 ns | 分析 → 数据流事务 → 异常 | 下游恢复接收。错误数据完成握手，和入口记录不一致。 |

[![两次 Icarus 仿真的区间对比。输出数据有四段偏差，握手信号则保持一致](docs/compare.png)](docs/stream.md)

切到 **验证 → 缩减激励**，点 **开始缩减**。本例经过五次 Icarus 仿真，能把 11 个阻塞周期缩到 **1 个**。只保留 65 ns 的反压，仍会在 75 ns 检出相同的保持错误。删除这一项后错误消失。可导出带试验记录的工程 ZIP，或打开独立副本。回到原工程的设计页，恢复门控并再次仿真。

[![缩减器的五次试验与单项删除验证](docs/reduction.png)](docs/reducer.md)

逐项删除检验给出 `1-minimal` 保证，其他组合可能更小。若运行超时、结果不确定或预算耗尽，报告会标明状态。[读懂握手时序](docs/stream.md) · [断言语法](docs/properties.md) · [缩减策略](docs/reducer.md)

## 调试自己的设计

打开 **… → 代码阅读偏好**，调整纸张或深色背景、字号、行距和长行换行。编辑器右上角可切换[专注编辑](docs/paper.png)，按 **Esc** 退出。**Ctrl / ⌘ + Shift + F** 可以查找整个工程，筛选源文件或测试台，用方向键选中一行再按回车跳转。

用 **Ctrl / ⌘ + K** 查找文件、操作或实验，**Ctrl / ⌘ + Enter** 运行仿真。按住 **Alt** 点击源码中的信号名，或将光标放在名字上按 **Alt + Enter**。同名信号会列出完整层级，选定后可以加入监视列表。拖动分隔条调整面板，聚焦分隔条后也可以使用方向键调整、Home 复原。

| 分析工具 | 使用方法 |
| --- | --- |
| [事务](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=stream) | 从 VCD 还原单时钟、顺序传输的 ready/valid 数据流，检查 DATA 和 LAST，追踪阻塞、延迟、在途数量和包尾。[查看界面](docs/stream.png) |
| [波形对比](docs/waveforms.md) | 在活动概览中框选区间，搜索边沿、数值与 X/Z，测量周期。对比两次运行的可见信号，跳到首个或下一处差异。 |
| [时序断言](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=properties) | 选择沿前或沿后采样，检查稳定性、延迟窗口和覆盖情况。保留未触发、未决、未知和复位中止信息。[查看界面](docs/temporal.png) |
| [逻辑路径](https://clarkclive.github.io/WaveBoard/?lab=pwm&tool=paths) | 运行 Yosys，检查通用逻辑门层数和高扇出节点，沿路径回到源码。[分析方法](docs/paths.md) |
| 验证与协议 | 断言、最多 64 组独立输入、组合电路等价性、UART、SPI 和七位地址 I²C 解码。按帧跳到波形或导出 CSV。 |
| 综合与硬件 | 查看分层网表，检查 QSF 或 CSV 引脚分配，导出 Quartus 工程与可选 SDC。 |

[![Yosys 通用逻辑路径及源文件位置](docs/paths.png)](docs/paths.md)

**保存与复查**　[命名快照](docs/revisions.md)支持逐行比较，恢复时创建独立副本。多标签页写入时会检查版本冲突。[复现包](docs/review.md)可包含源码、波形、日志、断言结果、可打印报告和校验清单。分享前请检查所有文件。

## 四项检查全过，仍有一个边界错误

1. 打开[饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature)，四次采样分别覆盖和为 42、255、257、270 的情况。它们都通过了。
2. 点击 **验证等价性**。Yosys 的 SAT 求解器会给出一组反例。例如 `248 + 8 = 256`，参考电路输出 255，待测电路却截成了 0。
3. 点击 **复现反例**。Icarus 重新运行，10 ns 处的波形检查失败，结果变成 **3/4**。
4. 在 `sat_add.v` 中把 `sum > 9'd256` 改成 `sum >= 9'd256`，重新仿真并再次验证。在这里的二值组合逻辑模型下，两个电路对全部 4096 种输入均等价。

等价性结论针对 Yosys 展开的无延时组合网表。遇到时序单元、不支持的逻辑、端口不匹配或超时，工作台会报告无法判定。排错题的通过状态仅代表给定测试覆盖的行为。

## 13 个工程模板和 6 道排错题

[工程库](https://clarkclive.github.io/WaveBoard/?view=library)按用途和难度筛选。每个模板链接都会生成可编辑副本，刷新会恢复该副本。直接进入[工作台](https://clarkclive.github.io/WaveBoard/?view=studio)会尝试恢复上次使用的工程。

- **数据通路**　[AXI4-Stream](https://clarkclive.github.io/WaveBoard/?lab=stream) · [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) · [饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature)
- **通信接口**　[UART](https://clarkclive.github.io/WaveBoard/?lab=uart) · [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) · [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c)
- **计算与控制**　[微型 CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu&focus=feature) · [ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) · [PWM](https://clarkclive.github.io/WaveBoard/?lab=pwm) · [路口状态机](https://clarkclive.github.io/WaveBoard/?lab=fsm) · [环形计数器](https://clarkclive.github.io/WaveBoard/?lab=orbit)
- **音视频**　[VGA](https://clarkclive.github.io/WaveBoard/?lab=video) · [Pulse 音序器](https://clarkclive.github.io/WaveBoard/?lab=pulse) · [从屏幕像素反查时钟沿](https://clarkclive.github.io/WaveBoard/?view=explore)
- **排错挑战**　[失踪的进位](https://clarkclive.github.io/WaveBoard/?challenge=carry) · [全部挑战](docs/challenges.md)

## 安装与离线使用

- [在线版](https://clarkclive.github.io/WaveBoard/)按需下载工具。浏览器、端口和站点之间的工程独立，迁移前请[备份工程](docs/backup.md)。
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
npm run regress -- demo --fixed --out .local/pcm-check
npm run wb -- stream stream --out .local/stream
npm run wb -- properties fifo --out .local/properties
npm run wb -- paths pwm --out .local/paths
npm run wb -- reduce stream --fault --out .local/reduced
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
```

[CLI 手册](docs/cli.md)列出各命令的 JSON 报告、退出码和适用范围。`run` 可读取浏览器导出的工程。仿真、断言、测试向量或综合失败会返回非零退出码。另有两个适合独立核对的命令。

```sh
npm run wb -- prove equiv sat_ref sat_add --out .local/proof
npm run wb -- replay review.zip --out .local/replay
```

第一条命令使用故意带缺陷的示例，预期得到 `different` 和退出码 1。第二条读取你导出的复现包。请先审阅收到的工程。包内哈希只检查文件一致性，无法验证发送者身份。

[GitHub Actions](.github/workflows/pages.yml)会运行单元与集成测试、逐像素检查 VGA 预览、仿真并综合 13 个实验、复核分析命令并用同一批种子核对 PCM 故障与修复、构建离线包，然后进行浏览器测试。详见[开发说明](docs/workflow.md)、[参与贡献](CONTRIBUTING.md)与[版本记录](CHANGELOG.md)。

## 适用范围

工程上限为 64 个源码及数据文件、合计 2 MiB，单份 VCD 上限为 32 MiB。大型作业仍可能耗尽内存。仿真使用 Icarus `-g2012`，SystemVerilog 语法支持取决于工具。自动生成测试平台和引脚识别适合位宽明确的 ANSI 端口。

事务分析只覆盖约定的 AXI4-Stream 信号子集。时序断言使用 WaveBoard 自有的有限语法。逻辑路径统计通用门层数，不能据此计算延迟或最高频率。具体 FPGA 的资源、布局布线、时序与烧录需要厂商工具。上板前请按实际原理图核对型号、引脚、电气标准、时钟与复位。

WaveBoard 原创代码采用 [MIT](LICENSE)。打包的工具链和其他组件保留各自的[许可证与对应源码](docs/third-party.md)。
