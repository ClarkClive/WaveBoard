import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChartColumn, Maximize } from 'lucide-react'
import type { T } from '../model.ts'
import type { Signal } from '../vcd.ts'
import { activityReader, binCount, dragView, keyAction, pointerTick, type View } from './overview.ts'
import './overview.css'

type Props = {
  rows: Signal[]
  end: number
  start: number
  span: number
  now: number
  seek: (v: number) => void
  setView: (v: View) => void
  t: T
  format: (v: number) => string
}
type Anchor = { id: number; tick: number; x: number }
type Hover = { tick: number; bin: number }

export function Overview({ rows, end, start, span, now, seek, setView, t, format }: Props) {
  const read = useMemo(() => activityReader(), [])
  const levels = read(rows, end)
  const bars = useMemo(
    () =>
      levels.bins
        .map((n, i) => {
          if (!n) return ''
          const height = Math.max(1.2, (44 * n) / levels.peak)
          return 'M' + (10 * i + 1) + ' 48v-' + height + 'h8v' + height + 'Z'
        })
        .join(''),
    [levels],
  )
  const anchor = useRef<Anchor | undefined>(undefined)
  const [hover, inspect] = useState<Hover>()
  const [range, preview] = useState<View>()
  const percent = (time: number) => Math.max(0, Math.min(100, (100 * time) / (end || 1))) + '%'
  const visible = range ?? { start, span }
  const reset = () => setView({ start: 0, span: end || 1 })
  const title = t('信号活动概览', 'Signal activity overview')
  const hint = t('点击定位 · 拖选缩放', 'Click to seek · Drag to zoom')
  const keys = t('方向键移动游标，+ 和 − 缩放，0 复位', 'Arrows move the cursor, + and − zoom, 0 resets')
  const unit = t('次变化', 'changes')
  function point(e: PointerEvent<HTMLDivElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const tick = pointerTick(e.clientX, left, width, end)
    const bin = Math.min(
      binCount - 1,
      Math.max(0, Math.floor((binCount * (e.clientX - left)) / (width || 1))),
    )
    return { tick, bin }
  }
  function selection(e: PointerEvent<HTMLDivElement>, tick: number) {
    const origin = anchor.current
    if (origin && Math.abs(e.clientX - origin.x) >= 4) return dragView(origin.tick, tick, end)
  }
  function cancel() {
    anchor.current = undefined
    preview(undefined)
    inspect(undefined)
  }
  return (
    <div className="wb-overview" data-testid="wave-overview">
      <div className="wb-overview-label">
        <div>
          <ChartColumn />
          <strong>{t('信号活动', 'Activity')}</strong>
          <button
            data-testid="overview-reset"
            disabled={!end || (!start && span >= end)}
            onClick={reset}
            aria-label={t('重置概览范围', 'Reset overview range')}
            title={t('显示完整波形 (0)', 'Fit entire trace (0)')}
          >
            <Maximize />
          </button>
        </div>
        <small
          title={t(
            '按显示通道分别计数，不含初始赋值',
            'Counted per displayed channel, excluding initialization',
          )}
        >
          {rows.length} {t('通道', 'channels')} · {levels.total.toLocaleString()} {unit}
        </small>
      </div>
      <div
        className="wb-overview-track"
        data-testid="overview-track"
        role="slider"
        tabIndex={end ? 0 : -1}
        aria-disabled={!end}
        aria-label={title}
        aria-description={hint + '. ' + keys}
        aria-valuemin={0}
        aria-valuemax={end}
        aria-valuenow={now}
        aria-valuetext={format(now)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && anchor.current) {
            e.preventDefault()
            cancel()
            return
          }
          if (e.altKey || e.metaKey || e.ctrlKey || !end) return
          const action = keyAction(e.key, now, span, end)
          if (!action) return
          e.preventDefault()
          e.stopPropagation()
          cancel()
          if (action.view) setView(action.view)
          if (action.cursor !== now) seek(action.cursor)
        }}
        onPointerDown={(e) => {
          if (!end || e.button !== 0 || !e.isPrimary || anchor.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          e.currentTarget.focus({ preventScroll: true })
          const pos = point(e)
          anchor.current = { id: e.pointerId, tick: pos.tick, x: e.clientX }
          inspect(pos)
        }}
        onPointerMove={(e) => {
          if (!end || !e.isPrimary) return
          const pos = point(e)
          inspect(pos)
          if (anchor.current?.id === e.pointerId) preview(selection(e, pos.tick)?.view)
        }}
        onPointerUp={(e) => {
          if (anchor.current?.id !== e.pointerId) return
          const pos = point(e)
          const picked = selection(e, pos.tick)
          cancel()
          if (picked) setView(picked.view)
          seek(picked?.cursor ?? pos.tick)
        }}
        onPointerCancel={(e) => {
          if (anchor.current?.id === e.pointerId) cancel()
        }}
        onLostPointerCapture={(e) => {
          if (anchor.current?.id === e.pointerId) cancel()
        }}
        onPointerLeave={() => {
          if (!anchor.current) inspect(undefined)
        }}
      >
        <div className="wb-overview-plot" aria-hidden="true">
          <svg viewBox="0 0 1400 50" preserveAspectRatio="none">
            <path
              d="M140 0v50M280 0v50M420 0v50M560 0v50M700 0v50M840 0v50M980 0v50M1120 0v50M1260 0v50"
              stroke="#233143"
              strokeWidth="1"
            />
            <path d={bars} fill="#489e9e" />
            {hover && (
              <rect x={hover.bin * 10} y={0} width={10} height={50} fill="#d4e9ff" opacity={0.24} />
            )}
          </svg>
          <i
            className={'wb-overview-window' + (range ? ' picking' : '')}
            data-testid="overview-window"
            data-start={visible.start}
            data-span={visible.span}
            style={{ left: percent(visible.start), width: end ? percent(visible.span) : '100%' }}
          />
          <i className="wb-overview-now" style={{ left: percent(now) }} />
        </div>
        <div className="wb-overview-axis" aria-hidden="true">
          <span>{format(0)}</span>
          <span>
            {range
              ? format(range.start) + ' – ' + format(range.start + range.span)
              : hover
                ? format(hover.tick) + ' · ' + levels.bins[hover.bin] + ' ' + unit
                : start || span < end
                  ? format(start) + ' – ' + format(start + span)
                  : hint}
          </span>
          <span>{format(end)}</span>
        </div>
      </div>
    </div>
  )
}
