export const states = ['OPEN', 'WARN', 'BLOCK', 'WAIT'] as const
export type State = (typeof states)[number]
export type Bit = 0 | 1
export type Cell = `gate-${State}` | `${State}-${Bit}`
export type Wiring = Partial<Record<Cell, State | Bit>>
type Label = [string, string]

export const names: Record<State, Label> = {
  OPEN: ['放行', 'Open'],
  WARN: ['预警', 'Warn'],
  BLOCK: ['拦停', 'Stop'],
  WAIT: ['等待', 'Wait'],
}
export type Level = {
  title: Label
  task: Label
  hint: Label
  lesson: Label
  states: State[]
  // Columns are sensor=0, sensor=1. The first reachable state is OPEN.
  target: Partial<Record<State, [State, State]>>
  // Only these cells can be changed by the player.
  initial: Wiring
  demo: string
}

export const levels: Level[] = [
  {
    title: ['第一班车', 'First train'],
    task: [
      '点两次「走一拍」，红灯亮时栏杆却没动。请在表里选好红灯和绿灯对应的栏杆动作。',
      'Step twice to see the red light. The gate stays up! Set its action for red and green.',
    ],
    hint: [
      '放行时让栏杆抬起，进入拦停时让它落下。',
      'Use the menus to raise the gate in Open and lower it in Stop.',
    ],
    lesson: [
      '同一状态总会给出同一组输出。这就是 Moore 型状态机。',
      'The outputs depend only on the current state. This is a Moore machine.',
    ],
    states: ['OPEN', 'BLOCK'],
    target: { OPEN: ['OPEN', 'BLOCK'], BLOCK: ['OPEN', 'BLOCK'] },
    initial: { 'gate-OPEN': 0, 'gate-BLOCK': 0 },
    demo: '011100',
  },
  {
    title: ['换班信号', 'Changing shifts'],
    task: [
      '每一拍读一次传感器。有车就进入拦停，空闲就进入放行。按当前状态找到那一行，选好下一站。',
      'Read the sensor on every beat. A train means Stop, a clear track means Open. Set the next state in each row.',
    ],
    hint: [
      '从左边读状态，再按传感器选择列。两行的空闲列都该放行，有车列都该拦停。',
      'Look up the state, then the sensor. Both rows need Open for clear and Stop for train.',
    ],
    lesson: [
      '你填好了状态转移表。上升沿把选中的下一状态写进寄存器。',
      'You built a transition table. A rising edge stores the chosen next state in a register.',
    ],
    states: ['OPEN', 'BLOCK'],
    target: { OPEN: ['OPEN', 'BLOCK'], BLOCK: ['OPEN', 'BLOCK'] },
    initial: { 'OPEN-0': 'OPEN', 'OPEN-1': 'OPEN', 'BLOCK-0': 'BLOCK', 'BLOCK-1': 'BLOCK' },
    demo: '011010',
  },
  {
    title: ['先亮灯，再落杆', 'A beat of warning'],
    task: [
      '第一次有车先预警一拍，连续两拍有车才拦停。若预警后立刻空闲，就取消预警。',
      'Warn on the first train beat. Stop on the second consecutive one. If the track clears after one beat, cancel the warning.',
    ],
    hint: [
      '查「放行 + 有车」让它先预警。再看预警行，空闲回到放行，有车进入拦停。',
      'Open + Train leads to Warn. From Warn, choose Open if clear and Stop if a train is still near.',
    ],
    lesson: [
      '预警状态记住了上一拍有车，所以同样的输入 1 可以触发不同的动作。',
      'Warn remembers a train on the previous beat, so the same input can trigger different actions.',
    ],
    states: ['OPEN', 'WARN', 'BLOCK'],
    target: { OPEN: ['OPEN', 'WARN'], WARN: ['OPEN', 'BLOCK'], BLOCK: ['OPEN', 'BLOCK'] },
    initial: { 'OPEN-1': 'BLOCK', 'WARN-0': 'WARN', 'WARN-1': 'WARN' },
    demo: '01011100',
  },
  {
    title: ['雾中的尾灯', 'Tail lights in fog'],
    task: [
      '拦停后，连续两拍空闲才放行。第一拍空闲先等待，等待时再次有车要马上回到拦停。',
      'After Stop, require two clear beats to reopen. Wait on the first clear beat. If another train appears while waiting, return to Stop at once.',
    ],
    hint: [
      '试试 1101。拦停遇 0 就等待，等待遇 1 回到拦停。只有等待再遇 0 才能放行。',
      'Try 1101. Stop + Clear goes to Wait. Wait + Train returns to Stop. Only Wait + Clear can reopen the gate.',
    ],
    lesson: [
      '拦停和等待的栏杆都落下了，但下一拍空闲时，两个状态的动作会不同。',
      'Stop and Wait both keep the gate down, yet they react differently to the next clear beat.',
    ],
    states: ['OPEN', 'WARN', 'BLOCK', 'WAIT'],
    target: {
      OPEN: ['OPEN', 'WARN'],
      WARN: ['OPEN', 'BLOCK'],
      BLOCK: ['WAIT', 'BLOCK'],
      WAIT: ['OPEN', 'BLOCK'],
    },
    initial: { 'BLOCK-0': 'OPEN', 'BLOCK-1': 'BLOCK', 'WAIT-0': 'WAIT', 'WAIT-1': 'WARN' },
    demo: '11011000',
  },
]

