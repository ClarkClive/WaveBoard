# Pulse · 16 步音乐工作站

Pulse 用一小段 Verilog 读取乐谱。Icarus 仿真后，浏览器根据 VCD 中的触发时刻合成声音。每小节 4 拍，每拍 4 步。

点击「分享」可复制乐谱链接。链接只记录 16 个乐谱字和速度。即使还没写入，分享的也是当前格子。打开后会创建内置电路的新副本并运行仿真。对方需要主动点击播放。自定义 RTL 和工程文件请通过工程 ZIP 交换。

[English guide](#pulse-in-english)

## 从第二步加一声底鼓

1. 在 WaveBoard 打开 Pulse，也可以在站点地址后加 `?lab=pulse`。等待仿真完成，点击「播放」。页面不会自动发声。
2. 暂停后点击步号 02。默认曲目「夜行」的这一步在 65 ns，LED 显示 `0x00`。
3. 点亮底鼓一行的第二格。点击「写入并仿真」，再看同一步。LED 变为 `0x01`。点击「播放」试听，或点击「波形」跳到 65 ns 检查 `tb.gates` 的最低位。
4. 试试「潮汐」和「玻璃屋」预设，或在底部选音高。贝斯比所选音高低一个八度，琴音高一个八度。鼓轨忽略音高。窄屏上可在前八步和后八步之间切换。
5. 调整 BPM 后点「WAV」下载一小节。120 BPM 时文件长 2 秒，格式为 44.1 kHz、16 位单声道 PCM。播放和导出使用同一组采样，末尾的余音会绕回小节开头，方便循环。

网格和预设调整先保留为草稿。点击「还原」可退回当前工程的乐谱，关闭窗口会丢弃未写入的草稿。「清空」只移除触发位，保留各步音高。BPM 范围为 70–180，仅影响试听和导出。速度随工程保存，默认值为 120 BPM。

## 一格如何变成一声鼓

点击「代码」可以查看工程中的三个文件。

| 文件          | 作用                                               |
| ------------- | -------------------------------------------------- |
| `pattern.hex` | 乐谱 ROM，每个十六进制字对应一步。                 |
| `pulse16.v`   | 可综合的时序逻辑，每四个时钟周期读取下一步。       |
| `tb.v`        | 产生时钟和复位，检查步号、已知值和回绕，输出 VCD。 |

`pattern.hex` 使用 16 个四位十六进制字，以空白分隔。编辑器保留空白和 `//` 行注释。若包含 `@` 地址、X/Z、块注释或其他布局，请在代码编辑器中调整格式。

| 位       | 含义                                                               |
| -------- | ------------------------------------------------------------------ |
| `[15:8]` | MIDI 音高编号，十进制 24–84。48 为 C3，60 为 C4。                  |
| `[7:6]`  | 保留为 0。                                                         |
| `[5:0]`  | 从高到低依次是琴音、贝斯、边击、踩镲、军鼓、底鼓。1 表示触发一次。 |

「夜行」的第一个字 `3015` 表示音高 `0x30`（48），触发位 `010101` 同时打开贝斯、踩镲和底鼓。`led[7]` 标记小节首步，`led[6]` 标记每拍首步，低六位跟随 `gates`，所以第一步输出 `0xD5`。在上面的练习里，第二个字从 `3000` 改为 `3001`。

## 从纳秒到节拍

默认测试台产生 10 ns 周期的时钟，20 ns 释放复位。`strobe` 在 25 ns 第一次拉高，接下来每隔 40 ns 拉高一次。第 16 步在 625 ns，下一小节的第一步在 665 ns。仿真到 690 ns 结束。

界面步号为 01–16，RTL 的 `step` 为 0–15。解码器读取前 17 个 `strobe` 上升沿，在每个沿采样 `step[3:0]`、`gates[5:0]`、`note[7:0]` 和 `led[7:0]`。第 17 个沿给出循环终点，避免凭空估计最后一步的时长。

`播放秒数 = (触发时刻 − 首沿时刻) / (第 17 沿时刻 − 首沿时刻) × 240 / BPM`

因此，120 BPM 时第一步到第二步相隔 0.125 秒。改动 RTL 后，网格仍显示 ROM，输出灯、播放头和声音跟随新 VCD。若改动测试台，请保留上述同名信号和位宽，并在节奏变化后同步调整仿真时长、检查项和测试台结束时间。触发不足、步号跳变、未知输出或音高越界时，播放器会提示检查波形。

音色由浏览器本地的振荡器、噪声和衰减包络生成。RTL 只输出控制信号。若想在实体板上出声，还需要合适的时钟分频、音频生成逻辑与输出电路。暂停、切换页面、关闭窗口或切换工程会停止播放。再次试听需手动点击。

## Pulse in English

Share creates a link from the 16 current pattern words and tempo, including a pending draft. Opening it simulates a fresh copy of the built-in circuit. Press Play to hear the result. For custom RTL, exchange a project ZIP.

Open the Pulse lab or append `?lab=pulse` to the site URL. Wait for simulation and press **Play**. On the default Night walk preset, select step **02** and enable its kick pad. Press **Apply & run**. The lamp byte at 65 ns should change from `0x00` to `0x01`. Press **Trace** to inspect that edge. **Revert** restores the project score. Closing the dialog drops unapplied edits.

The grid writes the 16 words in `pattern.hex`. Each word contains a MIDI root in bits 15–8 (24–84), zero in bits 7–6, and the keys, bass, rim, hat, snare and kick triggers in bits 5–0 respectively. Bass and keys play one octave below and above the root. The editor preserves whitespace and `//` comments. The first word `3015` triggers bass, hat and kick. The two upper LED bits mark the start of the bar and the start of each beat.

`pulse16.v` is the sequencer RTL. `tb.v` simulates 690 ns and records one bar plus its next downbeat. Playback samples `step`, `gates`, `note` and `led` on 17 rising edges of `strobe`. The grid shows the ROM even when edited RTL changes the outputs. The player follows the actual VCD timings and scales the whole bar to `240 / BPM` seconds.

The browser synthesizes the voices locally. **WAV** saves one loop as 44.1 kHz, 16-bit mono PCM with tails wrapped across the loop boundary. Tempo persists with the project and only affects playback and export. Audio only starts on **Play** and stops on pause, hiding the page, closing the dialog or leaving the project. Playing sound on physical hardware requires additional audio logic and an output circuit.
