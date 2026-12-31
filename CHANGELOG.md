# WaveBoard 版本记录

## 5.0.0

- [双入口](https://clarkclive.github.io/WaveBoard/?view=home)区分专业工作台与电路游乐场。可以记住偏好，已有实验、排错题和波形链接仍可直接打开。
- [点亮灯塔](docs/beacon.md)和[时钟快递](docs/courier.md)共 12 关。验收会根据玩家的选择生成电路并运行 Icarus。另有 6 道二进制开关练习。
- 专业版把工具按设计、波形、分析、验证和实现组织。加入专注编辑、配色与排版偏好、全工程查找和按行跳转。
- [回归测试](docs/regression.md)支持确定性种子、测试台自检、历史批次比较、单例工程重放和命令行报告。持续集成用相同种子验证故障和修复。
- [基准波形](docs/golden.md)按工程保存在浏览器中，跨会话调取后可以逐段对比信号差异。普通历史仍在会话结束时释放。

## 4.0.0

### FPGA 调试工作台

- 从根地址直接进入工程。首次打开运行两级 AXI4-Stream 流水线，再次访问时优先恢复本地工程。[工程库](https://clarkclive.github.io/WaveBoard/?view=library)按用途组织 13 个模板、已有工程和排错挑战。
- 编辑器、监视列表、事务表、游标和波形联动。支持信号探针、可调整分隔条、键盘操作和本地布局记忆。
- [波形](docs/waveforms.md)新增活动概览和历史仿真区间对比，按信号匹配情况标注差异，支持直接跳转。
- [事务](docs/stream.md)分析沿前握手、保持条件、包尾、顺序和延迟。内置实验可注入真实的寄存器覆盖故障，定位到源码并重新仿真。
- [时序断言](docs/properties.md)支持触发、稳定性、响应窗口、覆盖计数、复位屏蔽和未知状态。规则与结果可以导出。
- [失败缩减](docs/reducer.md)通过独立仿真删除输入，检查首次失败的时间和数值。缩减后的工程和试验记录可以下载。
- [路径](docs/paths.md)通过 Yosys 通用逻辑门图追踪组合层数和扇出，支持源码跳转和 JSON 导出。
- [命令行](docs/cli.md)新增 `stream`、`properties`、`paths` 和 `reduce`。持续集成在发布前运行四个命令。

## 3.0.0

### 可以分享的实验

- [海湾](https://clarkclive.github.io/WaveBoard/?view=explore)里可以开灯、切换昼夜、选择帧。选中像素后，工作台会带着输入重新仿真并定位到对应时刻。主页预览由脚本从 Icarus 波形提取。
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
