import type { T } from '../model.ts'
import { toBits } from '../studio/verification.ts'
import { valueAt, type Signal, type Trace } from '../vcd.ts'

export const fifoRules = `clock tb.clk posedge before
disable tb.rst=1
Front held: if tb.valid=1 & tb.key[1]=0 -> 1 stable tb.front
Valid held: if tb.valid=1 & tb.key[1]=0 -> 1 expect tb.valid=1
Resume writes: if tb.ready=0 -> 1..2 expect tb.ready=1
Empty flag: if tb.level=0 -> 0 expect tb.valid=0`
export const streamRules = `clock tb.clk posedge before
disable tb.rst=1
M · VALID: if tb.m_valid=1 & tb.m_ready=0 -> 1 expect tb.m_valid=1
M · DATA: if tb.m_valid=1 & tb.m_ready=0 -> 1 stable tb.m_data
M · LAST: if tb.m_valid=1 & tb.m_ready=0 -> 1 stable tb.m_last
S · VALID: if tb.s_valid=1 & tb.s_ready=0 -> 1 expect tb.s_valid=1
S · DATA: if tb.s_valid=1 & tb.s_ready=0 -> 1 stable tb.s_data
S · LAST: if tb.s_valid=1 & tb.s_ready=0 -> 1 stable tb.s_last`

export const maxSource = 32768
export const english: T = (_, en) => en
export function readSource(text: string, t: T = english): string {
  if (text.trimStart().startsWith('{')) {
    try {
      const doc = JSON.parse(text)
      if (doc.version !== 1 || typeof doc.source !== 'string') throw Error()
      text = doc.source
    } catch {
      throw Error(t('请选择 WaveBoard 时序规则 JSON。', 'Expected WaveBoard property JSON.'))
    }
  }
  if (text.length > maxSource) throw Error(t('最多 32,768 个字符。', 'Limit: 32,768 characters.'))
  return text
}

type Term = { name: string; sample: (tick: number) => string; expected: string; invert: boolean }
export type Condition = Term[]
type Rule = {
  name: string
  when: Condition
  min: number
  max: number
  mode: 'expect' | 'hold' | 'stable' | 'known'
  then: Condition
}
export type Edge = 'posedge' | 'negedge'
export type SampleMode = 'before' | 'after'
type Spec = { clock: Signal; edge: Edge; sample: SampleMode; disable: Condition; rules: Rule[] }

