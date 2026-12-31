import { valueAt, formatValue, type Signal, type Trace } from '../vcd.ts'
export type Check = {
  signal: string
  kind: 'value' | 'stable' | 'known' | 'count'
  at: number
  until: number
  expected: string
}
export type Verdict = {
  passed: boolean
  time: number
  actual: string
  reason: 'pass' | 'missing' | 'range' | 'mismatch' | 'format' | 'unknown'
}
export const newCheck = (signal: string, at: number, expected: string): Check => ({
  signal,
  at,
  expected,
  kind: 'value',
  until: at,
})
// Hex output collapses a mixed nibble such as 1x00 to X. Preserve the exact
// pattern in reports, default expectations and both sides of a comparison.
export function checkValue(bits: string, binary = /[xz]/i.test(bits)) {
  return binary ? '0b' + bits.toUpperCase() : '0x' + formatValue(bits, 'hex')
}
export function toBits(expected: string, width: number) {
  const s = expected.trim().replaceAll('_', '').toLowerCase()
  let raw = ''
  if (/^0b[01xz?]+$/.test(s)) raw = s.slice(2)
  else if (/^0x[0-9a-fxz?]+$/.test(s))
    raw = [...s.slice(2)]
      .map((c) => (/[xz?]/.test(c) ? c.repeat(4) : parseInt(c, 16).toString(2).padStart(4, '0')))
      .join('')
  else if (/^-?\d+$/.test(s)) {
    const n = BigInt(s)
    if (n < -(1n << BigInt(width - 1))) throw Error('Out of range')
    raw = (n < 0n ? BigInt.asUintN(width, n) : n).toString(2)
  } else if (/^[xz?]$/.test(s)) raw = s.repeat(width)
  else throw Error('Invalid value')
  if (raw.length > width) {
    const extra = raw.slice(0, -width)
    // A single hexadecimal X, Z or ? also represents a partial top nibble.
    const partial =
      s.startsWith('0x') &&
      extra.length < 4 &&
      /^[xz?]/.test(raw) &&
      extra === raw[0].repeat(extra.length)
    if (!partial && /[^0]/.test(extra)) throw Error('Out of range')
  }
  return raw.slice(-width).padStart(width, '0')
}
export function checkTrace(trace: Trace, check: Check): Verdict {
  const { at, until, kind, signal, expected } = check
  const s = trace.signals.find((s) => s.id === signal)
  const fail = (reason: Verdict['reason'], actual = '—', time = at): Verdict => ({
    passed: false,
    time,
    actual,
    reason,
  })
  if (!s) return fail('missing')
  if (
    at > trace.end ||
    at < 0 ||
    !Number.isSafeInteger(at) ||
    (kind !== 'value' && (until > trace.end || until < at || !Number.isSafeInteger(until)))
  )
    return fail('range')
  const pass = (actual: string): Verdict => ({ passed: true, actual, time: at, reason: 'pass' })
  const first = valueAt(s, at)
  const show = checkValue
  if (kind === 'value') {
    try {
      const pattern = toBits(expected, s.width)
      if ([...pattern].some((b, i) => b !== '?' && b !== first[i])) return fail('mismatch', show(first))
      return pass(show(first))
    } catch {
      return fail('format')
    }
  }
  if (kind === 'known' && /[xz]/i.test(first)) return fail('unknown', show(first))
  let count = 0
  for (const change of s.changes) {
    if (change.time <= at) continue
    if (change.time > until) break
    if (kind === 'stable' && change.value !== first)
      return fail('mismatch', show(change.value), change.time)
    if (kind === 'known' && /[xz]/i.test(change.value))
      return fail('unknown', show(change.value), change.time)
    count++
  }
  if (kind === 'count') {
    if (!/^\d+$/.test(expected)) return fail('format')
    return count === Number(expected) ? pass(String(count)) : fail('mismatch', String(count))
  }
  return pass(show(first))
}

export type Difference = { id: string; time: number; before: string; after: string }
function compareOne(a: Signal, b: Signal, end: number): Difference | undefined {
  let i = 0,
    j = 0
  let previous = 'x'.repeat(a.width),
    next = 'x'.repeat(b.width)
  if (a.width !== b.width)
    return { id: a.id, time: 0, before: a.width + ' bit', after: b.width + ' bit' }
  for (;;) {
    const time = Math.min(a.changes[i]?.time ?? Infinity, b.changes[j]?.time ?? Infinity)
    if (time > end) return
    if (a.changes[i]?.time === time) previous = a.changes[i++].value
    if (b.changes[j]?.time === time) next = b.changes[j++].value
    if (previous !== next) {
      const binary = /[xz]/i.test(previous) || /[xz]/i.test(next)
      return { id: a.id, time, before: checkValue(previous, binary), after: checkValue(next, binary) }
    }
  }
}
export function differences(baseline: Trace, current: Trace) {
  if (baseline.timescale !== current.timescale) throw Error('Timescale mismatch')
  const other = new Map(current.signals.map((s) => [s.id, s]))
  const removed: string[] = [],
    diff: Difference[] = []
  const end = Math.min(baseline.end, current.end)
  let budget = 5e6
  for (const s of baseline.signals) {
    const next = other.get(s.id)
    if (!next) {
      removed.push(s.id)
      continue
    }
    if ((budget -= s.changes.length + next.changes.length) < 0) throw Error('Comparison limit exceeded')
    const delta = compareOne(s, next, end)
    if (delta) diff.push(delta)
    other.delete(s.id)
  }
  return { diff: diff.sort((a, b) => a.time - b.time), added: [...other.keys()], removed, end }
}
