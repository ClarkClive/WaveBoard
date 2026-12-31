import type { Signal, Trace } from '../vcd.ts'

export type Interval = { start: number; stop: number }
export type Overlay = {
  error?: 'scale' | 'end' | 'limit'
  matches: Map<string, { baseline: Signal; ranges: Interval[] }>
  edges: number[]
  skipped: string[]
  count: number
}

// Ranges are half open except when a mismatch includes the last recorded
// tick. Infinity represents "still different at capture end", including
// when the last transition is precisely on that tick.
function ranges(a: Signal, b: Signal, end: number, limit: number): Interval[] | undefined {
  const items: Interval[] = []
  let lastA = 'x'.repeat(a.width),
    lastB = lastA,
    i = 0,
    j = 0
  for (;;) {
    const at = Math.min(a.changes[i]?.time ?? Infinity, b.changes[j]?.time ?? Infinity)
    if (at > end) return items
    while (a.changes[i]?.time === at) lastA = a.changes[i++].value
    while (b.changes[j]?.time === at) lastB = b.changes[j++].value
    const last = items.at(-1)
    if (lastA === lastB) {
      if (last?.stop === Infinity) last.stop = at
    } else if (last?.stop !== Infinity) {
      if (items.length === limit) return
      items.push({ start: at, stop: Infinity })
    }
  }
}

function uniqueByPath(trace: Trace) {
  const paths = new Map<string, Signal | null>()
  for (const s of trace.signals) paths.set(s.path, paths.has(s.path) ? null : s)
  return paths
}

export function overlayOf(a: Trace, b: Trace, rows: Signal[]): Overlay {
  const empty = (error?: Overlay['error']): Overlay => ({
    error,
    matches: new Map(),
    edges: [],
    skipped: [],
    count: 0,
  })
  if (a.timescale !== b.timescale) return empty('scale')
  if (a.end !== b.end) return empty('end')
  const left = uniqueByPath(a),
    right = uniqueByPath(b),
    result = empty(),
    edges = new Set<number>()
  let budget = 2000000
  for (const s of rows) {
    const base = left.get(s.path)
    if (
      !base ||
      !right.get(s.path) ||
      base.id !== s.id ||
      base.width !== s.width ||
      base.pin !== s.pin ||
      base.range?.[0] !== s.range?.[0] ||
      base.range?.[1] !== s.range?.[1]
    ) {
      result.skipped.push(s.path)
      continue
    }
    if ((budget -= base.changes.length + s.changes.length) < 0) return empty('limit')
    const items = ranges(base, s, b.end, 20000 - result.count)
    if (!items) return empty('limit')
    result.matches.set(s.id, { baseline: base, ranges: items })
    for (const item of items) edges.add(item.start)
    result.count += items.length
  }
  result.edges = [...edges].sort((x, y) => x - y)
  return result
}
