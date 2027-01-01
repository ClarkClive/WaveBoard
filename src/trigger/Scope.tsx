import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Scissors } from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { checkValue } from '../studio/verification.ts'
import { bitRange, valueAt, type Signal, type Trace } from '../vcd.ts'
import {
  nextAfterTimeout,
  sampledAt,
  span,
  type TriggerConfig,
  type Scan,
  type Capture,
  type Outcome,
} from './engine.ts'

export type LinkTools = {
  seek: (time: number) => void
  clip: (rows: Signal[], start: number, end: number, time: number, mark?: number) => void
}
export type View = { t: T; trace: Trace; config: TriggerConfig; result: Scan }
export const outcomes = (t: T): Record<Outcome, string> => ({
  hit: t('命中', 'Hit'),
  timeout: t('超时', 'Timeout'),
  unknown: t('不确定', 'Unknown'),
  pending: t('未决', 'Pending'),
})
function columns(count: number, event: Capture, narrow: boolean) {
  const context = narrow ? 1 : 3
  const side = narrow ? 2 : 3
  const left = Math.max(0, event.arm - context)
  const right = Math.min(count - 1, event.stop + context)
  const list: number[] = []
  for (let i = left; i <= right; i++) {
    if (event.stop - event.arm > side * 2 && i === event.arm + side) {
      list.push(-1)
      i = event.stop - side
    } else list.push(i)
  }
  return list
}
function Lane({ s, ticks, format }: { s: Signal; ticks: number[]; format: (n: number) => string }) {
  const values = ticks.map((t) => (t === -1 ? '' : valueAt(s, t)))
  return (
    <>
      <div className="tg-lane-label" title={s.path + bitRange(s)}>
        {s.name}
      </div>
      <div className="tg-lane">
        {values.map((bits, i) => {
          if (!bits)
            return (
              <span className="tg-break" key={i}>
                ⋯
              </span>
            )
          const label = s.width === 1 ? bits.toUpperCase() : checkValue(bits)
          const title = s.path + ' · ' + format(ticks[i]) + ' · ' + label
          const changed = !!values[i - 1] && values[i - 1] !== bits
          if (s.width === 1) {
            return (
              <div
                className={'tg-wire tg-bit-' + bits + (changed ? ' tg-transition' : '')}
                title={title}
                aria-label={title}
                key={i}
              >
                {bits !== '0' && bits !== '1' ? label : ''}
              </div>
            )
          }
          if (values[i - 1] === bits) return null
          let count = 1
          while (values[i + count] === bits) count++
          return (
            <div
              className={'tg-block' + (/[xz]/.test(bits) ? ' tg-undefined' : '')}
              style={{ gridColumn: 'span ' + count }}
              title={title}
              key={i}
            >
              <span>{label.replace(/^0x/, '')}</span>
            </div>
          )
        })}
      </div>
    </>
  )
}
export function Scope({
  t,
  trace,
  result,
  event,
  config,
  clip,
  seek,
}: View & LinkTools & { event: Capture }) {
  const { rows, edges } = result
  const [narrow, compact] = useState(false)
  const indices = columns(edges.length, event, narrow)
  const next = nextAfterTimeout(result, config, event)
  const ticks = indices.map((i) => (i === -1 ? -1 : sampledAt(edges[i], config.phase)))
  const { format, unit } = scaleInfo(trace.timescale)
  const { start, end, time } = span(trace, result, event, config.hold)
  const marker = useRef<HTMLDivElement>(null)
  const arm = edges[event.arm]
  const label = outcomes(t)[event.kind]
  const sequence = !!config.b.length
  const endMarker = sequence && event.arm !== event.stop
  const channels = rows.slice(1)
  const endText = event.kind === 'hit' ? 'B' : label
  const totalWait = event.stop - event.arm
  const pre = config.phase === 'before'
  const jump = t('打开波形', 'Open waves')
  const endSample = sampledAt(time, config.phase)
  useLayoutEffect(() => {
    const pane = marker.current
    if (!pane) return
    const size = () => compact(pane.clientWidth > 0 && pane.clientWidth < 540)
    size()
    const observer = new ResizeObserver(size)
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const pane = marker.current
    if (pane) pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2
  }, [event, narrow])
  return (
    <section className="tg-panel tg-focus" data-testid="trigger-scope">
      <div className="tg-current">
        <div className="tg-interval">
          <button type="button" title={jump} data-testid="trigger-arm" onClick={() => seek(arm)}>
            <b>A</b>
            {format(arm)}
            <ArrowUpRight />
          </button>
          {endMarker && (
            <>
              <span>
                {totalWait} {t('拍', 'cy')}
              </span>
              <button
                type="button"
                title={jump}
                className={'tg-end tg-' + event.kind}
                data-testid="trigger-stop"
                onClick={() => seek(time)}
              >
                <b>{endText}</b>
                {format(time)}
                <ArrowUpRight />
              </button>
            </>
          )}
          {!endMarker && sequence && <strong className="tg-pending">{label}</strong>}
        </div>
        <button
          type="button"
          className="tg-action"
          data-testid="trigger-clip"
          aria-label={t('导出片段', 'Export clip')}
          onClick={() => clip(rows, start, end, time, endMarker ? arm : undefined)}
          title={format(start) + ' – ' + format(end)}
        >
          <Scissors />
          <span>{t('导出片段', 'Export clip')}</span>
        </button>
      </div>
      <div ref={marker} className="tg-sample-wrap">
        <div
          className="tg-sample-grid"
          style={
            {
              '--tg-cols': indices.length,
              '--tg-gutter': narrow ? '64px' : '94px',
              minWidth: (narrow ? indices.length * 29 + 64 : indices.length * 43 + 102) + 'px',
            } as React.CSSProperties
          }
        >
          <div className="tg-lane-label">
            {config.edge === 'posedge' ? '↑' : '↓'} {unit}
          </div>
          <div className="tg-ticks">
            {indices.map((i) => {
              if (i < 0)
                return (
                  <span key={i} className="tg-break">
                    ⋯
                  </span>
                )
              const edge = edges[i]
              const hint = t('时钟沿', 'Clock edge') + ' · ' + format(edge)
              return (
                <button type="button" key={i} aria-label={hint} title={hint} onClick={() => seek(edge)}>
                  {format(edge).split(' ')[0]}
                </button>
              )
            })}
          </div>
          <div className="tg-guides" aria-hidden="true">
            {indices.map((i) => (
              <div
                key={i}
                className={
                  i === -1
                    ? 'tg-cut'
                    : i === event.arm
                      ? 'tg-marker-a'
                      : i === event.stop
                        ? 'tg-marker-b tg-' + event.kind
                        : i > event.arm && i < event.stop
                          ? 'tg-window'
                          : ''
                }
              />
            ))}
          </div>
          {channels.map((s) => (
            <Lane key={s.id} {...{ s, ticks, format }} />
          ))}
          {!channels.length && <Lane s={rows[0]} {...{ ticks, format }} />}
        </div>
      </div>
      <div className="tg-sample-footer">
        <span>
          {t('每格一拍', '1 cycle / cell')} ·{' '}
          {pre ? t('沿前采样', 'Before edge') : t('沿后采样', 'After edge')}
          {indices.includes(-1) && t(' · ⋯ 省略中间拍', ' · ⋯ interior omitted')}
        </span>
        <button type="button" data-testid="trigger-sample" onClick={() => seek(endSample)}>
          {t('末次采样', 'Last sample')} {format(endSample)} <ArrowUpRight />
        </button>
      </div>
      {event.kind === 'pending' && (
        <p className="tg-info">
          {t('波形已结束，等待窗口尚未完整记录。', 'Trace ended before the window closed.')}
        </p>
      )}
      {event.kind === 'timeout' &&
        (next ? (
          <div className="tg-info tg-hint">
            <span>
              {t(
                '超出等待窗口。A 后第 ' + next.distance + ' 拍观察到 B。',
                'Outside the window, B was observed ' + next.distance + ' cycles after A.',
              )}
            </span>
            <button type="button" data-testid="trigger-late" onClick={() => seek(next.edge)}>
              {format(next.edge)}
              <ArrowUpRight />
            </button>
          </div>
        ) : (
          <p className="tg-info">
            {t(
              '等待窗口内没有采到 B。可加宽窗口或打开波形检查后续采样。',
              'No B within this window. Widen it or inspect subsequent samples in Waves.',
            )}
          </p>
        ))}
      {event.firstUnknown !== undefined && (
        <p className="tg-info">
          {t(
            'B 含不确定样本，不能排除更早的匹配。首次出现在 ',
            'Uncertain B samples may hide an earlier match. First seen at ',
          )}
          {format(sampledAt(edges[event.firstUnknown], config.phase))}
          {t('。', '.')}
        </p>
      )}
    </section>
  )
}
