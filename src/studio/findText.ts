import { MAX_PROJECT_BYTES, type DesignFile } from './project.ts'

export type FileScope = 'all' | DesignFile['role']
export type FindOptions = { role?: FileScope; caseSensitive?: boolean; wholeWord?: boolean }
export type FindPart = { text: string; highlight: boolean }
export type FindRow = { file: string; line: number; parts: FindPart[] }
type Group = { file: string; role: DesignFile['role']; offset: number; count: number }
export type FindResults = {
  rows: FindRow[]
  groups: Group[]
  truncated: boolean
  problem?: 'query' | 'size'
}

// Bound work on *live* editor contents too, before the project's save-time
// byte limit runs. No valid 2 MiB UTF-8 project can exceed this many code units.
// One navigation target per line. Limit visible DOM nodes even on huge hex dumps.
export const FIND_LIMITS = { query: 180, rows: 240, left: 32, right: 64, marks: 8 } as const

function context(text: string, start: number, end: number, at: number, length: number, marker: RegExp) {
  let left = Math.max(start, at - FIND_LIMITS.left)
  let right = Math.min(end, at + length + FIND_LIMITS.right)
  // Never cut a Unicode surrogate pair at an ellipsis.
  if (left > start && /[\uDC00-\uDFFF]/.test(text[left])) left--
  if (right < end && /[\uDC00-\uDFFF]/.test(text[right])) right++
  const parts: FindPart[] = []
  let prefix = (left > start ? '…' : '') + text.slice(left, at).trimStart()
  let position = at
  // Include one neighbour on each side so boundary checks on the preview
  // have the same context as those on the whole document.
  const base = Math.max(start, at - 1)
  const snippet = text.slice(base, Math.min(end, right + 1))
  marker.lastIndex = at - base
  for (let n = 0; n < FIND_LIMITS.marks; n++) {
    const hit = marker.exec(snippet)
    if (!hit || base + hit.index + length > right) break
    const index = base + hit.index
    if (prefix || position < index)
      parts.push({ text: prefix + text.slice(position, index), highlight: false })
    prefix = ''
    parts.push({ text: hit[0], highlight: true })
    position = index + length
    if (n + 1 === FIND_LIMITS.marks) right = position
  }
  const suffix = text.slice(position, right).trimEnd() + (right < end ? '…' : '')
  if (suffix) parts.push({ text: suffix, highlight: false })
  return parts
}

/** Literal, single-line search in editor order. No user-supplied regex syntax.
 * Boundaries include Verilog's dollar signs, digits and underscores. */
export function findText(
  files: readonly DesignFile[],
  query: string,
  options: FindOptions = {},
): FindResults {
  const results: FindResults = { rows: [], groups: [], truncated: false }
  if (!query) return results
  if (query.length > FIND_LIMITS.query || /[\n\r]/.test(query)) return { ...results, problem: 'query' }
  const scope = files.filter((f) => !options.role || options.role === 'all' || f.role === options.role)
  if (scope.reduce((n, f) => n + f.text.length, 0) > MAX_PROJECT_BYTES)
    return { ...results, problem: 'size' }
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const literal = options.wholeWord ? '(?<![a-zA-Z0-9_$])' + escaped + '(?![a-zA-Z0-9_$])' : escaped
  const re = new RegExp(literal, options.caseSensitive ? 'gu' : 'giu')
  const marker = new RegExp(re)
  for (const { name: file, text, role } of scope) {
    const offset = results.rows.length
    let line = 1,
      start = 0,
      cursor = 0
    re.lastIndex = 0
    for (let hit = re.exec(text); hit; hit = re.exec(text)) {
      if (results.rows.length === FIND_LIMITS.rows) {
        results.truncated = true
        break
      }
      // Count line breaks in one forward pass. Avoid allocating an array for
      // every line of a multi-megabyte source or rescanning earlier lines.
      while (cursor < hit.index) {
        const ch = text.charCodeAt(cursor++)
        if (ch === 13 || ch === 10) {
          if (ch === 13 && text.charCodeAt(cursor) === 10) cursor++
          start = cursor
          line++
        }
      }
      cursor = re.lastIndex
      while (cursor < text.length && text.charCodeAt(cursor) !== 10 && text.charCodeAt(cursor) !== 13)
        cursor++
      const parts = context(text, start, cursor, hit.index, hit[0].length, marker)
      results.rows.push({ file, line, parts })
      re.lastIndex = cursor
    }
    const count = results.rows.length - offset
    if (count) results.groups.push({ file, role, offset, count })
    if (results.truncated) break
  }
  return results
}
