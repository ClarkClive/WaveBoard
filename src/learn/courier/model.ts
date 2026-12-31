export type Lane = 'data' | 'enable' | 'reset' | 'late'
export type Schedule = Record<Lane, string>
type Copy = readonly [string, string]
export type Level = {
  title: Copy
  topic: Copy
  lesson: Copy
  hint: Copy
  stages: 1 | 2 | 3
  target: string
  final?: string
  initial: Schedule
  lanes: Lane[]
  editable: Lane[]
}

function schedule(
  data: string,
  enable = '1'.repeat(data.length),
  reset = '0'.repeat(data.length),
  late = data,
): Schedule {
  return { data, enable, reset, late }
}

export const levels: Level[] = [
  {
    title: ['首趟快递', 'First pickup'],
    topic: ['D 触发器', 'D flip-flop'],
    lesson: [
      '点 D 行放包裹。每次时钟从 0 升到 1（↑），Q1 就记住 D。让每拍的 Q1 和目标相同。',
      'Tap D to load a box. Each time the clock rises from 0 to 1 (↑), Q1 copies D. Match Q1 to every target.',
    ],
    hint: [
      '1 是包裹，0 是空位。第 1 拍和第 4 拍都缺一个包裹。',
      'A box is 1 and a gap is 0. Load the missing boxes on beats 1 and 4.',
    ],
    stages: 1,
    target: '101101',
    initial: schedule('001001'),
    lanes: ['data'],
    editable: ['data'],
  },
  {
    title: ['迟到的包裹', 'Late arrivals'],
    topic: ['上升沿采样', 'Edge sampling'],
    lesson: [
      '这次 D 在 ↑ 后 2 ns 还会变化。试试改两行，找出哪一行能改变 Q1。',
      'D can change again 2 ns after ↑. Try both rows. Which one changes Q1?',
    ],
    hint: [
      '只在 ↑ 那一瞬间采样。改 D ↑ 这一行就够了，迟到的包裹不会改写这一拍。',
      'Only D at ↑ is sampled. Change the D ↑ row. A later arrival cannot rewrite the beat.',
    ],
    stages: 1,
    target: '011010',
    initial: schedule('010001', undefined, undefined, '100101'),
    lanes: ['data', 'late'],
    editable: ['data', 'late'],
  },
  {
    title: ['双站接力', 'Two stops'],
    topic: ['移位寄存器', 'Shift register'],
    lesson: [
      '每个 ↑ 都让包裹前进一站。Q1 收下 D，Q2 同时收下原来的 Q1。请对齐末站 Q2。',
      'Each ↑ moves boxes one stop. Q1 takes D while Q2 takes the old Q1. Match the targets at Q2.',
    ],
    hint: [
      '第 1 拍必定是空位。想让第 2 拍的 Q2 有包裹，就在第 1 拍装货。',
      'Beat 1 starts empty at Q2. To put a box there on beat 2, load D on beat 1.',
    ],
    stages: 2,
    target: '0101101',
    initial: schedule('0010010'),
    lanes: ['data'],
    editable: ['data'],
  },
  {
    title: ['红灯停一拍', 'Hold the line'],
    topic: ['使能 EN', 'Enable · EN'],
    lesson: [
      '发货单已锁定。切换 EN 控制整条传送带。1 前进，0 原地保持。末站每拍都要读数。',
      'The load is fixed. Set EN to 1 to advance or 0 to hold both stops. The scanner reads Q2 every beat.',
    ],
    hint: [
      '第 2、3 拍连续要 1。第 3 拍暂停，扫描器就能再次读到同一个包裹。之后再找一次这样的机会。',
      'Beats 2 and 3 both need a 1. Pause on beat 3 so the scanner reads the same box twice. Look for another pair.',
    ],
    stages: 2,
    target: '01101100',
    initial: schedule('10110101'),
    lanes: ['data', 'enable'],
    editable: ['enable'],
  },
  {
    title: ['一键清仓', 'Clear the line'],
    topic: ['同步复位 RST', 'Synchronous reset'],
    lesson: [
      'RST 为 1 时，下一个 ↑ 会清空三站，这一拍也不收新货。找准清仓时机，让 Q3 符合目标。',
      'With RST at 1, the next ↑ clears all three stops and skips the pickup. Choose when to reset so Q3 matches.',
    ],
    hint: [
      '前 3 拍让包裹正常前进。第 4 拍清仓一次，接着让 RST 回到 0。',
      'Let the first three beats run. Clear on beat 4, then put RST back at 0.',
    ],
    stages: 3,
    target: '00100010',
    initial: schedule('11101011'),
    lanes: ['data', 'reset'],
    editable: ['reset'],
  },
  {
    title: ['夜班调度员', 'Night dispatch'],
    topic: ['复位优先', 'Reset takes priority'],
    lesson: [
      '安排 D 和 EN。第 5 拍强制清仓，EN 为 0 也不例外。对齐 Q3，收工时三站要是 101。',
      'Set D and EN. Beat 5 resets even with EN at 0. Match Q3 and finish with 101 across the stops.',
    ],
    hint: [
      '第 1 拍装货，第 4 拍暂停。第 5 拍清仓后，最后三拍连续前进，依次装入 1、0、1。',
      'Load on beat 1 and hold on 4. After reset, advance on all three beats and load 1, 0, 1.',
    ],
    stages: 3,
    target: '00110001',
    final: '101',
    initial: schedule('00100011', '11110111', '00001000'),
    lanes: ['data', 'enable', 'reset'],
    editable: ['data', 'enable'],
  },
]

export type Frame = {
  edge: number
  data: string
  late: string
  enable: boolean
  reset: boolean
  before: string
  after: string
  output: string
}
export const edgeTime = (index: number) => 15 + 10 * index

export function validSchedule(level: Level, value: unknown): value is Schedule {
  if (!value || typeof value !== 'object') return false
  return (Object.keys(level.initial) as Lane[]).every((lane) => {
    const bits = (value as Schedule)[lane]
    return (
      typeof bits === 'string' &&
      bits.length === level.target.length &&
      /^[01]+$/.test(bits) &&
      (level.editable.includes(lane) || bits === level.initial[lane])
    )
  })
}

export function toggle(level: Level, plan: Schedule, lane: Lane, i: number): Schedule {
  if (!level.editable.includes(lane) || !Number.isInteger(i) || i < 0 || i >= level.target.length)
    return plan
  const row = plan[lane]
  return { ...plan, [lane]: row.slice(0, i) + (row[i] === '1' ? '0' : '1') + row.slice(i + 1) }
}

// All stages sample their old neighbours at once. The late input belongs
// only to the high phase of this beat and never changes a captured Q.
export function simulate(level: Level, plan: Schedule): Frame[] {
  if (!validSchedule(level, plan)) throw Error('Invalid Courier input')
  const empty = '0'.repeat(level.stages)
  let state = empty
  return Array.from(level.target, (_, i) => {
    const data = plan.data[i]
    const late = level.lanes.includes('late') ? plan.late[i] : data
    const before = state
    const reset = plan.reset[i] === '1',
      enable = plan.enable[i] === '1'
    state = reset ? empty : enable ? data + before.slice(0, -1) : before
    return { edge: edgeTime(i), data, late, enable, reset, before, after: state, output: state.at(-1)! }
  })
}

export function matches(level: Level, frames: Frame[]) {
  const wrong = frames.findIndex((f, i) => f.output !== level.target[i])
  const hits = frames.filter((f, i) => f.output === level.target[i]).length
  const final = !level.final || frames.at(-1)?.after === level.final
  return { wrong, hits, final, solved: final && hits === level.target.length }
}