export function isWiring(level: Level, candidate: unknown): candidate is Wiring {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false
  const keys = Object.keys(level.initial) as Cell[]
  return (
    Object.keys(candidate).length === keys.length &&
    keys.every((k) => {
      if (!Object.hasOwn(candidate, k)) return false
      const v = (candidate as Wiring)[k]
      return k.startsWith('gate-') ? v === 0 || v === 1 : level.states.includes(v as State)
    })
  )
}
export function validDemo(level: Level, demo: unknown): demo is string {
  return typeof demo === 'string' && demo.length === level.demo.length && /^[01]+$/.test(demo)
}
export const cells = (level: Level) => Object.keys(level.initial) as Cell[]
export function transition(level: Level, wiring: Wiring, from: State, sensor: Bit): State {
  const row = level.target[from]
  if (!row) throw Error('State not used in this puzzle')
  return (wiring[`${from}-${sensor}`] ?? row[sensor]) as State
}
export function output(wiring: Wiring, state: State) {
  return {
    down: (wiring[`gate-${state}`] ?? Number(state === 'BLOCK' || state === 'WAIT')) as Bit,
    lamp: Number(state !== 'OPEN') as Bit,
  }
}
export type Frame = { from: State; sensor: Bit; state: State; down: Bit; lamp: Bit }
export function preview(level: Level, wiring: Wiring, inputs: string): Frame[] {
  if (!isWiring(level, wiring) || !/^[01]{1,8}$/.test(inputs)) throw Error('Invalid trip')
  let state: State = 'OPEN'
  return [...inputs].map((s) => {
    const from = state
    const sensor = Number(s) as Bit
    state = transition(level, wiring, from, sensor)
    return { from, sensor, state, ...output(wiring, state) }
  })
}

// One reset-isolated witness for every (reference state, sensor) edge.
// Breadth-first search gives each source state a shortest access word.
// We compare the actual state as well as the outputs after *every* beat.
export function witnesses(level: Level): string[] {
  const path = new Map<State, string>([['OPEN', '']])
  const cases: string[] = []
  for (const [from, prefix] of path) {
    for (const bit of [0, 1] as const) {
      const word = prefix + bit
      cases.push(word)
      const target = transition(level, {}, from, bit)
      if (!path.has(target)) path.set(target, word)
    }
  }
  if (path.size !== level.states.length) throw Error('Unreachable puzzle state')
  return cases
}
export const encode = (state: State) => states.indexOf(state).toString(2).padStart(2, '0')
export type Counterexample = {
  inputs: string
  expected: State
  actual: State
  down: Bit
  gateOnly: boolean
  cell: Cell
}
export function mismatch(level: Level, frame: Frame, prefix: string): Counterexample | undefined {
  const expected = transition(level, {}, frame.from, frame.sensor)
  const down = output({}, expected).down
  const gateOnly = frame.state === expected
  if (gateOnly && frame.down === down) return
  const cell: Cell = gateOnly ? `gate-${expected}` : `${frame.from}-${frame.sensor}`
  return { inputs: prefix, expected, actual: frame.state, down, gateOnly, cell }
}
