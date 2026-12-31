import { indexAfter, type Signal } from '../vcd.ts'

export const binCount = 140
export type Activity = { bins: number[]; peak: number; total: number }
export type View = { start: number; span: number }
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))

// Half-open equal-duration bins; the final bin includes the end tick.
// Compute integer boundaries exactly even for long picosecond recordings.
function boundaries(end: number) {
  return Array.from({ length: binCount - 1 }, (_, i) =>
    end <= Number.MAX_SAFE_INTEGER / binCount
      ? Math.ceil((end * (i + 1)) / binCount)
      : Number((BigInt(end) * BigInt(i + 1) + BigInt(binCount - 1)) / BigInt(binCount)),
  )
}

// The parser coalesces consecutive identical values and resolves delta cycles.
// The first record establishes a value, even when it occurs after tick zero.
// Each visible channel counts separately, including aliases of another row.
export function activity(rows: readonly Signal[], end: number): Activity {
  const bins = Array<number>(binCount).fill(0)
  if (end > 0) {
    const cuts = boundaries(end)
    for (const { changes } of rows) {
      if (changes.length <= 1) continue
      let first = 1
      for (let bin = 0; bin < binCount && first < changes.length; bin++) {
        const last = bin === binCount - 1 ? end : cuts[bin] - 1
        if (changes[first].time > last) continue
        const next = indexAfter(changes, last)
        bins[bin] += next - first
        first = next
      }
    }
  }
  return { bins, peak: Math.max(...bins), total: bins.reduce((n, count) => n + count, 0) }
}

// The workspace rebuilds the rows array on each seek. VCD changes arrays are
// immutable, so a new wrapper alone must not cause a new histogram scan.
export function activityReader() {
  let previous: Signal['changes'][] = []
  let length = -1
  let result: Activity | undefined
  return (rows: readonly Signal[], end: number) => {
    if (
      result &&
      length === end &&
      rows.length === previous.length &&
      rows.every((s, i) => s.changes === previous[i])
    )
      return result
    previous = rows.map((s) => s.changes)
    length = end
    result = activity(rows, end)
    return result
  }
}

export function pointerTick(x: number, left: number, width: number, end: number) {
  if (width <= 0 || end <= 0) return 0
  return Math.round(clamp((x - left) / width, 0, 1) * end)
}

export function dragView(anchor: number, current: number, end: number) {
  const start = clamp(Math.round(Math.min(anchor, current)), 0, end)
  const last = clamp(Math.round(Math.max(anchor, current)), 0, end)
  if (start === last) return
  const span = last - start
  return { view: { start, span }, cursor: start + Math.floor(span / 2) }
}

export function keyAction(
  key: string,
  now: number,
  span: number,
  end: number,
): { cursor: number; view?: View } | undefined {
  const cursor = clamp(Math.round(now), 0, end)
  const jump = Math.max(1, Math.round(end / 10))
  switch (key) {
    case 'Home':
      return { cursor: 0 }
    case 'End':
      return { cursor: end }
    case 'PageUp':
      return { cursor: Math.min(end, cursor + jump) }
    case 'PageDown':
      return { cursor: Math.max(0, cursor - jump) }
    case 'ArrowRight':
    case 'ArrowUp':
      return { cursor: Math.min(end, cursor + 1) }
    case 'ArrowLeft':
    case 'ArrowDown':
      return { cursor: Math.max(0, cursor - 1) }
    case '0':
      return { cursor, view: { start: 0, span: end || 1 } }
    case '+':
    case '=':
    case '-': {
      const next = clamp(key === '-' ? Math.round(span * 2) : Math.floor(span / 2), 1, end || 1)
      return {
        cursor,
        view: { start: clamp(cursor - Math.floor(next / 2), 0, Math.max(0, end - next)), span: next },
      }
    }
  }
}
