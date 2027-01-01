<h1 align="center"><img src="public/waveboard.svg" width="34" alt=""> WaveBoard</h1>

<p align="center"><strong>浏览器里的 FPGA 工作台。</strong>从屏幕上的一个像素，追到画出它的那行 Verilog。</p>

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14"><strong>点亮海湾</strong></a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=studio">工作台</a> ·
  <a href="https://clarkclive.github.io/WaveBoard/?view=learn">游乐场</a> ·
  <a href="docs/README.en.md">English</a>
</p>

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/harbor.png">
      <img src="docs/demos/harbor.gif" width="100%" alt="点亮灯塔，选中光束中的像素 (66, 23)，跳到 beacon.v 和 130665 ns 的 RGB 波形">
    </picture>
  </a>
</p>

**[点进海湾](https://clarkclive.github.io/WaveBoard/?scene=0,1,16,14)**，拨动 `SW0` 和 `KEY0`。点一下光束，再选「进入电路」。预览画面来自 RTL 仿真，工作台会重跑仿真并定位到这个像素。[跳到 130665 ns](https://clarkclive.github.io/WaveBoard/?lab=video&scene=3,2,66,23)，对照 `beacon.v` 第 17 行的 `12'hfec` 和波形上的 `F`、`E`、`C`。

[WaveBoard](https://clarkclive.github.io/WaveBoard/?view=home) 通过 WebAssembly 在本机运行 **Icarus Verilog** 和 **Yosys**。无需注册或安装工具链。每段动图都能点进对应实验，也可以[下载离线版](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip)。

## 24 笔数据全到了，为什么还有 4 笔错了？

[打开 AXI4-Stream 流水线](https://clarkclive.github.io/WaveBoard/?lab=stream)，等仿真显示 **6/6**，点「注入故障」。传输次数没变，但编号 02 的数据从 `A102` 变成了 `A103`。切到「波形」，选中上一次运行，点「首个差异」。

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=stream">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/stream.png">
      <img src="docs/demos/stream.gif" width="100%" alt="注入写使能故障，对比两次 Icarus 仿真，在 65 ns 发现接收端尚未就绪时输出数据已被覆盖">
    </picture>
  </a>
</p>

**65 ns** 数据被提前覆盖，**75 ns** 保持检查失败，直到 **95 ns** 接收端才取走错误数据。[事务分析](docs/stream.md)、[时序断言](docs/properties.md)和[波形对比](docs/waveforms.md)分别告诉你发生了什么、哪条规则失败、信号最早从哪里开始变。

<details>
<summary>再往下查一步，把 11 个阻塞周期缩减到 1 个</summary>

保持故障版，选择 **验证 → 缩减激励 → 开始缩减**。本例只保留 65 ns 的反压，仍然能在 75 ns 重现原来的错误。再删去这一项，错误消失。可以下载带试验记录的工程 ZIP，或在独立副本中继续调试。

缩减器会逐项验证删除后的结果，给出 `1-minimal` 保证。其他组合仍可能更小。[查看缩减记录与判定规则](docs/reducer.md)。

</details>

## 红灯亮了，栏杆怎么还抬着？

[接手萤火道口的第一班车](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing)。先点「运行验收」，逐拍回放让控制器出错的最短输入。改好状态表，看列车通过，再把自己的电路带进工作台。

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?view=learn&amp;game=crossing">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/crossing.png">
      <img src="docs/demos/crossing.gif" width="100%" alt="运行状态机验收，回放最短反例，把拦停时的栏杆动作改为落下，再看列车安全通过">
    </picture>
  </a>
</p>

[电路游乐场](https://clarkclive.github.io/WaveBoard/?view=learn)的 **16 关**都把操作转成 Verilog 和测试台，交给 Icarus 检查。第一次接触二进制，也可以先用[八盏小灯](https://clarkclive.github.io/WaveBoard/?view=learn&game=bits)拼出数字 5。

| 直接玩 | 动手做什么 | 拆开看原理 |
| --- | --- | --- |
| [点亮灯塔](https://clarkclive.github.io/WaveBoard/?view=learn&game=beacon) · 6 关 | 天黑时传感器输出 0，怎样让灯亮起来？ | [逻辑门与真值表](docs/beacon.md) |
| [时钟快递](https://clarkclive.github.io/WaveBoard/?view=learn&game=courier) · 6 关 | 安排发货时间，让包裹在指定的那一拍到站。 | [寄存器、使能与复位](docs/courier.md) |
| [萤火道口](https://clarkclive.github.io/WaveBoard/?view=learn&game=crossing) · 4 关 | 让栏杆在连续两拍没有车时才抬起。 | [状态机与最短反例](docs/crossing.md) |

## 四项检查全过，加法器就一定对吗？

[验证饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature)。四组样例都通过了，Yosys 的 SAT 求解器却找到了 `248 + 8`。和恰好是 256，正确结果应该饱和到 255，待测电路却输出 0。

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=equiv&amp;focus=feature">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/proof.png">
      <img src="docs/demos/proof.gif" width="100%" alt="Yosys 找到和为 256 的反例，Icarus 在 10 ns 复现。修正比较符后，两份设计对 4096 种输入输出一致">
    </picture>
  </a>
</p>

点「复现反例」，Icarus 会在 **10 ns** 重现错误。在 `sat_add.v` 把 `sum > 9'd256` 改成 `sum >= 9'd256`，再仿真并验证。此时两份组合电路对全部 **4096 种二值输入**的输出一致。[查看等价验证的模型与限制](docs/formal.md)。

## 从长波形里截出关键的 30 ns

[打开时序触发器](https://clarkclive.github.io/WaveBoard/?lab=stream&tool=trigger)，选「超时」。从 235 ns 开始等，3 拍窗口到 265 ns 结束，握手出现在 275 ns。把窗口改成 4 拍，5 次等待就全部命中了。这个例子允许下游暂停接收，超出自定窗口本身不代表协议出错。

<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/?lab=stream&amp;tool=trigger">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/demos/clip.png">
      <img src="docs/demos/clip.gif" width="100%" alt="选中超时事件，标记 235 至 265 ns，写入图注，切换深色主题并导出时序图">
    </picture>
  </a>
</p>

[保存触发条件](docs/triggers.md)，下次仿真继续查。写报告时可以[导出带游标和图注的 SVG 或 PNG](docs/clip.md)，也可以只截取相关信号，交给同伴用 [VCD 查看器](https://clarkclive.github.io/WaveBoard/?view=scope)逐拍检查。

## 选一个工程动手

[工程库](https://clarkclive.github.io/WaveBoard/?view=library)提供 **13 个可编辑模板**和 [6 道排错挑战](https://clarkclive.github.io/WaveBoard/?view=challenges)。从模板链接进入会创建副本，直接进[工作台](https://clarkclive.github.io/WaveBoard/?view=studio)可继续上次的工程。[实验手册](docs/labs.md)给出了每次改动前后的预期读数。

| 方向 | 打开实验 |
| --- | --- |
| 开关与控制 | [环形计数器](https://clarkclive.github.io/WaveBoard/?lab=orbit) · [PWM 调光](https://clarkclive.github.io/WaveBoard/?lab=pwm) · [路口状态机](https://clarkclive.github.io/WaveBoard/?lab=fsm) |
| 运算与数据流 | [微型 CPU](https://clarkclive.github.io/WaveBoard/?lab=cpu&focus=feature) · [ALU](https://clarkclive.github.io/WaveBoard/?lab=alu) · [饱和加法器](https://clarkclive.github.io/WaveBoard/?lab=equiv&focus=feature) · [FIFO](https://clarkclive.github.io/WaveBoard/?lab=fifo) · [AXI4-Stream](https://clarkclive.github.io/WaveBoard/?lab=stream) |
| 通信与解码 | [UART](https://clarkclive.github.io/WaveBoard/?lab=uart) · [SPI](https://clarkclive.github.io/WaveBoard/?lab=spi) · [I²C](https://clarkclive.github.io/WaveBoard/?lab=i2c) |
| 画面与声音 | [VGA](https://clarkclive.github.io/WaveBoard/?lab=video) · [Pulse 音序器](https://clarkclive.github.io/WaveBoard/?lab=pulse) |

## 调试自己的设计

1. **导入与仿真**　点击工程名，导入 HDL 或工程 ZIP，设置设计顶层和仿真顶层。按 `Ctrl / ⌘ + Enter` 运行，按住 `Alt` 点击源码中的信号名，跳到波形。[第一个多文件工程](docs/workflow.md)
2. **保留一次正确结果**　用[版本快照](docs/revisions.md)保存源码，用[历史与基准](docs/golden.md)保存波形。下次运行时可以分别比较代码和信号。
3. **重放失败用例**　[回归测试](https://clarkclive.github.io/WaveBoard/?view=studio&tool=regression)会记录种子和源码。在 PCM 示例原版中，种子 5 在 296 ns 暴露了 −128 的边界错误。换成修正版，使用相同的 16 个种子，原来失败的 3 例全部通过。[接入自己的测试台](docs/regression.md)
4. **检查电路结构**　用 Yosys 查看[分层网表](docs/synthesis.png)和[逻辑路径](docs/paths.md)，检查 QSF 或 CSV 引脚分配，按需导出 Quartus 工程和 SDC。

**工程保存在当前浏览器。** 换电脑或转到离线版前，用[备份与迁移](docs/backup.md)保存当前工程、命名快照和基准波形。`.wbbackup` 未加密，回归报告需另存。需要别人重跑某一次仿真时，可以分享[复现包](docs/review.md)。

## 离线使用与本地开发

- **[完整离线版](https://clarkclive.github.io/WaveBoard/WaveBoard-Studio.zip)**　解压后用 Node.js 24 运行 `node start.mjs`，访问 `http://127.0.0.1:4178/`。无需安装 npm 依赖。
- **[单文件波形查看器](https://clarkclive.github.io/WaveBoard/WaveBoard.html)**　保存 HTML 后双击打开，可离线读取 VCD 和[四份预录示例](docs/examples.md)。

从源码运行需要 Git 和 Node.js 24。

```sh
git clone https://github.com/ClarkClive/WaveBoard.git
cd WaveBoard
npm ci
npm run dev
```

<details>
<summary>在命令行运行仿真、综合与回归</summary>

```sh
npm run wb -- run --all --synth
npm run wb -- export uart --out .local/labs
npm run wb -- run .local/labs/uart.zip --synth --out .local/reports
npm run regress -- demo --fixed --out .local/pcm-check
npm run wb -- stream stream --out .local/stream
npm run wb -- properties fifo --out .local/properties
npm run wb -- paths pwm --out .local/paths
npm run wb -- reduce stream --fault --out .local/reduced
```

[CLI 手册](docs/cli.md)说明了报告格式、退出码、等价验证和复现包重放。[GitHub Actions](.github/workflows/pages.yml)会运行自动化测试、逐像素核对 VGA 预览、仿真并综合全部模板，复现并验证 PCM 修复，再构建和测试离线包。

</details>

### 适用范围

工程最多 64 个源码及数据文件，合计 2 MiB。单份 VCD 上限为 32 MiB。仿真使用 Icarus `-g2012`，SystemVerilog 支持取决于工具。请先审阅外部工程再运行。

事务分析覆盖单时钟、顺序传输的 AXI4-Stream 子集。时序断言使用 WaveBoard 的有限语法。通用门层数无法推算器件延迟或最高频率。实际上板前请核对原理图和约束，并用厂商工具完成布局布线、时序分析与烧录。

[![测试与部署](https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml/badge.svg)](https://github.com/ClarkClive/WaveBoard/actions/workflows/pages.yml)　[参与贡献](CONTRIBUTING.md) · [版本记录](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方许可与对应源码](docs/third-party.md)
