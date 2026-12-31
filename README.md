<p align="center">
  <img src="./public/waveboard.svg" width="64" alt="" />
</p>

<h1 align="center">WaveBoard</h1>

<p align="center">把 Verilog 波形放回开发板上看。</p>
<p align="center">
  <a href="https://clarkclive.github.io/WaveBoard/"><strong>打开在线实验室</strong></a> ·
  <a href="docs/examples.md">四个实验</a> ·
  <a href="docs/README.en.md">English</a>
</p>

[![WaveBoard 中的数字时钟、引脚映射和同步波形](docs/waveboard.png)](https://clarkclive.github.io/WaveBoard/)

在数字钟里，秒数进位的那个时钟沿，分钟也变了吗？WaveBoard 把 VCD 波形、LED、数码管和输入引脚放在同一条时间轴上。拖动游标，就能核对某一刻的信号和显示结果。

### 用 30 秒试一次

1. 打开[在线演示](https://clarkclive.github.io/WaveBoard/)，默认载入数字钟。点击绿色的 `800 ns`，输入 `925` 并回车。
2. 数码管显示 `12:34:59`，`carry` 为 1。按两次 **→** 到达 `975 ns`，时钟变为 `12:35:00`，`carry` 回到 0。
3. 按住 **Shift** 单击波形，拖动橙色游标，查看两个时刻之间的时间差。点击 Δ 数值清除测量。

点击左上角的示例名称，可以切换到流水灯、PWM 调光或 VGA 彩条，也可下载对应的 Verilog 测试文件和 ModelSim 生成的 VCD。[实验指南](docs/examples.md)包含观察点和仿真命令。

### 导入自己的设计

在测试文件中加入下方代码，把 `tb` 换成顶层模块名。仿真结束后，将 `trace.vcd` 拖入页面。

```verilog
initial begin
  $dumpfile("trace.vcd");
  $dumpvars(0, tb);
end
```

ModelSim 也可以在启动仿真后执行以下命令。将 `/tb/*` 换成自己的信号路径，运行时长按测试文件调整。

```tcl
vcd file trace.vcd
vcd add /tb/*
run 1600 ns
vcd flush
```

| 观察对象 | 怎样连接 |
| --- | --- |
| 8 个 LED、8 个拨码开关、4 个按键 | 自动匹配常见名称，也可按层级路径搜索。右侧为最低位，支持起始位偏移和低有效逻辑。 |
| 6 位数码管 | 支持每位 4 bit 的 BCD 时钟、十六进制、无符号十进制和 7 段并行段码。原始段码按 `gfedcba` 排列，每 7 bit 一位。 |
| VGA | 选择像素时钟、低有效行场同步和 1–8 bit 的 R、G、B。按上升沿采样，按游标所在帧展示，可裁掉消隐区。 |
| 波形 | 同时观察最多 32 路信号。可选二进制、十六进制、无符号或有符号十进制，保留 X 和 Z。 |

**回放边界**　页面读取仿真结果。按键与开关显示已记录的输入，修改激励后需要重新仿真。当前数码管按并行数据解码，动态扫描电路可导出扫描前的数值总线。

**本地处理**　浏览器在 Web Worker 中解析数字 VCD，无需上传文件。单文件上限 32 MiB，最多 10,000 个数字信号、100 万次变化、每路 4096 位，并限制展开后的数据量。体积过大时请减少导出信号或缩短仿真窗口。模拟实数和字符串不参与数字回放。

### 快捷操作

| 操作 | 效果 |
| --- | --- |
| 空格 | 播放或暂停，1× 约用 16 秒回放完整记录 |
| ← / → | 移至前一个或后一个记录时间点 |
| Home / End | 跳到起点或终点 |
| 双击波形 | 以选中时刻为中心放大 |
| Shift + 单击 | 设置测量起点 |
| Esc | 关闭对话框或退出放大视图 |

### 离线使用与开发

在在线版的 **使用指南** 中选择 **下载单文件离线版**，保存后双击 `WaveBoard.html`。示例、字体、解析器和界面均已内嵌。

开发环境使用 Node.js 24 和 npm。

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

构建产物在 `dist/`，其中 `WaveBoard.html` 可单独复制。提交到 `main` 后，GitHub Actions 通过测试与构建再部署 Pages。若在自己的仓库部署，请将 Pages 的来源设为 GitHub Actions。

核心代码包含 [VCD 解析器](src/vcd.ts)、[波形绘制](src/Waves.tsx)、[引脚与数码管解码](src/model.ts)、[开发板图形](src/Board.tsx) 和 [VGA 解码](src/vga.ts)。

[MIT License](LICENSE) · React · TypeScript · Vite · Lucide · Inter · JetBrains Mono