export function parseRules(trace: Trace, source: string, t: T = english): Spec {
  const signals = new Map(trace.signals.map((s) => [s.id, s]))
  const rules: Rule[] = []
  let line = 0,
    clock: Signal | undefined,
    disable: Condition = []
  let edge: Edge = 'posedge',
    sample: SampleMode = 'before'
  function fail(msg: string): never {
    throw Error(t('第 ' + line + ' 行', 'Line ' + line) + ' · ' + msg)
  }
  function term(name: string, value: string, invert = false): Term {
    const match = /^(.+)\[(\d+)\]$/.exec(name)
    const base = signals.get(name)
    const signal = base ?? (match ? signals.get(match[1]) : undefined)
    if (!signal) return fail(t('找不到信号 ', 'Unknown signal ') + name)
    if (signal.width > 256) fail(t('信号超过 256 位', 'Signal exceeds 256 bits'))
    let offset = -1
    if (!base && match) {
      const [left, right] = signal.range ?? [signal.width - 1, 0]
      const pin = Number(match[2])
      if (pin < Math.min(left, right) || pin > Math.max(left, right))
        fail(t('位索引越界', 'Bit out of range'))
      offset = Math.abs(left - pin)
    }
    const sample = (tick: number) => {
      const bits = valueAt(signal, tick)
      return offset === -1 ? bits : bits[offset]
    }
    if (!/^(?:0x[0-9a-f]+|0b[01]+|\d+)$/i.test(value))
      fail(t('请填写无符号整数、0x 或 0b 值', 'Use unsigned decimal, 0x or 0b values'))
    try {
      return { name, invert, sample, expected: toBits(value, offset === -1 ? signal.width : 1) }
    } catch {
      return fail(t('数值超出位宽 ', 'Value out of range ') + value)
    }
  }
  function condition(text: string): Condition {
    const parts = text.trim().split(/\s*&\s*/)
    if (parts.length > 8) fail(t('每个条件最多 8 项', 'Up to 8 terms per condition'))
    return parts.map((part) => {
      const match = /^([^\s=!&]+)\s*(!=|==?)\s*(\S+)$/.exec(part)
      if (!match) return fail(t('条件格式应为 signal=1 & ready=0', 'Use signal=1 & ready=0'))
      return term(match[1], match[3], match[2] === '!=')
    })
  }
  for (const raw of readSource(source, t).split(/\r?\n/)) {
    line++
    const row = raw.trim()
    if (!row || row.startsWith('#')) continue
    if (row.length > 1024) fail(t('一行最多 1024 个字符', 'Maximum 1024 characters per line'))
    if (!clock) {
      const head = /^clock\s+(\S+)\s+(posedge|negedge)\s+(before|after)$/.exec(row)
      if (!head)
        return fail(
          t('首行示例 clock tb.clk posedge before', 'First line example: clock tb.clk posedge before'),
        )
      clock = signals.get(head[1])
      if (clock?.width !== 1) return fail(t('需要一位时钟信号 ', 'Expected a one-bit clock ') + head[1])
      edge = head[2] as Edge
      sample = head[3] as SampleMode
    } else if (/^disable\s+/.test(row) && !rules.length && !disable.length) {
      disable = condition(row.slice(8))
    } else {
      const m =
        /^([^:]{1,64}):\s*if\s+(.+?)\s*->\s*(\d+)(?:\.\.(\d+))?\s+(expect|hold|stable|known)\s+(.+)$/.exec(
          row,
        )
      if (!m)
        return fail(
          t(
            '请按 名称: if 条件 -> 1..3 expect 条件 填写',
            'Use name: if condition -> 1..3 expect condition',
          ),
        )
      const [, title, antecedent, lo, hi, mode, response] = m
      const min = Number(lo),
        max = Number(hi ?? lo),
        name = title.trim()
      if (min > max || max > 4096)
        fail(t('延迟范围为 0 到 4096 拍，起点不能大于终点', 'Use 0–4096 cycles, minimum first'))
      if (rules.length >= 32) fail(t('最多 32 条规则', 'Maximum 32 rules'))
      if (!name || rules.some((r) => r.name === name))
        fail(t('规则名称不能为空或重复', 'Use a unique rule name'))
      const when = antecedent.trim() === '*' ? [] : condition(antecedent)
      const then = mode === 'stable' || mode === 'known' ? [term(response, '0')] : condition(response)
      rules.push({ name, when, min, max, mode: mode as Rule['mode'], then })
    }
  }
  if (!clock || !rules.length)
    return fail(t('需要时钟和至少一条规则', 'Include a clock and at least one rule'))
  return { clock, edge, sample, disable, rules }
}

// Only definite transitions count. Refuse unknown clock intervals instead of
// silently interpreting a missing edge as an extra response cycle.
export function clockEdges(signal: Signal, edge: Edge, t: T = english) {
  const rising = edge === 'posedge'
  const times: number[] = []
  let prior = ''
  for (const { time, value } of signal.changes) {
    if (value !== '0' && value !== '1')
      throw Error(t('时钟存在 X/Z，无法确定周期', 'Clock contains X/Z. Cannot identify cycles.'))
    if (prior === (rising ? '0' : '1') && value === (rising ? '1' : '0')) times.push(time)
    if (times.length > 100_000)
      throw Error(t('时钟沿超过十万，请缩短仿真。', 'More than 100,000 clock edges. Shorten the trace.'))
    prior = value
  }
  return times
}
