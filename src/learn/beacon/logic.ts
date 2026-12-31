import { defaults, type Draft } from '../../studio/project.ts'
import { newCheck } from '../../studio/verification.ts'
import { valueAt, type Trace } from '../../vcd.ts'

type Label = [string, string]
export type Gate = 'WIRE' | 'NOT' | 'AND' | 'OR' | 'XOR'
export type Circuit = { first: Gate; last?: Gate; pair: number }
export type Level = {
  title: Label
  goal: Label
  hint: Label
  inputs: Label[]
  first: Circuit
  row: number
  target: string
  options: Gate[]
}

export const gates: Record<Gate, { name: Label; tip: Label }> = {
  WIRE: { name: ['直连', 'Wire'], tip: ['输入是几，输出就是几。', 'The output copies the input.'] },
  NOT: { name: ['非门', 'Invert'], tip: ['把 0 变成 1，把 1 变成 0。', 'Flips 0 to 1 and 1 to 0.'] },
  AND: { name: ['与门', 'Both'], tip: ['两个输入都是 1，才输出 1。', 'Both inputs must be 1.'] },
  OR: {
    name: ['或门', 'Either'],
    tip: ['只要有一个输入是 1，就输出 1。', 'At least one input must be 1.'],
  },
  XOR: {
    name: ['异或门', 'Different'],
    tip: ['两个输入不同，才输出 1。', 'Exactly one input must be 1.'],
  },
}
const binary: Gate[] = ['AND', 'OR', 'XOR']
const dark: Label = ['夜晚', 'Night']
const fog: Label = ['大雾', 'Fog']
const ship: Label = ['来船', 'Ship']
const power: Label = ['供电', 'Power']

// Each independent target is ordered by binary input value, with A as the high bit.
export const levels: Level[] = [
  {
    title: ['日落开灯', 'After sunset'],
    goal: [
      '夜里亮灯，白天熄灯。试着换掉直连线，让灯光和日光正好相反。',
      'Light up at night, stay dark by day. Try replacing the wire.',
    ],
    hint: [
      '点 A 试试。日光为 0 时灯要为 1，能让两种状态都翻转的是非门。',
      'Toggle A. With daylight at 0, the lamp must be 1. A NOT gate flips both values.',
    ],
    inputs: [['日光', 'Day']],
    first: { first: 'WIRE', pair: 0 },
    row: 0,
    target: '10',
    options: ['WIRE', 'NOT'],
  },
  {
    title: ['夜航来客', 'Night arrivals'],
    goal: [
      '只有夜晚和来船两个条件同时满足，才点亮灯塔。',
      'Light the beacon only when it is night and a ship is approaching.',
    ],
    hint: [
      '先试 01、10，再试 11。把两个条件都当成必要条件，选与门。',
      'Try 01 and 10, then 11. You need both signals. Try AND.',
    ],
    inputs: [dark, ship],
    first: { first: 'OR', pair: 0 },
    row: 1,
    target: '0001',
    options: ['AND', 'OR'],
  },
  {
    title: ['雾中航标', 'Fog signals'],
    goal: [
      '遇到夜晚或大雾就亮灯。两种情况同时出现，灯也要亮。',
      'Light up at night or in fog. Keep the light on when both happen.',
    ],
    hint: [
      '01 和 10 都该亮，11 也要亮。或门允许一个或两个输入为 1。',
      '01 and 10 should light up, as should 11. OR accepts either input or both.',
    ],
    inputs: [dark, fog],
    first: { first: 'AND', pair: 0 },
    row: 1,
    target: '0111',
    options: binary,
  },
  {
    title: ['双站校准', 'Two lookouts'],
    goal: [
      '两座观测站的读数不同时亮灯，相同时熄灯。',
      'Light up when the two lookouts disagree. Stay dark when they agree.',
    ],
    hint: [
      '试试 11。或门会亮，异或门只在 01 和 10 时亮。',
      'Try 11. OR lights up, but XOR only lights up for 01 and 10.',
    ],
    inputs: [
      ['东站', 'East'],
      ['西站', 'West'],
    ],
    first: { first: 'OR', pair: 0 },
    row: 3,
    target: '0110',
    options: binary,
  },
  {
    title: ['备用电源', 'Backup power'],
    goal: [
      '有电时，夜晚或大雾都要亮灯。断电时必须熄灯。先选接到 G1 的两根线。',
      'With power, light up at night or in fog. No power means no light. Choose which two wires enter G1.',
    ],
    hint: [
      '把 A 和 C 接到 G1，用或门判断天气。让 G2 用与门检查供电 B。',
      'Route A and C to OR at G1. Use AND at G2 to require power B.',
    ],
    inputs: [dark, power, fog],
    first: { first: 'AND', last: 'OR', pair: 0 },
    row: 1,
    target: '00010011',
    options: binary,
  },
  {
    title: ['紧急引航', 'Rescue watch'],
    goal: [
      '夜里有船才亮灯，但遇到求救信号，随时都要亮。',
      'Light up for a ship at night. A distress call must turn the light on at any time.',
    ],
    hint: [
      '先在 G1 用与门检查 B 和 C。让求救 A 绕过 G1，直接接到 G2 的或门。',
      'Use AND on B and C at G1. Route distress A straight to OR at G2.',
    ],
    inputs: [['求救', 'SOS'], dark, ship],
    first: { first: 'OR', last: 'AND', pair: 0 },
    row: 4,
    target: '00011111',
    options: binary,
  },
]

