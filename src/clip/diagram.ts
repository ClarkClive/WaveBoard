import { formatValue, valueAt, type Radix, type Signal } from '../vcd.ts'
import { scaleInfo } from '../model.ts'
import { bounds, type Segment } from './clip.ts'

export type Drawing = Segment & { title: string; note: string; paper: boolean }
const xml = (s: string) =>
  s
    .replace(/[\uD800-\uDFFF]/gu, '�')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
const round = (v: number) => Math.round(v * 100) / 100
const typeface = 'ui-monospace, Consolas, monospace'
const short = (s: string, n: number) => {
  const points = Array.from(s)
  return points.length > n ? '…' + points.slice(1 - n).join('') : s
}
const width = 1260,
  left = 250,
  right = width - 44,
  track = right - left
export function plotTick(fraction: number, start: number, end: number) {
  const f = Math.max(0, Math.min(1, (fraction * width - left) / track))
  return start + Math.round(f * (end - start))
}
// Skip directly to the next occupied pixel for long traces. The binary
// search uses the same projection as the renderer, even near 2^53 ticks.
export function activityColumns(s: Signal, first: number, after: number, x: (t: number) => number) {
  const result: number[] = []
  let i = first
  while (i < after) {
    const column = Math.round(x(s.changes[i].time))
    result.push(column)
    i++
    if (i >= after || Math.round(x(s.changes[i].time)) !== column) continue
    let high = after
    while (i < high) {
      const mid = i + Math.floor((high - i) / 2)
      if (Math.round(x(s.changes[mid].time)) === column) i = mid + 1
      else high = mid
    }
  }
  return result
}
// Choose integer 1/2/5 × 10ⁿ graduations aligned with the input time base.
// The title carries the exact limits even for a very narrow crop.
export function graduations(start: number, end: number, labelSize: number) {
  const bins = Math.max(2, Math.floor(track / Math.max(86, (labelSize + 2) * 9)))
  const rough = (end - start) / bins
  const base = 10 ** Math.max(0, Math.floor(Math.log10(rough)))
  const interval = base * ([1, 2, 5, 10].find((n) => n * base >= rough) ?? 10)
  const anchor = Math.ceil(start / interval) * interval
  return Array.from({ length: bins + 2 }, (_, i) => anchor + interval * i).filter(
    (t) => t >= start && t <= end,
  )
}
const light = {
  bg: '#ffffff',
  alt: '#f5f8fc',
  ink: '#152d4d',
  muted: '#516781',
  grid: '#d7e3ef',
  a: '#0761cb',
  b: '#b5500a',
  x: '#be264c',
  z: '#66599c',
  palette: ['#007763', '#3264c1', '#7046bf', '#a4560d', '#00758c', '#b1326b'],
}
const dark = {
  bg: '#111925',
  alt: '#152131',
  ink: '#eff6ff',
  muted: '#b2c5dd',
  grid: '#314158',
  a: '#82b9ff',
  b: '#ffc270',
  x: '#ff7198',
  z: '#bcb9fc',
  palette: ['#52debf', '#89aeff', '#c7a1ff', '#ffbf72', '#6ce3f6', '#f49cc5'],
}

