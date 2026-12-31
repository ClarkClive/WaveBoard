# WaveBoard 版本记录

## 3.0.0

### 可以分享的实验

- [海湾](https://clarkclive.github.io/WaveBoard/)里可以开灯、切换昼夜、选择帧。选中像素后，工作台会带着输入重新仿真并定位到对应时刻。主页预览由脚本从 Icarus 波形提取。
- [Pulse](docs/pulse.md) 把十六步乐谱写入 ROM。六轨乐器根据仿真输出发声，可以导出 WAV，也可以只分享乐谱和速度。
- [六道排错挑战](docs/challenges.md)提供出错的 RTL、固定测试台、逐级提示和首次差异定位。通关进度保存在本机。

### 可以复查的结论

- [组合逻辑等价验证](docs/formal.md)用 Yosys SAT 比较两份 RTL，列出导致不同输出的输入值。饱和加法器示例支持把反例送回 Icarus 仿真。
- [复现包](docs/review.md)保存工程、VCD、日志、波形断言、打印报告和校验清单。源码与波形不匹配时会阻止导出。命令行增加 `prove` 和 `replay`。
- [版本快照](docs/revisions.md)支持逐行比较、激励对照和恢复为新工程。跨标签保存发现冲突时可以保留两份修改。

### 入口与升级

首页默认打开实验目录。原来的工作台可从 [Studio](https://clarkclive.github.io/WaveBoard/?view=studio) 直接进入，独立回放器仍在 [Scope](https://clarkclive.github.io/WaveBoard/?view=scope)。按 **Ctrl / ⌘ + K** 搜索。实验目录从 10 个扩展到 12 个。版本快照、工程和挑战进度仅属于当前浏览器和站点，跨设备前请导出所需工程。

## 2.0.0

增加浏览器内的多文件 Verilog 工作台、十个实验、Icarus 仿真、Yosys 综合、UART / SPI / I²C 解码、迷你 CPU 调试、波形断言、输入向量、Quartus 工程导出、命令行与完整离线包。

## 1.0.0

首版 VCD 查看器提供虚拟开发板、波形回放和四个预录示例，支持独立 HTML 离线运行。
