export type Text = [string, string]
type Step = [sw: number, key: number, led: number]
type Scenario = [name: Text, steps: Step[]]
export type Circuit = {
  id: string
  title: Text
  description: Text
  level: number
  hints: Text[]
  anchor: string
  logic: string
  combinational?: boolean
  scenarios: Scenario[]
}

// Rows describe *port behaviour*, independently of the editable RTL and Verify tab.
// Drive inputs at t=10n. Combinational outputs update now, registered outputs at t+5.
const combinational = (inputs: number[], model: (v: number) => number): Step[] =>
  inputs.map((sw) => [sw, 0, model(sw)])
const mix = (...inputs: number[]) => combinational(inputs, (sw) => Math.min(15, (sw >> 4) + (sw & 15)))
const frost = (...temperatures: number[]) =>
  temperatures.map((c): Step => [c & 255, 0, c < -5 ? 0xf0 : 0x0f])
const keys = (...rows: [key: number, led: number][]): Step[] => rows.map(([key, led]) => [0, key, led])

export const circuits: Circuit[] = [
  {
    id: 'carry',
    level: 1,
    title: ['失踪的进位', 'The missing carry'],
    description: [
      '把 SW 的高、低四位当作两路亮度相加。LED 显示总和，超过 15 就保持 15。',
      'Add the two brightness levels in the high and low nibbles of SW. Clamp the LED result to 15.',
    ],
    hints: [
      [
        '比较 SW=87 和 SW=88。总和只增加了 1，灯却全灭了。',
        'Compare SW=87 and SW=88. One more unit turns off every LED.',
      ],
      [
        '在波形里添加 tb.dut.sum，看看比较器收到的和是多少。',
        'Add tb.dut.sum to the waveform. What value reaches the comparator?',
      ],
      [
        '两路最大可加到 30。检查中间信号能否保留最高位。',
        'The inputs can sum to 30. Can the intermediate wire hold the top bit?',
      ],
    ],
    anchor: 'wire [3:0] sum',
    combinational: true,
    logic: `  // Two four-bit light levels share one output channel.
  wire [3:0] sum = sw[7:4] + sw[3:0];
  assign led = (sum > 15) ? 8'd15 : sum;`,
    scenarios: [
      [['熄灯与低亮度', 'Dark and dim'], mix(0, 0x12, 0x41)],
      [['满亮度边界', 'At the limit'], mix(0x0f, 0xf0, 0x87)],
      [['刚好溢出', 'One over'], mix(0x88, 0xf1, 0x1f)],
      [['两路最亮', 'Maximum mix'], mix(0xec, 0xff, 0xba)],
      [['回落', 'Fade back'], mix(0x78, 0x62, 0)],
    ],
  },
  {
    id: 'edge',
    level: 1,
    title: ['一次按下，三张票', 'Three tickets, one tap'],
    description: [
      'KEY0 每次从 0 变 1 时，出票数 LED 加一。长按只能出一张票。KEY3 同步清零。',
      'Issue one ticket on each rising edge of KEY0. Show the count on the LEDs. KEY3 resets it synchronously.',
    ],
    hints: [
      [
        '在 15 ns 和 25 ns 对比 KEY0。第二个上升沿有没有新的按下动作？',
        'Compare KEY0 at 15 and 25 ns. Was there another press?',
      ],
      [
        '加入 tb.dut.previous。它记录的是上一个时钟采到的按键值。',
        'Inspect tb.dut.previous. It holds the button sample from the previous cycle.',
      ],
      [
        '计数条件需要同时看当前值和上一次的值，找出从低到高的那一拍。',
        'Test both samples. Count only the cycle with a low-to-high transition.',
      ],
    ],
    anchor: 'if (key[0])',
    logic: `  reg previous;
  reg [7:0] tickets;
  always @(posedge clk) begin
    if (key[3]) begin
      previous <= 0;
      tickets <= 0;
    end else begin
      previous <= key[0];
      if (key[0])
        tickets <= tickets + 1'b1;
    end
  end
  assign led = tickets;`,
    scenarios: [
      [['开机与首张票', 'First ticket'], keys([8, 0], [1, 1])],
      [['持续按下', 'Held button'], keys([1, 1], [1, 1], [0, 1])],
      [['松开再按', 'Release and tap'], keys([1, 2], [0, 2], [1, 3])],
      [['清零优先', 'Reset priority'], keys([9, 0], [0, 0], [1, 1], [0, 1])],
      [['其他按键', 'Other buttons'], keys([2, 1], [3, 2], [7, 2], [4, 2])],
    ],
  },
  {
    id: 'meter',
    level: 2,
    title: ['慢一拍的信标', 'The late beacon'],
    description: [
      'KEY0 为 1 时计拍，每四拍让 LED 全亮一拍。暂停时熄灯并保留进度。KEY3 同步复位。',
      'Flash every fourth enabled clock for one cycle. KEY0 enables counting. Pause dark without losing phase. KEY3 resets.',
    ],
    hints: [
      [
        '5 ns 复位后，第一个亮灯时刻应该是 45 ns。比较相邻两个脉冲的间距。',
        'After reset at 5 ns the first flash is due at 45 ns. Measure the spacing of two flashes.',
      ],
      [
        '查看 tb.dut.phase。第一个有效上升沿前它已经是 0。',
        'Inspect tb.dut.phase. It already reads zero before the first enabled rising edge.',
      ],
      [
        '比较器看到的是自增之前的值。列出第 1 到第 4 个有效沿读到的四个数。',
        'The comparison reads the old counter. List its values just before enabled edges 1 through 4.',
      ],
    ],
    anchor: 'if (phase ==',
    logic: `  reg [2:0] phase;
  reg flash;
  always @(posedge clk) begin
    flash <= 0;
    if (key[3]) begin
      phase <= 0;
    end else if (key[0]) begin
      if (phase == 3'd4) begin
        phase <= 0;
        flash <= 1;
      end else
        phase <= phase + 1'b1;
    end
  end
  assign led = {8{flash}};`,
    scenarios: [
      [['复位后起步', 'Start counting'], keys([8, 0], [1, 0], [1, 0], [1, 0])],
      [['连续闪光', 'Two flashes'], keys([1, 255], [1, 0], [1, 0], [1, 0], [1, 255])],
      [['闪光后暂停', 'Pause after flash'], keys([0, 0], [0, 0], [1, 0], [1, 0])],
      [['半途暂停再继续', 'Resume midway'], keys([0, 0], [0, 0], [1, 0], [1, 255], [0, 0])],
      [['中途复位', 'Restart'], keys([1, 0], [9, 0], [1, 0], [1, 0], [1, 0], [1, 255])],
    ],
  },
  {
    id: 'relay',
    level: 2,
    title: ['抢跑的接力棒', 'The early handoff'],
    description: [
      'KEY0 有效时先采样 SW，LED 显示上一次有效采样。暂停时两级都保持。KEY3 同步清零。',
      'On KEY0, sample SW and display the previous enabled sample. Freeze both stages while paused. KEY3 clears both.',
    ],
    hints: [
      [
        '25 ns 首次采样 3C 时，第二级还应显示复位值。',
        'At 25 ns the first stage captures 3C. The second should still show its reset value.',
      ],
      [
        '比较 tb.dut.sample 与 tb.dut.echo。它们为何在同一拍变成相同的值？',
        'Compare tb.dut.sample and tb.dut.echo. Why do both receive the same value on the same clock?',
      ],
      [
        '时钟沿上用非阻塞赋值，让所有寄存器先读旧值，再一起更新。',
        'Use nonblocking assignments so every register reads the old values before any updates.',
      ],
    ],
    anchor: 'sample = sw',
    logic: `  reg [7:0] sample, echo;
  always @(posedge clk) begin
    if (key[3]) begin
      sample <= 0;
      echo <= 0;
    end else if (key[0]) begin
      sample = sw;
      echo <= sample;
    end
  end
  assign led = echo;`,
    scenarios: [
      [
        ['空闲', 'Idle'],
        [
          [0, 8, 0],
          [0, 0, 0],
        ],
      ],
      [
        ['首级采样', 'Fill pipeline'],
        [
          [0x3c, 1, 0],
          [0xa5, 1, 0x3c],
        ],
      ],
      [
        ['停住两级', 'Freeze both stages'],
        [
          [0xff, 0, 0x3c],
          [0x11, 0, 0x3c],
        ],
      ],
      [
        ['恢复传输', 'Resume'],
        [
          [0x12, 1, 0xa5],
          [0, 1, 0x12],
        ],
      ],
      [
        ['清空后重填', 'Flush and refill'],
        [
          [0xc3, 9, 0],
          [0, 1, 0],
          [0, 1, 0],
        ],
      ],
    ],
  },
  {
    id: 'thermo',
    level: 2,
    title: ['盛夏的霜冻警报', 'Frost in July'],
    description: [
      'SW 是八位补码温度。低于 −5°C 时 LED 显示 F0，否则显示 0F。刚好 −5°C 不报警。',
      'SW is an 8-bit two’s-complement temperature. Show F0 below −5°C and 0F at or above −5°C.',
    ],
    hints: [
      [
        '分别在补码与无符号视图中看 SW=FB，它代表 −5°C。',
        'View SW=FB in signed and unsigned decimal. It encodes −5°C.',
      ],
      [
        '0 和 −5 对应的原始字节是 00 和 FB。按无符号比较时谁更小？',
        'Zero and −5 are bytes 00 and FB. Which one is smaller in an unsigned comparison?',
      ],
      [
        '检查比较两侧的有符号声明。只给一侧加 signed 不够。',
        'Check the signedness of both operands. Marking only one as signed is insufficient.',
      ],
    ],
    anchor: 'wire [7:0] temp',
    combinational: true,
    logic: `  localparam signed [7:0] LIMIT = -8'sd5;
  wire [7:0] temp = sw;
  assign led = temp < LIMIT ? 8'hF0 : 8'h0F;`,
    scenarios: [
      [['严寒', 'Deep freeze'], frost(-128, -40, -6)],
      [['报警边界', 'Threshold'], frost(-5, -4, -1)],
      [['零度', 'Zero crossing'], frost(0, 1)],
      [['酷暑', 'Hot weather'], frost(23, 38, 127)],
      [['回到冰点以下', 'Back below zero'], frost(-1, -7, -5)],
    ],
  },
  {
    id: 'cargo',
    level: 3,
    title: ['消失的包裹', 'The vanishing parcel'],
    description: [
      '单格货仓。KEY0 存 SW 低七位，KEY1 取旧货，允许同拍取旧存新。满时 LED7 亮，空时 LED 全灭。KEY3 清空。',
      'One slot. KEY0 stores SW[6:0], KEY1 removes the old item. Allow same-cycle replacement. LED7 means full, empty reads 00. KEY3 clears.',
    ],
    hints: [
      [
        '35 ns 满仓且只有写请求，应保留原货。45 ns 同时读写，应留下新货。',
        'At 35 ns a write alone must keep the old parcel. At 45 ns a simultaneous read and write should leave the new one.',
      ],
      [
        '把 tb.dut.take 和 tb.dut.put 放在一起。两者可同时为 1。',
        'Compare tb.dut.take with tb.dut.put. Both can be true.',
      ],
      [
        '当读和写均被接受，下一拍仍应是满仓。检查两个分支的优先级。',
        'When both transfers are accepted the slot remains full. Check the priority of the branches.',
      ],
    ],
    anchor: 'else if (take)',
    logic: `  reg full;
  reg [6:0] parcel;
  wire take = key[1] && full;
  wire put = key[0] && (!full || take);

  always @(posedge clk) begin
    if (key[3]) begin
      full <= 0;
      parcel <= 0;
    end else if (take) begin
      full <= 0;
    end else if (put) begin
      full <= 1;
      parcel <= sw[6:0];
    end
  end
  assign led = full ? {1'b1, parcel} : 8'h00;`,
    scenarios: [
      [
        ['空仓取货', 'Empty read'],
        [
          [0, 8, 0],
          [1, 2, 0],
        ],
      ],
      [
        ['满仓拒写', 'Backpressure'],
        [
          [0x11, 1, 0x91],
          [0x22, 1, 0x91],
        ],
      ],
      [
        ['同拍换货', 'Replace in place'],
        [
          [0x33, 3, 0xb3],
          [0, 0, 0xb3],
        ],
      ],
      [
        ['连续换货', 'Burst exchange'],
        [
          [0x44, 3, 0xc4],
          [0xff, 3, 0xff],
          [0, 2, 0],
        ],
      ],
      [
        ['空仓收发与清空', 'Empty slot and reset'],
        [
          [0x80, 3, 0x80],
          [0, 7, 0x80],
          [0x12, 11, 0],
          [0, 0, 0],
        ],
      ],
    ],
  },
]
