import { memo, useMemo } from 'react'
import type { StreamReport } from '../stream/index.ts'
import { scaleInfo, type T } from '../model.ts'

type Props = {
  report: StreamReport
  t: T
  start: number
  span: number
  width: number
  seek: (n: number) => void
}
// Interval ending at each active edge, with labels based on the actual setup
// sample. Never imply a transfer at the middle of a cycle. Coalesce far-out
// views by pixel and retain the first failure, then the first stall.
export const Band = memo(function Band({ report, t, start, span, width, seek }: Props) {
  const bands = useMemo(() => {
    const samples = report.samples
    const max = Math.max(12, Math.floor(width / 8))
    const marks = new Set(report.errors.map((e) => e.time))
    const { format } = scaleInfo(report.timescale)
    const left = (time: number) => Math.max(0, Math.min(1, (time - start) / span))
    const bins = new Map<
      number,
      { x: number; right: number; time: number; rank: number; label: string; tip: string }
    >()
    for (let j = 0; j < samples.length; j++) {
      const sample = samples[j]
      const { edge, time, m } = sample
      if (edge < start) continue
      const prev = samples[j - 1]?.edge ?? edge - ((samples[1]?.edge ?? edge * 2) - edge)
      if (prev > start + span) break
      if (m.state === 'idle' && !marks.has(time)) continue
      const x = left(prev),
        right = left(edge)
      if (right <= x) continue
      const rank = marks.has(time) || m.state === 'unknown' ? 3 : m.state === 'blocked' ? 2 : 1
      const label = rank === 3 ? '!' : rank === 2 ? 'Ⅱ' : String(m.index).padStart(2, '0')
      const state =
        rank === 3 ? t('异常', 'Issue') : rank === 2 ? t('阻塞', 'Stall') : t('传输', 'Transfer')
      const tip =
        state + ' · ' + format(edge) + ' · ' + m.data + ' · ' + t('采样', 'Sample') + ' ' + format(time)
      const key = Math.floor(x * max),
        old = bins.get(key)
      if (!old || old.rank < rank) bins.set(key, { x: old?.x ?? x, right, time, rank, label, tip })
      else old.right = right
    }
    return Array.from(bins.values())
  }, [report, start, span, width, t])
  return (
    <div className="d-annotations" data-testid="stream-band">
      {bands.map((b) => (
        <button
          key={b.time}
          className={'level-' + b.rank}
          style={{ left: b.x * 100 + '%', width: (b.right - b.x) * 100 + '%' }}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => seek(b.time)}
          title={b.tip}
          aria-label={b.tip}
        >
          {(b.right - b.x) * width >= 18 ? b.label : ''}
        </button>
      ))}
    </div>
  )
})
