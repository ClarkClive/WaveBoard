import type { T } from '../model.ts'
import type { Trace } from '../vcd.ts'
import { checkValue } from '../studio/verification.ts'
import { clockEdges, english, parseRules, type Condition, type Edge, type SampleMode } from './rules.ts'
export { streamRules, fifoRules, readSource } from './rules.ts'

export type Status = 'pass' | 'fail' | 'unknown' | 'pending' | 'uncovered'
export type Outcome = 'hit' | 'failure' | 'unknown' | 'pending' | 'aborted'
export type Evidence = {
  outcome: Outcome
  trigger: number
  time: number
  cycle: number
  offset: number
  reason: 'trigger' | 'reset' | 'response' | 'tail'
  signal: string
  actual: string
  expected: string
}
export type RuleReport = {
  name: string
  status: Status
  triggered: number
  hits: number
  failures: number
  pending: number
  aborted: number
  unknown: number
  uncertain: number
  coverage: number
  latencies: Record<number, number>
  events: Evidence[]
  mode: 'expect' | 'stable' | 'hold' | 'known'
  min: number
  max: number
  signals: string[]
}
export type PropertyReport = {
  passed: boolean
  status: Status
  clock: string
  edge: Edge
  sample: SampleMode
  timescale: string
  samples: number
  masked: number
  rules: RuleReport[]
}
type Reading = {
  state: 'yes' | 'no' | 'unknown'
  signal: string
  actual: string
  expected: string
  invert: boolean
}
const always: Reading = { state: 'yes', signal: '*', actual: '1', expected: '1', invert: false }
export const eventLimit = 64

// VCD provides one resolved value per timestamp. "before" takes the previous
// integer tick. "after" sees updates settled at this edge, including NBA writes.
export function evaluateProperties(trace: Trace, source: string, t: T = english): PropertyReport {
  const { clock, edge, sample, disable, rules } = parseRules(trace, source, t)
  const edges = clockEdges(clock, edge, t)
  const at = (i: number) => edges[i] - (sample === 'before' ? 1 : 0)
  let budget = 5_000_000,
    bits = 40_000_000
  function spend() {
    if (--budget < 0 || bits < 0)
      throw Error(
        t(
          '计算量超限，请缩短窗口、规则集或波形。',
          'Evaluation budget exceeded. Shorten the window, ruleset or trace.',
        ),
      )
  }
  function test(condition: Condition, i: number, capture?: string): Reading {
    let result = always
    for (const term of condition) {
      spend()
      const actual = term.sample(at(i))
      const expected = capture ?? term.expected
      bits -= actual.length
      const state = /[xz]/i.test(actual + expected)
        ? 'unknown'
        : (actual === expected) !== term.invert
          ? 'yes'
          : 'no'
      const value: Reading = { state, signal: term.name, actual, expected, invert: term.invert }
      // A definite false member settles a conjunction even when another is X.
      if (state === 'no') return value
      if (result.state !== 'unknown') result = value
    }
    return result
  }
  const reset = edges.map((_, i) => (disable.length ? test(disable, i) : undefined))
  const reports = rules.map((rule) => {
    const events: Evidence[] = []
    const counts = { hit: 0, failure: 0, pending: 0, unknown: 0, aborted: 0 }
    const latencies: Record<number, number> = {}
    let triggered = 0,
      uncertain = 0
    function emit(
      outcome: Outcome,
      start: number,
      end: number,
      reason: Evidence['reason'],
      read?: Reading,
    ) {
      const offset = end - start
      if (outcome === 'hit') latencies[offset] = (latencies[offset] ?? 0) + 1
      // Keep examples per outcome. A long successful prefix must never bury failures.
      if (++counts[outcome] > eventLimit) return
      events.push({
        outcome,
        trigger: edges[start],
        time: edges[end],
        cycle: start + 1,
        offset,
        reason,
        signal: read?.signal ?? rule.then[0].name,
        actual: read ? checkValue(read.actual) : '—',
        expected:
          rule.mode === 'known' && reason === 'response'
            ? '0/1'
            : read
              ? (read.invert ? '≠ ' : '') + checkValue(read.expected)
              : '—',
      })
    }

    triggers: for (let i = 0; i < edges.length; i++) {
      spend()
      if (reset[i]?.state === 'yes') continue
      if (reset[i]?.state === 'unknown') {
        uncertain++
        emit('unknown', i, i, 'reset', reset[i])
        continue
      }
      const trigger = test(rule.when, i)
      if (trigger.state === 'no') continue
      if (trigger.state === 'unknown') {
        uncertain++
        emit('unknown', i, i, 'trigger', trigger)
        continue
      }
      triggered++
      const capture = rule.mode === 'stable' ? rule.then[0].sample(at(i)) : undefined
      let indeterminate: { index: number; read: Reading } | undefined
      // Every true antecedent creates an independent, possibly overlapping check.
      for (let d = 0; d <= rule.max; d++) {
        spend()
        const j = i + d
        if (j >= edges.length) {
          emit('pending', i, edges.length - 1, 'tail')
          continue triggers
        }
        if (reset[j]?.state === 'yes' || reset[j]?.state === 'unknown') {
          emit(reset[j]?.state === 'yes' ? 'aborted' : 'unknown', i, j, 'reset', reset[j])
          continue triggers
        }
        if (d < rule.min) continue
        const read = test(rule.then, j, capture)
        if (rule.mode === 'known' && read.state !== 'unknown') read.state = 'yes'
        if (read.state === 'unknown') indeterminate ??= { index: j, read }
        if (rule.mode === 'expect' && read.state === 'yes') {
          emit('hit', i, j, 'response', read)
          continue triggers
        }
        if (rule.mode !== 'expect' && read.state === 'no') {
          emit('failure', i, j, 'response', read)
          continue triggers
        }
        if (d === rule.max) {
          if (indeterminate) emit('unknown', i, indeterminate.index, 'response', indeterminate.read)
          else emit(rule.mode === 'expect' ? 'failure' : 'hit', i, j, 'response', read)
        }
      }
    }
    const status: Status = counts.failure
      ? 'fail'
      : counts.unknown
        ? 'unknown'
        : counts.pending
          ? 'pending'
          : counts.hit
            ? 'pass'
            : 'uncovered'
    const evaluated = triggered - counts.aborted
    return {
      name: rule.name,
      status,
      triggered,
      hits: counts.hit,
      failures: counts.failure,
      unknown: counts.unknown,
      pending: counts.pending,
      aborted: counts.aborted,
      uncertain,
      latencies,
      events,
      coverage: evaluated ? (100 * counts.hit) / evaluated : 0,
      min: rule.min,
      max: rule.max,
      mode: rule.mode,
      signals: [...new Set([...disable, ...rule.when, ...rule.then].map((c) => c.name))],
    } satisfies RuleReport
  })
  const order: Status[] = ['fail', 'unknown', 'pending', 'uncovered', 'pass']
  const status = order.find((s) => reports.some((r) => r.status === s))!
  return {
    passed: status === 'pass',
    status,
    clock: clock.id,
    edge,
    sample,
    timescale: trace.timescale,
    samples: edges.length,
    masked: reset.filter((r) => r?.state === 'yes').length,
    rules: reports,
  }
}