export function diagram(d: Drawing) {
  const { trace, start, end, rows, time, mark, title, note, paper } = d
  const { cuts } = bounds(d)
  const theme = paper ? light : dark
  const { format } = scaleInfo(trace.timescale)
  const span = end - start
  const x = (t: number) => round(left + track * ((t - start) / span))
  const signedAt = (n: number) => n >= start && n <= end
  const markers = [
    { value: mark, type: 'A', color: theme.a },
    { value: time, type: 'B', color: theme.b },
  ].filter(({ value }) => value !== undefined && signedAt(value))
  const two = markers.length === 2
  const delta = two ? '     Δ ' + format(Math.abs(time - mark!)) : ''
  const summary = markers.map((m) => m.type + '  ' + format(m.value!)).join('     ') + delta
  const rangeLabel =
    format(start) + '   —   ' + format(end) + '     /     ' + trace.timescale + ' per tick'
  const stacked = rangeLabel.length + summary.length > 116
  const top = stacked ? 173 : 148,
    step = 53,
    bottom = top + step * rows.length
  const height = bottom + 64
  const parts: string[] = []
  const rect = (x: number, y: number, w: number, h: number, color: string, attrs = '') =>
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" ${attrs}/>`)
  const text = (
    tx: number,
    ty: number,
    label: string,
    fill: string,
    size = 14,
    anchor = 'start',
    bold = false,
    mono = true,
  ) =>
    parts.push(
      `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-family="${mono ? typeface : 'system-ui,sans-serif'}" font-size="${size}" font-weight="${bold ? 650 : 450}" fill="${fill}" xml:space="preserve">${xml(label)}</text>`,
    )
  const path = (d: string, stroke: string, w = 1, attrs = '') =>
    parts.push(`<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="none" ${attrs}/>`)
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    '<title>' + xml(title) + '</title>',
  )
  rect(0, 0, width, height, theme.bg)
  rect(34, 28, 6, 50, theme.a, 'rx="3"')
  text(56, 49, title, theme.ink, 24, 'start', true, false)
  text(56, 77, rangeLabel, theme.muted, 15)
  text(right, 42, 'WAVEBOARD   /   TIMING', theme.muted, 15, 'end', true)
  text(stacked ? 56 : right, stacked ? 103 : 76, summary, theme.ink, 15, stacked ? 'start' : 'end', true)
  path('M34 ' + (top - 49) + 'H' + right, theme.grid)
  for (let i = 0; i < rows.length; i += 2)
    rect(26, top + step * i, right - 14, step, theme.alt, 'rx="4"')
  if (two)
    rect(
      x(Math.min(mark!, time)),
      top,
      round(Math.abs(x(mark!) - x(time))),
      bottom - top,
      theme.a,
      'opacity=".055"',
    )
  const ticks = graduations(start, end, format(end).length)
  text(40, top - 16, 'SIGNAL', theme.muted, 13, 'start', true)
  for (const t of ticks) {
    path(`M${x(t)} ${top}V${bottom}`, theme.grid)
    text(
      x(t),
      top - 16,
      format(t),
      theme.muted,
      13,
      x(t) > right - 4 * format(t).length ? 'end' : 'middle',
    )
  }
  let dense = false
  function draw(s: Signal, i: number, first: number, after: number, radix: Radix) {
    const y = top + step * i,
      mid = y + 26
    const color = theme.palette[i % theme.palette.length]
    const name = s.path
    const label = short(name, /[^ -~]/.test(name) ? 11 : 21)
    parts.push('<g><title>' + xml(name) + '</title>')
    text(40, mid - 2, label, theme.ink, 15, 'start', true)
    text(
      40,
      mid + 16,
      s.width +
        'b · ' +
        radix.toUpperCase() +
        (signedAt(time) ? '   B ' + short(formatValue(valueAt(s, time), radix), 10) : ''),
      theme.muted,
      12,
    )
    const level = (v: string) => mid + (v === '1' ? -13 : v === '0' ? 13 : 0)
    let prev = start,
      value = valueAt(s, start)
    for (let j = first; j <= after; j++) {
      const at = j === after ? end : s.changes[j].time
      const a = x(prev),
        b = x(at),
        len = b - a
      const ink = value.includes('x') ? theme.x : value.includes('z') ? theme.z : color
      if (s.width === 1) {
        const next = j < after ? s.changes[j].value : value
        path(`M${a} ${level(value)}H${b}`, ink, 2, value === 'z' ? 'stroke-dasharray="5 4"' : '')
        if (next !== value) path(`M${b} ${level(value)}V${level(next)}`, ink, 1.7)
        if (len > 25 && /[xz]/.test(value))
          text((a + b) / 2, mid - 5, value.toUpperCase(), ink, 12, 'middle')
      } else {
        const k = Math.min(len / 2, 5)
        const l = round(a + k),
          r = round(b - k)
        const poly = `M${a} ${mid}L${l} ${mid - 13}H${r}L${b} ${mid} ${r} ${mid + 13}H${l}Z`
        parts.push(
          `<path d="${poly}" fill="${ink}" fill-opacity=".065" stroke="${ink}" stroke-width="1.7"/>`,
        )
        if (len > 25) {
          const str = formatValue(value, radix)
          if (str.length * 9 + 16 < len) text(round((a + b) / 2), mid + 5, str, ink, 14, 'middle', true)
        }
      }
      if (j < after) {
        prev = at
        value = s.changes[j].value
      }
    }
    parts.push('</g>')
  }
  // Group unresolved activity into columns, never fake a stable level by downsampling.
  for (const [i, { s, first, after }] of cuts.entries()) {
    if (after - first > track || s.width * (1 + after - first) > 512000) {
      dense = true
      const y = top + step * i + 26
      text(40, y - 2, short(s.path, /[^ -~]/.test(s.path) ? 11 : 21), theme.ink, 15, 'start', true)
      text(40, y + 16, 'ACTIVITY · ' + (after - first), theme.muted, 12)
      const columns = activityColumns(s, first, after, x)
      path(Array.from(columns, (c) => `M${c} ${y - 13}v26`).join(''), theme.muted, 1)
    } else draw(s, i, first, after, d.overrides?.get(s.id) ?? d.radix ?? 'hex')
  }
  for (const m of markers) {
    const ax = x(m.value!)
    path(`M${ax} ${top}V${bottom + 4}`, m.color, 1.7, 'stroke-dasharray="6 3"')
    const shifted = two && Math.abs(x(time) - x(mark!)) < 32
    const firstMarker = mark! <= time ? 'A' : 'B'
    const cx = ax + (shifted ? (m.type === firstMarker ? -15 : 15) : 0)
    rect(cx - 11, bottom + 6, 22, 21, m.color, 'rx="5"')
    text(cx, bottom + 21, m.type, theme.bg, 14, 'middle', true)
  }
  text(40, bottom + 45, note || 'WaveBoard', theme.muted, 15, 'start', false, false)
  return { svg: parts.join('') + '</svg>', width, height, dense }
}