export const names = ['A', 'B', 'C']
export const routes = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 2, 0],
] as const

export function validCircuit(l: Level, c: unknown): c is Circuit {
  if (!c || typeof c !== 'object') return false
  const { pair, first, last } = c as Circuit
  return (
    l.options.includes(first) &&
    (l.inputs.length === 3
      ? !!last && l.options.includes(last) && Number.isInteger(pair) && pair >= 0 && pair < routes.length
      : last === undefined && pair === 0)
  )
}
export const bits = (l: Level, i: number) => i.toString(2).padStart(l.inputs.length, '0')

function evaluate(g: Gate, a: number, b: number) {
  switch (g) {
    case 'WIRE':
      return a
    case 'NOT':
      return a ^ 1
    case 'AND':
      return a & b
    case 'OR':
      return a | b
    case 'XOR':
      return a ^ b
  }
}

export function truthTable(l: Level, c: Circuit) {
  if (!validCircuit(l, c)) throw Error('Invalid circuit')
  const [a, b, z] = routes[c.pair]
  return Array.from(l.target, (target, i) => {
    const inputs = [...bits(l, i)].map(Number)
    const first = evaluate(c.first, inputs[a], inputs[b])
    const output = c.last ? evaluate(c.last, first, inputs[z]) : first
    return { inputs, first, output, target: Number(target), match: output === Number(target) }
  })
}
export type Reading = ReturnType<typeof truthTable>[number]

function expression(g: Gate, a: string, b: string) {
  if (g === 'WIRE') return a
  if (g === 'NOT') return '~' + a
  return [a, { AND: '&', OR: '|', XOR: '^' }[g], b].join(' ')
}

export function beaconDraft(l: Level, c: Circuit): Draft {
  if (!validCircuit(l, c)) throw Error('Invalid circuit')
  const signals = names.slice(0, l.inputs.length)
  const [a, b, z] = routes[c.pair].map((i) => names[i])
  const first = expression(c.first, a, b)
  const assign = c.last
    ? `  wire g1;\n  assign g1 = ${first};\n  assign lamp = ${expression(c.last, 'g1', z)};`
    : `  assign lamp = ${first};`
  const rtl = `\`timescale 1ns/1ns
// ${l.title[1]} — ${l.title[0]}
module beacon(
${signals.map((s, i) => `  input  wire ${s}, // ${l.inputs[i][1]} / ${l.inputs[i][0]}`).join('\n')}
  output wire lamp
);
${assign}
endmodule
`
  const bench = `\`timescale 1ns/1ns
module tb;
  reg [7:0] sw;
  reg [3:0] key;
  wire lamp;
  wire [7:0] led = {7'b0, lamp};
${signals.map((s, i) => `  wire ${s} = sw[${signals.length - i - 1}];`).join('\n')}

  beacon dut(${signals.map((s) => `.${s}(${s})`).join(', ')}, .lamp(lamp));
  \`include "wb_stim.vh"

  // One input combination every 10 ns. Sample midway through each row.
  initial begin
    $dumpfile("beacon.vcd");
    $dumpvars(0, tb);
${[...l.target].map((target, i) => `    #${i === 0 ? 5 : 10} $display("${signals.join('')}=%b  lamp=%b  target=${target}", {${signals.join(', ')}}, lamp);`).join('\n')}
    #5 $finish;
  end
endmodule
`
  return {
    ...defaults,
    name: 'Beacon · ' + l.title[1],
    top: 'beacon',
    active: 'beacon.v',
    duration: l.target.length * 10,
    files: [
      { name: 'beacon.v', role: 'rtl', text: rtl },
      { name: 'tb.v', role: 'tb', text: bench },
    ],
    checks: [...l.target].map((v, i) => newCheck('tb.lamp', i * 10 + 5, v)),
    stimulus: [...l.target].map((_, i) => ({ port: 'sw', time: i * 10, value: i })),
  }
}

// Never credit the live preview alone. Verify both the input order and the observed
// four-state output, and require a complete simulation before clearing a level.
export function readBeacon(l: Level, trace: Trace) {
  const lamp = trace.signals.find((s) => s.id === 'tb.lamp')
  const ports = names
    .slice(0, l.inputs.length)
    .map((name) => trace.signals.find((s) => s.id === 'tb.' + name))
  if (trace.timescale !== '1ns' || trace.end !== 10 * l.target.length || !lamp || lamp.width !== 1)
    throw Error('Incomplete trace')
  const actual = [...l.target].map((_, i) => {
    const time = i * 10 + 5
    if (ports.some((s, j) => !s || s.width !== 1 || valueAt(s, time) !== bits(l, i)[j]))
      throw Error('Missing input combination')
    return valueAt(lamp, time)
  })
  return { actual, failed: actual.findIndex((v, i) => v !== l.target[i]) }
}
