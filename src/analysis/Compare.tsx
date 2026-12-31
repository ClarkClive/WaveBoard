import { ChevronLeft, ChevronRight, GitCompareArrows, SkipBack } from 'lucide-react'
import { formatValue, valueAt, type Signal, type Trace } from '../vcd.ts'
import type { T } from '../model.ts'
import type { Overlay } from './intervals.ts'
import './compare.css'

export type Capture = { name: string; serial: number; trace: Trace }

export function Compare({
  captures,
  current,
  choose,
  result,
  now,
  rows,
  seek,
  t,
  format,
}: {
  captures: Capture[]
  current: number
  choose: (n: number) => void
  result?: Overlay
  now: number
  rows: Signal[]
  seek: (n: number) => void
  t: T
  format: (tick: number) => string
}) {
  const edges = result?.edges ?? []
  const i = edges.findIndex((n) => n >= now)
  const previous = edges[i === -1 ? edges.length - 1 : i - 1],
    next = edges.find((n) => n > now)
  const diffs: string[] = []
  for (const row of rows) {
    const matched = result?.matches.get(row.id)
    if (!matched) continue
    const a = valueAt(matched.baseline, now),
      b = valueAt(row, now)
    if (a === b) continue
    const radix = /[xz]/.test(a + b) ? 'bin' : 'hex'
    diffs.push(row.path + '  ' + formatValue(a, radix) + ' → ' + formatValue(b, radix))
  }
  const error = result?.error
  const message =
    error === 'end'
      ? t('采集时长不同', 'Durations differ')
      : error === 'scale'
        ? t('时间精度不同', 'Timescales differ')
        : t('超出对比上限，请减少信号', 'Comparison limit reached. Select fewer signals.')
  return (
    <div className="wave-compare" data-testid="wave-compare">
      <label>
        <GitCompareArrows size={16} />
        {t('波形对比', 'Compare')}
        <select
          aria-label={t('对比基准', 'Compare against')}
          value={current}
          onChange={(e) => choose(+e.target.value)}
        >
          <option value={0}>{t('选择历史运行…', 'Choose a run…')}</option>
          {captures.map((c) => (
            <option key={c.serial} value={c.serial}>
              {c.serial === -1 ? t('已保存', 'Saved') : '#' + c.serial} · {c.name}
            </option>
          ))}
        </select>
      </label>
      {!result ? (
        <span>
          {t(
            '对比当前显示的信号，标出数值不同的时间段。',
            'Highlight value differences on visible channels.',
          )}
        </span>
      ) : error ? (
        <span role="status">{message}</span>
      ) : (
        <>
          <span
            title={
              result.skipped.length
                ? t(
                    '路径不唯一、缺失或位宽与位序不一致',
                    'Ambiguous or missing path, width or range mismatch',
                  ) +
                  '\n' +
                  result.skipped.join('\n')
                : undefined
            }
          >
            {result.matches.size}/{rows.length} {t('已匹配', 'matched')}
            {result.skipped.length > 0 && ' · ' + result.skipped.length + t(' 条已跳过', ' skipped')}
          </span>
          {result.matches.size > 0 && (
            <>
              <b className={result.count ? 'diff' : ''}>
                {result.count} {t('段差异', 'intervals')}
              </b>
              <button
                aria-label={t('首个差异', 'First difference')}
                title={t('首个差异', 'First difference')}
                disabled={!edges.length}
                onClick={() => seek(edges[0])}
              >
                <SkipBack />
              </button>
              <button
                aria-label={t('上一处差异', 'Previous difference')}
                disabled={previous == null}
                onClick={() => seek(previous!)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label={t('下一处差异', 'Next difference')}
                disabled={next == null}
                onClick={() => seek(next!)}
              >
                <ChevronRight />
              </button>
              <code data-testid="wave-delta" title={diffs.join('\n')}>
                {format(now)} ·{' '}
                {diffs.length
                  ? diffs[0] + (diffs.length > 1 ? '  +' + (diffs.length - 1) : '')
                  : t('匹配信号一致', 'Matched signals agree')}
              </code>
            </>
          )}
        </>
      )}
    </div>
  )
}
