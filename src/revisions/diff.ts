import type { Draft, DesignFile } from '../studio/project.ts'

export type Change = {
  type: 'file' | 'settings' | 'stimulus' | 'checks' | 'suite'
  name: string
  before: string
  after: string
  status: 'added' | 'removed' | 'modified'
  oldRole?: DesignFile['role']
  newRole?: DesignFile['role']
}
type Group = Exclude<Change['type'], 'file'>
const plain = (rows: string[]) => (rows.length ? rows.join('\n') + '\n' : '')
function groups(p: Draft): Record<Group, string> {
  const suite = p.suite
  return {
    stimulus: plain(
      p.stimulus.map(
        (s) => s.time + '  ' + s.port.toUpperCase() + '  0x' + s.value.toString(16).toUpperCase(),
      ),
    ),
    checks: plain(p.checks.map((c) => JSON.stringify([c.kind, c.signal, c.at, c.until, c.expected]))),
    suite: suite ? plain([JSON.stringify([suite.signal, suite.at, suite.sample]), suite.cases]) : '',
    settings: plain([
      ...(
        [
          'name',
          'top',
          'bench',
          'mode',
          'timeout',
          'clock',
          'duration',
          'device',
          'clockSignal',
          'hardwarePeriod',
          'pulseBpm',
        ] as const
      ).map((k) => k + ' = ' + JSON.stringify(p[k] ?? null)),
      ...Object.keys(p.pins)
        .sort()
        .map((pin) => 'pin ' + pin + ' = ' + JSON.stringify(p.pins[pin])),
    ]),
  }
}

// The current editor tab is UI state. It is restored, but does not mark the design as changed.
export function changes(before: Draft, after: Draft): Change[] {
  const left = new Map(before.files.map((f) => [f.name, f]))
  const right = new Map(after.files.map((f) => [f.name, f]))
  const delta: Change[] = []
  for (const name of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(name),
      b = right.get(name)
    if (a?.text === b?.text && a?.role === b?.role) continue
    delta.push({
      type: 'file',
      name,
      before: a?.text ?? '',
      after: b?.text ?? '',
      status: !a ? 'added' : !b ? 'removed' : 'modified',
      oldRole: a?.role,
      newRole: b?.role,
    })
  }
  const a = groups(before),
    b = groups(after)
  // File order can affect preprocessing. Compare common files separately from additions.
  const seqA = [...left.keys()].filter((k) => right.has(k))
  const seqB = [...right.keys()].filter((k) => left.has(k))
  if (seqA.some((k, i) => seqB[i] !== k)) {
    a.settings += plain(seqA.map((name) => 'source ' + name))
    b.settings += plain(seqB.map((name) => 'source ' + name))
  }
  for (const type of Object.keys(a) as Group[]) {
    if (a[type] !== b[type])
      delta.push({
        type,
        name: type,
        before: a[type],
        after: b[type],
        status: !a[type] ? 'added' : !b[type] ? 'removed' : 'modified',
      })
  }
  return delta
}

export const maxDiffChars = 512 * 1024
export const maxDiffLines = 8000
export const maxCells = 1_500_000
export const maxVisibleRows = 300
export type Line = { kind: 'same' | 'remove' | 'add'; text: string; left?: number; right?: number }
export type Diff =
  | { limited: 'size' | 'lines' | 'complexity' }
  | { limited: false; rows: Line[]; added: number; removed: number }

// Keep line endings. A final newline or CRLF-only change must remain visible.
function lines(text: string) {
  const result: string[] = []
  let start = 0
  while (start < text.length) {
    if (result.length >= maxDiffLines) return
    const end = text.indexOf('\n', start)
    const next = end === -1 ? text.length : end + 1
    result.push(text.slice(start, next))
    start = next
  }
  return result
}

// Exact line LCS on the changed middle. The prefix/suffix cutoff handles a small
// edit in a long source cheaply. Decline oversized jobs instead of inventing counts.
export function diffLines(before: string, after: string): Diff {
  if (Math.max(before.length, after.length) > maxDiffChars) return { limited: 'size' }
  const a = lines(before),
    b = lines(after)
  if (!a || !b) return { limited: 'lines' }
  let from = 0,
    endA = a.length,
    endB = b.length
  while (from < endA && from < endB && a[from] === b[from]) from++
  while (endA > from && endB > from && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const stride = endB - from + 1,
    cells = (endA - from + 1) * stride
  if (cells > maxCells) return { limited: 'complexity' }
  const ids = new Map<string, number>()
  function intern(line: string) {
    if (!ids.has(line)) ids.set(line, ids.size)
    return ids.get(line)!
  }
  const aa = a.slice(from, endA).map(intern),
    bb = b.slice(from, endB).map(intern)
  const lengths = new Uint16Array(cells)
  for (let i = aa.length - 1; i >= 0; i--) {
    for (let j = bb.length - 1; j >= 0; j--) {
      const k = i * stride + j
      lengths[k] =
        aa[i] === bb[j] ? 1 + lengths[k + stride + 1] : Math.max(lengths[k + stride], lengths[k + 1])
    }
  }
  const rows: Line[] = []
  let i = 0,
    j = 0,
    added = 0,
    removed = 0
  while (i < endA || j < endB) {
    if (i < endA && j < endB && a[i] === b[j]) {
      rows.push({ kind: 'same', text: a[i], left: ++i, right: ++j })
      continue
    }
    const k = (i - from) * stride + (j - from)
    if (i < endA && (j === endB || lengths[k + stride] >= lengths[k + 1])) {
      rows.push({ kind: 'remove', text: a[i], left: ++i })
      removed++
    } else {
      rows.push({ kind: 'add', text: b[j], right: ++j })
      added++
    }
  }
  while (i < a.length) rows.push({ kind: 'same', text: a[i], left: ++i, right: ++j })
  return { limited: false, rows, added, removed }
}

export type DisplayRow = Line | { kind: 'gap'; count: number }
export function contextRows(rows: Line[]) {
  const result: DisplayRow[] = []
  let hidden = 0
  for (let i = 0; i < rows.length; i++) {
    if (
      rows[i].kind === 'same' &&
      !rows.slice(Math.max(0, i - 2), i + 3).some((r) => r.kind !== 'same')
    ) {
      hidden++
      continue
    }
    if (hidden) {
      result.push({ kind: 'gap', count: hidden })
      hidden = 0
    }
    result.push(rows[i])
  }
  if (hidden) result.push({ kind: 'gap', count: hidden })
  return { visible: result.slice(0, maxVisibleRows), truncated: result.length > maxVisibleRows }
}
