# 参与 WaveBoard

[English](#english) · [开发与测试](docs/workflow.md) · [实验手册](docs/labs.md)

### 报告一个可以复现的问题

从公开模板开始，给出让现象出现的最短操作。例如打开 [Orbit](https://clarkclive.github.io/WaveBoard/?lab=orbit)，在 0 ns 拨动 SW0，观察 5 ns 的 `tb.led`。请写清信号名、时间单位、期望值、实测值和浏览器版本。

遇到仿真差异时，可以附上最小 Verilog 示例。请先检查是否有权公开代码。复现包还包含数据文件、完整波形、工程配置和日志。如果不能公开工程，可将问题缩减到只含几个信号的新测试台。

### 加一个实验

1. 选一个有明确答案的问题，例如同拍读写 FIFO 时，读端能看到哪一笔数据。给它一个简短稳定的英文 ID，把样例注册到 [实验目录](src/labs/index.ts)。
2. 分开编写合成顶层和测试平台。让测试平台在有限时间内结束，导出 `trace.vcd`。如需可编辑输入，参照 [工作台指南](docs/workflow.md) 使用 `wb_stim.vh`。
3. 用人能手算的预期值写断言，至少设计一次会改变结果的输入。补一项回归测试，说明在第几拍、哪个信号可以区分正确和错误实现。
4. 在两种语言的 README 和实验手册中加入直达链接。涉及界面时，检查键盘操作、窄屏和长英文标签。VGA 演示页的灯塔逻辑有变化时，运行 `npm run capture` 并检查帧差异。
5. 提交前按下面的命令验证。说明已经跑过哪些检查，哪些仍依赖具体板卡。

### English

For a bug, share the smallest public example that reproduces the issue. Include the browser or Node version, input timeline, signal path, exact timestamp with units, and expected and observed values. A review ZIP contains the entire design, project configuration, traces and logs. Check all files before attaching one to a public issue.

A new lab should teach one observable effect. Register a stable ID in [the catalog](src/labs/index.ts), separate RTL from the testbench and end the simulation explicitly. Add a waveform assertion with an independently calculated expected value. Show one input change that would expose an incorrect implementation. Link the example in both READMEs and the handbook. For a UI change, try keyboard navigation, a narrow viewport and both languages. List which steps ran in simulation and which, if any, were tested on hardware.

### 本地验证 · Local checks

Use Node.js 24 and Git. Playwright can also use a local Chrome installation with `PW_CHANNEL=chrome`.

```sh
npm ci
npm test
npm run capture -- --check
npm run wb -- run --all --synth
npm run build
npx playwright install chromium
npm run test:e2e
```
