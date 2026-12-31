import { useDeferredValue, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { type Radix, type Signal, bitRange } from '../vcd.ts'
import { cycleAt, findEvents, frequency, neighbors, searchBits, type EventKind } from './timing.ts'
import { formats } from './preferences.ts'

type InspectorProps = {
  signal: Signal
  t: T
  now: number
  timescale: string
  base: Radix
  override?: Radix
  setOverride: (next?: Radix) => void
  mark?: number
  setMark: (time?: number) => void
  seek: (time: number) => void
  close: () => void
}

export function Inspector({
  signal,
  t,
  now,
  timescale,
  base,
  override,
  setOverride,
  mark,
  setMark,
  seek,
  close,
}: InspectorProps) {
  const [kind, setKind] = useState<EventKind>('change')
  const [query, setQuery] = useState('')
  const radix = override ?? base
  const bits = useMemo(
    () => (kind === 'value' ? searchBits(query, signal.width, radix) : undefined),
    [kind, query, signal.width, radix],
  )
  const target = useDeferredValue(bits)
  const matches = useMemo(() => findEvents(signal, kind, target), [signal, kind, target])
  const { previous, next } = neighbors(matches, now)
  const cycle = cycleAt(signal, now)
  const { format } = scaleInfo(timescale)
  const pin =
    mark === now
      ? t('清除参考游标', 'Clear reference cursor')
      : t('在此设置参考游标', 'Set reference cursor here')
  const path = signal.path + (bitRange(signal) ? ' ' + bitRange(signal) : '')
  const invalid = kind === 'value' && !bits
  const prevLabel = t('上一个匹配点', 'Previous match')
  const nextLabel = t('下一个匹配点', 'Next match')

  return (
    <div className="wb-inspector" role="region" aria-label={t('分析所选信号', 'Inspect signal')}>
      <div className="wb-inspect-name">
        <code title={path}>{path}</code>
        <select
          aria-label={t('独立进制', 'Signal radix')}
          value={override ?? ''}
          onChange={(e) => setOverride((e.target.value || undefined) as Radix | undefined)}
        >
          <option value="">
            {t('默认', 'Auto')} · {base.toUpperCase()}
          </option>
          {formats.map((v) => (
            <option key={v} value={v}>
              {v.toUpperCase()}
            </option>
          ))}
        </select>
      </div>
      <div className="wb-inspect-search">
        <select
          aria-label={t('跳转条件', 'Find event')}
          value={kind}
          onChange={(e) => setKind(e.target.value as EventKind)}
        >
          <option value="change">{t('数值变化', 'Any value')}</option>
          {signal.width === 1 && (
            <>
              <option value="rise">{t('上升沿', 'Rising edge')}</option>
              <option value="fall">{t('下降沿', 'Falling edge')}</option>
            </>
          )}
          <option value="unknown">{t('包含 X/Z', 'Contains X/Z')}</option>
          <option value="value">{t('等于', 'Equals')}</option>
        </select>
        {kind === 'value' && (
          <input
            aria-label={t('查找数值', 'Find value')}
            autoFocus
            value={query}
            spellCheck={false}
            maxLength={8192}
            aria-invalid={invalid && !!query}
            placeholder={radix.toUpperCase()}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || target !== bits) return
              const time = e.shiftKey ? previous : next
              if (time !== undefined) seek(time)
            }}
          />
        )}
        <button
          disabled={previous === undefined || target !== bits}
          aria-label={prevLabel}
          title={previous === undefined ? prevLabel : prevLabel + ' · ' + format(previous)}
          onClick={() => previous !== undefined && seek(previous)}
        >
          <ChevronLeft />
        </button>
        <button
          disabled={next === undefined || target !== bits}
          aria-label={nextLabel}
          title={next === undefined ? nextLabel : nextLabel + ' · ' + format(next)}
          onClick={() => next !== undefined && seek(next)}
        >
          <ChevronRight />
        </button>
        <small>
          {invalid
            ? query
              ? t('值无效', 'Invalid')
              : '—'
            : target !== bits
              ? '…'
              : matches.length + t(' 处', ' hits')}
        </small>
      </div>
      {signal.width === 1 && (
        <div
          className="wb-cycle"
          title={t('光标所在的完整上升沿周期', 'Complete rising-edge cycle at cursor')}
        >
          {cycle ? (
            <>
              <span>
                {t('周期', 'Period')} <b>{format(cycle.period)}</b>
              </span>
              <span>
                {t('高电平', 'High')} <b>{format(cycle.high)}</b>
              </span>
              <span>
                {t('占空比', 'Duty')} <b>{cycle.duty}%</b>
              </span>
              <b>{frequency(cycle.period, timescale)}</b>
            </>
          ) : (
            t('光标处无完整周期', 'No full cycle at cursor')
          )}
        </div>
      )}
      <div className="wb-inspect-actions">
        <button
          title={pin}
          aria-label={pin}
          aria-pressed={mark !== undefined}
          onClick={() => setMark(mark === now ? undefined : now)}
        >
          <MapPin />
        </button>
        <button
          title={t('关闭分析', 'Close inspector')}
          aria-label={t('关闭分析', 'Close inspector')}
          onClick={close}
        >
          <X />
        </button>
      </div>
    </div>
  )
}
