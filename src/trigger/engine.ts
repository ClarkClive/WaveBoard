import type { T } from '../model.ts'
import { clockEdges, english, type Edge, type SampleMode } from '../properties/rules.ts'
import { toBits } from '../studio/verification.ts'
import { valueAt, type Signal, type Trace } from '../vcd.ts'

export const operations = ['eq', 'ne', 'rise', 'fall', 'change', 'unknown'] as const
export type Op = (typeof operations)[number]
export type Term = { signal: string; op: Op; value: string }
export type TriggerConfig = {
  clock: string
  edge: Edge
  phase: SampleMode
  a: Term[]
  b: Term[] // Empty means immediate trigger after qualification
  hold: number
  window: number
  holdoff: number
  watch: string
}
export type Outcome = 'hit' | 'timeout' | 'unknown' | 'pending'
// Positions refer to indices of *selected* clock edges, never raw VCD ticks.
export type Capture = { arm: number; stop: number; kind: Outcome; firstUnknown?: number }
export type Scan = {
  edges: number[]
  captures: Capture[]
  counts: Record<Outcome, number>
  unknownA: number
  firstUnknownA?: number
  partialA: number
  rows: Signal[]
}
export const limits = { terms: 3, cycles: 4096, literal: 258, bits: 16 * 1024 * 1024 }
const natural = (n: unknown, min: number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= limits.cycles
const id = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 16384
function stage(x: unknown, min: number) {
  return (
    Array.isArray(x) &&
    x.length >= min &&
    x.length <= limits.terms &&
    x.every(
      (term) =>
        term &&
        id(term.signal) &&
        operations.includes(term.op) &&
        typeof term.value === 'string' &&
        term.value.length <= limits.literal,
    )
  )
}
export function validConfig(x: unknown): x is TriggerConfig {
  if (!x || typeof x !== 'object') return false
  const q = x as Partial<TriggerConfig>
  return (
    id(q.clock) &&
    (q.watch === '' || id(q.watch)) &&
    (q.edge === 'posedge' || q.edge === 'negedge') &&
    (q.phase === 'before' || q.phase === 'after') &&
    natural(q.hold, 1) &&
    natural(q.window, 1) &&
    natural(q.holdoff, 0) &&
    stage(q.a, 1) &&
    stage(q.b, 0)
  )
}
export function signalIds(q: TriggerConfig) {
  return Array.from(
    new Set([q.clock, ...[...q.a, ...q.b].map((term) => term.signal), q.watch].filter(Boolean)),
  )
}
export function signature(trace: Trace, q: TriggerConfig) {
  const map = new Map(trace.signals.map((s) => [s.id, s]))
  return JSON.stringify(
    signalIds(q).map((id) => {
      const s = map.get(id)
      return s ? [s.id, s.width, s.range ?? null] : null
    }),
  )
}
export function term(signal: string, value = '1'): Term {
  return { signal, value, op: 'eq' }
}
export function starter(trace: Trace): TriggerConfig {
  const signals = trace.signals
  const clock =
    signals.find((s) => s.width === 1 && s.id === 'tb.clk') ??
    signals.find((s) => s.width === 1 && /^(clk|clock|pclk|sclk|aclk|clk_i)$/i.test(s.name)) ??
    signals.find((s) => s.width === 1 && s.changes.length > 2) ??
    signals.find((s) => s.width === 1)
  const data = signals.find((s) => s.width > 1 && /^(data|led|count|q|out|level)$/i.test(s.name))
  const signal =
    data ??
    signals.find((s) => s.id !== clock?.id && s.changes.length > 1) ??
    signals.find((s) => s.id !== clock?.id) ??
    clock
  const config: TriggerConfig = {
    clock: clock?.id ?? '',
    edge: 'posedge',
    phase: 'before',
    a: [{ signal: signal?.id ?? '', value: '1', op: 'change' }],
    b: [],
    hold: 1,
    holdoff: 0,
    window: 3,
    watch: '',
  }
  if (
    clock?.id === 'tb.clk' &&
    ['tb.m_ready', 'tb.m_valid'].every((id) => signals.some((s) => s.id === id && s.width === 1))
  ) {
    config.a = [term('tb.m_valid'), term('tb.m_ready', '0')]
    config.b = [term('tb.m_valid'), term('tb.m_ready')]
    if (signals.some((s) => s.id === 'tb.m_data')) config.watch = 'tb.m_data'
  }
  return config
}

// A one-cycle window isolates a changed payload after backpressure.
export function blockedChange(trace: Trace): TriggerConfig | undefined {
  const q = starter(trace)
  if (q.b.length && q.watch)
    return { ...q, b: [{ op: 'change', value: '', signal: q.watch }], window: 1 }
}

export const sampledAt = (edge: number, phase: SampleMode) => edge - (phase === 'before' ? 1 : 0)
type Truth = true | false | undefined
// 0/1 on an unknown bit is inconclusive unless another bit definitely mismatches.
// Explicit X/Z are four-state literals. ? accepts either known or unknown bits.
function matches(bits: string, pattern: string): Truth {
  let uncertain = false
  for (let k = 0; k < bits.length; k++) {
    const expected = pattern[k],
      actual = bits[k]
    if (expected === '?' || expected === actual) continue
    if ((expected === '0' || expected === '1') && (actual === 'x' || actual === 'z')) uncertain = true
    else return false
  }
  return uncertain ? undefined : true
}

function compile(
  terms: Term[],
  map: Map<string, Signal>,
  timestamps: number[],
  phase: SampleMode,
  t: T,
) {
  const checks = terms.map(({ signal, op, value }) => {
    const s = map.get(signal)!
    if ((op === 'rise' || op === 'fall') && s.width !== 1)
      throw Error(t('跳变沿需要 1 位信号', 'Rise and fall require a 1-bit signal') + ' · ' + s.path)
    let pattern = ''
    if (op === 'eq' || op === 'ne') {
      try {
        pattern = toBits(value, s.width)
      } catch {
        throw Error(
          s.path +
            ' · ' +
            t(
              '请填写有效的 ' + s.width + ' 位数值或掩码',
              'Enter a valid ' + s.width + '-bit value or mask',
            ),
        )
      }
    }
    const sample = (i: number) => valueAt(s, sampledAt(timestamps[i], phase))
    return (i: number): Truth => {
      const bits = sample(i)
      if (op === 'unknown') return /[xz]/.test(bits)
      if (op === 'eq' || op === 'ne') {
        const match = matches(bits, pattern)
        return match === undefined || op === 'eq' ? match : !match
      }
      if (i === 0) return false // no transition evidence before the first sample
      const last = sample(i - 1)
      if (/[xz]/.test(last) || /[xz]/.test(bits)) return undefined
      if (op === 'change') return last !== bits
      return last !== bits && bits === (op === 'rise' ? '1' : '0')
    }
  })
  return (i: number): Truth => {
    let uncertain = false
    for (const check of checks) {
      const truth = check(i)
      if (truth === false) return false
      if (truth === undefined) uncertain = true
    }
    return uncertain ? undefined : true
  }
}

/**
 * One non-overlapping capture engine. Arm after N consecutive A samples,
 * then give B the following W samples, including the deadline. Later A
 * occurrences cannot start concurrent windows. Holdoff skips whole samples.
 */
export function scan(trace: Trace, q: TriggerConfig, t: T = english): Scan {
  if (!validConfig(q))
    throw Error(
      t(
        '检查信号和周期设置。连续与窗口为 1–4096 拍，抑制为 0–4096 拍。',
        'Check signals and cycle limits. Hold/window 1–4096, holdoff 0–4096.',
      ),
    )
  const map = new Map(trace.signals.map((s) => [s.id, s]))
  const rows = signalIds(q).map((id) => {
    const s = map.get(id)
    if (!s) throw Error(t('当前波形中找不到信号', 'Signal absent from this trace') + ' · ' + id)
    return s
  })
  const clock = rows[0]
  if (clock.width !== 1) throw Error(t('请选择 1 位时钟', 'Choose a 1-bit clock'))
  const edges = clockEdges(clock, q.edge, t)
  if (!edges.length)
    throw Error(
      t(
        '没有可采样的时钟沿。请更换信号或极性。',
        'No edges to sample. Choose another clock or polarity.',
      ),
    )
  const work = [...q.a, ...q.b].reduce(
    (sum, c) => sum + map.get(c.signal)!.width * (c.op === 'change' ? 2 : 1),
    0,
  )
  if (work * edges.length > limits.bits)
    throw Error(
      t(
        '采样超过 16 Mibit 预算，请缩短波形或减少条件位宽。',
        'Over the 16 Mibit budget. Shorten the trace or reduce condition widths.',
      ),
    )
  const a = compile(q.a, map, edges, q.phase, t)
  const b = compile(q.b, map, edges, q.phase, t)
  const captures: Capture[] = []
  const counts: Record<Outcome, number> = { hit: 0, timeout: 0, pending: 0, unknown: 0 }
  let streak = 0,
    unknownA = 0
  let firstUnknownA: number | undefined
  for (let i = 0; i < edges.length; i++) {
    const match = a(i)
    if (match === undefined) {
      unknownA++
      firstUnknownA ??= i
    }
    streak = match === true ? streak + 1 : 0
    if (streak < q.hold) continue
    streak = 0
    const event: Capture = { arm: i, stop: i, kind: 'hit' }
    if (q.b.length) {
      const deadline = i + q.window
      event.kind = 'pending'
      for (let j = i + 1; j < edges.length && j <= deadline; j++) {
        const present = b(j)
        event.stop = j
        if (present === true) {
          event.kind = 'hit'
          break
        }
        if (present === undefined) event.firstUnknown ??= j
        if (j === deadline) event.kind = event.firstUnknown === undefined ? 'timeout' : 'unknown'
      }
    }
    captures.push(event)
    counts[event.kind]++
    i = event.stop + q.holdoff
  }
  return { edges, captures, counts, unknownA, firstUnknownA, partialA: streak, rows }
}

// A bounded look-ahead is contextual evidence only. It never extends the
// recorded window, changes hit counts or prevents a new arm.
export function nextAfterTimeout(result: Scan, config: TriggerConfig, event: Capture) {
  if (event.kind !== 'timeout' || !config.b.length) return
  const b = compile(
    config.b,
    new Map(result.rows.map((row) => [row.id, row])),
    result.edges,
    config.phase,
    english,
  )
  for (let i = event.stop + 1; i < result.edges.length && i <= event.stop + 8; i++) {
    if (b(i) === true) return { edge: result.edges[i], distance: i - event.arm }
  }
}

export function jsonReport(trace: Trace, config: TriggerConfig, result: Scan) {
  const { edges, captures, counts, unknownA, partialA, rows } = result
  return {
    version: 1,
    type: 'waveboard-trigger-captures',
    timescale: trace.timescale,
    end: trace.end,
    firstUnknownASample:
      result.firstUnknownA === undefined
        ? undefined
        : sampledAt(edges[result.firstUnknownA], config.phase),
    sampleCount: edges.length,
    units: 'VCD ticks',
    config,
    counts,
    unknownA,
    partialA,
    channels: rows.map(({ id, path, width, range }) => ({ id, path, width, range })),
    captures: captures.map(({ kind, arm, stop, firstUnknown }) => ({
      kind,
      arm: edges[arm],
      stop: edges[stop],
      distance: stop - arm,
      sampleA: sampledAt(edges[arm], config.phase),
      sampleStop: sampledAt(edges[stop], config.phase),
      firstUnknown: firstUnknown === undefined ? undefined : edges[firstUnknown],
    })),
  }
}

// Always include the entire trigger in a clip, even for wide windows. Clip
// boundaries use actual VCD ticks, never synthetic positions on the sample plot.
export function span(trace: Trace, result: Scan, event: Capture, hold: number) {
  const { edges } = result
  const left = event.arm - hold + 1 - 3,
    right = event.stop + 3
  const start = left < 0 ? 0 : edges[left] - 1
  const end = right >= edges.length ? trace.end : edges[right]
  return { start, end, time: edges[event.stop] }
}
