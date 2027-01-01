import { indexAfter, valueAt, type Signal, type Trace, type Radix } from '../vcd.ts'

export type Segment = {
  trace: Trace
  rows: Signal[]
  start: number
  end: number
  time: number
  mark?: number
  radix?: Radix
  overrides?: Map<string, Radix>
}
export type Clip = Pick<Segment, 'rows' | 'start' | 'end' | 'trace'>
export const maxRows = 16
const limit = 12 * 1024 * 1024
const token = (s: string) =>
  s.length > 0 && s.length <= 4096 && !/[\u0000-\u0020\u007f\s]/.test(s) && s !== '$end'
function ref(s: Signal) {
  // Keep escaped names (including any literal bracket suffix) separate from bit selections.
  const parts = s.name.split(' ')
  if (
    !parts.every(token) ||
    parts.length > 2 ||
    (parts.length === 2 && (!parts[0].startsWith('\\') || !/^\[-?\d+\]$/.test(parts[1])))
  )
    throw Error('signal')
  return s.name + (s.range ? ' [' + s.range.join(':') + ']' : '')
}
export function bounds({ rows, trace, start, end }: Clip) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end > trace.end ||
    start >= end
  )
    throw Error('window')
  if (!rows.length || rows.length > maxRows || new Set(rows.map((s) => s.id)).size !== rows.length)
    throw Error('channels')
  if (!/^(?:1|10|100)(?:s|ms|us|ns|ps|fs)$/.test(trace.timescale)) throw Error('scale')
  let events = 0,
    bytes = 0
  const cuts = rows.map((s) => {
    const first = indexAfter(s.changes, start)
    const after = indexAfter(s.changes, end)
    const count = after - first
    events += count
    // Budget every event as if it had its own timestamp. Avoid expanding large aliases.
    bytes += (count + 1) * (s.width + 27)
    return { s, first, after }
  })
  return { cuts, events, large: events > 150000 || bytes > limit }
}
export function clipVCD(c: Clip) {
  const { start, end, trace } = c
  const { cuts, large } = bounds(c)
  if (large) throw Error('size')
  const out = [
    '$version WaveBoard $end',
    '$comment source ticks ' + start + ' through ' + end + ', t=0 at source tick ' + start + ' $end',
    '$timescale ' + trace.timescale + ' $end',
  ]
  type Tree = { decl: string[]; scope: Map<string, Tree> }
  const tree = (): Tree => ({ decl: [], scope: new Map() })
  const root = tree()
  const lanes = cuts.map(({ s, first, after }, i) => {
    const code = 'w' + i
    let node = root
    for (const part of s.scope ?? []) {
      if (!token(part)) throw Error('signal')
      if (!node.scope.has(part)) node.scope.set(part, tree())
      node = node.scope.get(part)!
    }
    node.decl.push('$var wire ' + s.width + ' ' + code + ' ' + ref(s) + ' $end')
    const emit = (v: string) => {
      if (!/^[01xz]+$/i.test(v) || v.length !== s.width) throw Error('signal')
      out.push(s.width === 1 ? v + code : 'b' + v + ' ' + code)
    }
    return { s, first, after, emit }
  })
  function emitScopes(node: Tree) {
    out.push(...node.decl)
    for (const [part, child] of node.scope) {
      out.push('$scope module ' + part + ' $end')
      emitScopes(child)
      out.push('$upscope $end')
    }
  }
  emitScopes(root)
  out.push('$enddefinitions $end', '#0', '$dumpvars')
  for (const { s, emit } of lanes) emit(valueAt(s, start))
  out.push('$end')
  // Merge the already sorted streams. A change exactly at the left boundary is in the dump.
  let last = start
  for (;;) {
    let next = Infinity
    for (const { s, first, after } of lanes)
      if (first < after) next = Math.min(next, s.changes[first].time)
    if (next > end) break
    if (next <= last || !Number.isSafeInteger(next)) throw Error('time')
    last = next
    out.push('#' + (next - start))
    for (const l of lanes)
      if (l.first < l.after && l.s.changes[l.first].time === next) l.emit(l.s.changes[l.first++].value)
  }
  if (last < end) out.push('#' + (end - start))
  return out.join('\n') + '\n'
}
