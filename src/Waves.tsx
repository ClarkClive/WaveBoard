import { ClipStudio } from './clip/ClipStudio.tsx'
import type { Segment } from './clip/clip.ts'
import { Compare, type Capture } from './analysis/Compare.tsx'
import { overlayOf, type Interval } from './analysis/intervals.ts'
import { Overview } from './analysis/Overview.tsx'
import { Band } from './studio/Band.tsx'
import type { StreamReport } from './stream/index.ts'
import { useLayoutEffect, useEffect, useRef, useMemo, useState, memo } from 'react'
import {
  Activity,
  Binary,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRight,
  Scan,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Repeat2,
  SquareActivity,
  X,
  ZoomIn,
  ZoomOut,
  SkipBack,
  SkipForward,
  ScanLine,
} from 'lucide-react'
import {
  bitRange,
  formatValue,
  indexAfter,
  valueAt,
  type Radix,
  type Signal,
  type Trace,
} from './vcd.ts'
import { scaleInfo, type T } from './model.ts'
import { Inspector } from './analysis/Inspector.tsx'
import { formats, readSettings, writeSettings } from './analysis/preferences.ts'
import './analysis/waves.css'

const tint = (s: Signal, i: number) =>
  (
    ({
      clk: '#62d8bd',
      s_valid: '#69aaff',
      s_ready: '#6db9ed',
      s_data: '#89aeff',
      s_last: '#d0abfa',
      m_data: '#57d6b2',
      m_valid: '#52cdb6',
      m_ready: '#f4b973',
      m_last: '#b6a0fa',
    }) as Record<string, string>
  )[s.name] ?? colors[i % colors.length]
const colors = ['#5ae3b2', '#ac9afc', '#65baff', '#ffbd68', '#ec89bd', '#7ad6e4', '#bdde6c']
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(n, min))

// Limit dense traces to roughly two drawn transitions per screen pixel.
function paint(
  ctx: CanvasRenderingContext2D,
  s: Signal,
  start: number,
  span: number,
  w: number,
  h: number,
  color: string,
  radix: Radix,
) {
  const changes = s.changes
  ctx.font = '11px "JetBrains Mono",monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1.45
  const y0 = Math.round(h * 0.22) + 0.5,
    y1 = h - y0,
    mid = h / 2
  let idx = indexAfter(changes, start),
    x = 0,
    prev: number | undefined
  while (x < w) {
    const bits = changes[idx - 1]?.value ?? 'x'.repeat(s.width)
    const next = changes[idx]?.time ?? Infinity
    const edge = clamp(((next - start) * w) / span, x, w)
    const c = bits.includes('x') ? '#ff8587' : bits.includes('z') ? '#d5af84' : color
    ctx.strokeStyle = c
    ctx.fillStyle = c
    ctx.beginPath()
    if (s.width === 1) {
      const y = bits === '1' ? y0 : bits === '0' ? y1 : mid
      ctx.moveTo(x, prev ?? y)
      ctx.lineTo(x, y)
      ctx.lineTo(edge, y)
      ctx.stroke()
      if (y === y0) {
        ctx.globalAlpha = 0.075
        ctx.fillRect(x, y0, edge - x, y1 - y0)
        ctx.globalAlpha = 1
      }
      prev = y
    } else {
      const delta = Math.min(4, (edge - x) / 2)
      ctx.moveTo(x, mid)
      ctx.lineTo(x + delta, y0)
      ctx.lineTo(edge - delta, y0)
      ctx.lineTo(edge, mid)
      ctx.lineTo(edge - delta, y1)
      ctx.lineTo(x + delta, y1)
      ctx.closePath()
      ctx.globalAlpha = 0.08
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.stroke()
      if (edge - x > 14) {
        const str = formatValue(bits, radix)
        if (ctx.measureText(str).width + 10 < edge - x) ctx.fillText(str, (edge + x) / 2, mid + 0.5)
      }
    }
    if (edge >= w) break
    const old = idx
    idx++
    if (((changes[idx]?.time - start) * w) / span < edge + 0.55)
      idx = Math.max(idx, indexAfter(changes, start + ((edge + 0.55) * span) / w))
    if (idx > old + 1) {
      ctx.globalAlpha = 0.45
      ctx.fillRect(edge, y0, 1, y1 - y0)
      ctx.globalAlpha = 1
      prev = undefined
    }
    x = edge
  }
}

const Lane = memo(function Lane({
  ranges,
  s,
  start,
  span,
  radix,
  color,
}: {
  ranges?: Interval[]
  s: Signal
  start: number
  span: number
  radix: Radix
  color: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio, 3)
      el.width = w * ratio
      el.height = h * ratio
      const ctx = el.getContext('2d')!
      ctx.scale(ratio, ratio)
      if (ranges?.length) {
        ctx.fillStyle = '#ff52672c'
        for (const range of ranges) {
          if (range.start > start + span) break
          if (range.stop <= start) continue
          const left = clamp(((range.start - start) * w) / span, 0, w - 1)
          const right = Math.min(w, ((range.stop - start) * w) / span)
          ctx.fillRect(left, 0, Math.max(1, right - left), h)
          ctx.fillStyle = '#ff8299'
          ctx.fillRect(left, h - 2, Math.max(1, right - left), 2)
          ctx.fillStyle = '#ff52672c'
        }
      }
      paint(ctx, s, start, span, w, h, color, radix)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [s, start, span, color, radix, ranges])
  return <canvas ref={ref} aria-hidden="true" />
})

type Props = {
  captures?: Capture[]
  trace: Trace
  t: T
  now: number
  running: boolean
  onToggle: () => void
  loop: boolean
  setLoop: (v: boolean) => void
  speed: number
  setSpeed: (v: number) => void
  seek: (v: number) => void
  step: (v: boolean) => void
  add: () => void
  rows: Signal[]
  remove: (id: string) => void
  expanded: boolean
  expand: () => void
  stream?: StreamReport
  pinpoint?: { id: string }
  compact?: boolean
  sessionKey?: string
}

export default function Waves(props: Props) {
  return <WavePanel {...props} key={props.sessionKey} />
}

function WavePanel({
  captures,
  t,
  trace,
  now,
  running,
  onToggle,
  loop,
  setLoop,
  speed,
  setSpeed,
  seek,
  step,
  rows,
  add,
  remove,
  expanded,
  expand,
  compact,
  pinpoint,
  stream,
  sessionKey,
}: Props) {
  const [clip, setClip] = useState<Segment>()
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (pinpoint) scroller.current?.scrollTo(0, 0)
  }, [pinpoint])
  const count = rows.length + (stream ? 1 : 0)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !count || expanded || !compact) return
    const small = matchMedia('(max-width:840px)')
    const resize = () => {
      if (small.matches) el.style.removeProperty('--row')
      else
        el.style.setProperty('--row', clamp(Math.floor((el.clientHeight - 26) / count), 31, 43) + 'px')
    }
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(resize)
    })
    observer.observe(el)
    small.addEventListener('change', resize)
    resize()
    return () => {
      cancelAnimationFrame(frame)
      small.removeEventListener('change', resize)
      observer.disconnect()
      el.style.removeProperty('--row')
    }
  }, [count, compact, expanded])
  const fullView = !!captures && (!compact || expanded)
  const savedCapture = captures?.find((c) => c.serial === -1)?.trace
  const [reference, choose] = useState(savedCapture ? -1 : 0)
  useEffect(() => {
    choose(savedCapture ? -1 : 0)
  }, [savedCapture])
  const baseline = fullView ? captures?.find((c) => c.serial === reference)?.trace : undefined
  const comparison = useMemo(
    () => (baseline ? overlayOf(baseline, trace, rows) : undefined),
    [baseline, trace, rows],
  )
  const { end } = trace
  const { format, unit, mult } = scaleInfo(trace.timescale)
  const [settings, setSettings] = useState(() => readSettings(sessionKey, trace))
  const { radix, overrides, mark, active } = settings
  const selected = rows.find((s) => s.id === active)
  const setActive = (id?: string) => setSettings((prev) => ({ ...prev, active: id }))
  const setMark = (time?: number) => setSettings((prev) => ({ ...prev, mark: time }))
  useEffect(() => {
    if (sessionKey) writeSettings(sessionKey, trace, settings)
  }, [sessionKey, trace, settings])
  const [view, setView] = useState({ start: 0, span: end || 1 })
  const [go, setGo] = useState(false)
  const [hover, setHover] = useState<number>()
  const [width, setWidth] = useState(800)
  const plot = useRef<HTMLDivElement>(null)
  const { span } = view
  const start = clamp(
    now < view.start
      ? Math.floor(now / span) * span
      : now > view.start + span
        ? Math.floor(now / span) * span
        : view.start,
    0,
    Math.max(end - span, 0),
  )
  const at = (time: number) => ((time - start) / span) * 100 + '%'
  useLayoutEffect(() => {
    const obs = new ResizeObserver(() => setWidth(plot.current!.clientWidth))
    obs.observe(plot.current!)
    return () => obs.disconnect()
  }, [])
  function zoom(factor: number) {
    const next = clamp(Math.round(span * factor), 1, end || 1)
    setView({ start: clamp(Math.round(now - next / 2), 0, end - next), span: next })
  }
  const rough = span / Math.max(1, Math.floor(width / 88))
  const power = 10 ** Math.floor(Math.log10(rough))
  const tick = Math.max(1, ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10) * power)
  const ticks = Array.from({ length: Math.ceil(span / tick) + 1 }, (_, i) =>
    Math.round((Math.ceil(start / tick) + i) * tick),
  ).filter((v, i, a) => v <= start + span && v !== a[i - 1])
  function timeAt(x: number) {
    const rect = plot.current!.getBoundingClientRect()
    return clamp(Math.round(start + ((x - rect.left) / rect.width) * span), start, start + span)
  }
  const controls = [
    [SkipBack, t('回到起点 (Home)', 'Start (Home)'), () => seek(0)],
    [ChevronLeft, t('上一个时间点 (←)', 'Previous timestamp (←)'), () => step(false)],
    [
      running ? Pause : Play,
      running ? t('暂停 (空格)', 'Pause (Space)') : t('播放 (空格)', 'Play (Space)'),
      onToggle,
    ],
    [ChevronRight, t('下一个时间点 (→)', 'Next timestamp (→)'), () => step(true)],
    [SkipForward, t('跳到末尾 (End)', 'End (End)'), () => seek(end)],
  ] as const
  return (
    <section
      className={'panel waves wb-waves' + (expanded ? ' full' : compact ? ' wb-compact' : '')}
      aria-label={t('波形分析', 'Waveforms')}
    >
      <div className="wavebar">
        <h2>
          <Activity />
          {t('波形分析', 'Waveforms')}
        </h2>
        <div className="transport">
          {controls.map(([Icon, name, fn], i) => (
            <button
              key={i}
              className={i === 2 ? 'play' : i === 0 || i === 4 ? 'jump' : ''}
              aria-label={name}
              title={name}
              onClick={fn}
              disabled={!end}
            >
              <Icon size={i === 2 ? 16 : 18} fill={i === 2 ? 'currentColor' : 'none'} />
            </button>
          ))}
          <button
            title={t('循环播放', 'Loop')}
            aria-label={t('循环播放', 'Loop')}
            aria-pressed={loop}
            onClick={() => setLoop(!loop)}
          >
            <Repeat2 />
          </button>
          <label className="select speed">
            <select
              aria-label={t('回放速度', 'Playback speed')}
              value={speed}
              onChange={(e) => setSpeed(+e.target.value)}
            >
              {[0.1, 0.25, 0.5, 1, 2, 4, 8].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        </div>
        <div className="timestamp">
          {go ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const input = e.currentTarget.elements.namedItem('time') as HTMLInputElement
                seek(Math.round(+input.value / mult))
                setGo(false)
              }}
            >
              <input
                type="number"
                aria-label={t('跳转时间', 'Go to time')}
                name="time"
                min="0"
                max={end * mult}
                step={mult}
                autoFocus
                required
                defaultValue={now * mult}
                onBlur={() => setGo(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setGo(false)
                }}
              />
              {unit}
            </form>
          ) : (
            <button title={t('点击输入时间', 'Click to go to time')} onClick={() => setGo(true)}>
              {format(now)}
            </button>
          )}
          <span> / {format(end)}</span>
        </div>
        <div className="tools">
          <button className="outline add" onClick={add} aria-label={t('添加信号', 'Add signals')}>
            <Plus />
            {t('添加信号', 'Add signals')}
          </button>
          <button
            title={t('信号分析', 'Signal inspector')}
            aria-label={t('信号分析', 'Signal inspector')}
            aria-pressed={!!selected}
            disabled={!rows.length}
            onClick={() => setActive(selected ? undefined : rows[0]?.id)}
          >
            <ScanLine />
          </button>
          <i />
          <button
            aria-label={t('缩小', 'Zoom out')}
            title={t('缩小', 'Zoom out')}
            onClick={() => zoom(2)}
            disabled={span >= end}
          >
            <ZoomOut />
          </button>
          <button
            aria-label={t('放大', 'Zoom in')}
            title={t('放大', 'Zoom in')}
            onClick={() => zoom(0.5)}
            disabled={span <= 1}
          >
            <ZoomIn />
          </button>
          <button
            aria-label={t('适应窗口', 'Fit trace')}
            title={t('适应窗口', 'Fit trace')}
            onClick={() => zoom(Infinity)}
          >
            <ChevronsLeftRight />
          </button>
          {(!compact || expanded) && (
            <button
              data-testid="open-clip"
              aria-label={t('导出波形片段', 'Export waveform clip')}
              title={t('导出波形片段 · SVG / PNG / VCD', 'Export waveform clip · SVG / PNG / VCD')}
              disabled={!end || !rows.length}
              onClick={() => {
                if (running) onToggle()
                setClip({
                  trace,
                  rows,
                  start,
                  end: Math.min(end, start + span),
                  time: now,
                  mark,
                  radix,
                  overrides,
                })
              }}
            >
              <Scan />
            </button>
          )}
          <button
            aria-label={t('切换全屏波形', 'Toggle full waveforms')}
            title={t('切换全屏波形', 'Toggle full waveforms')}
            onClick={expand}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      {clip && <ClipStudio segment={clip} t={t} close={() => setClip(undefined)} />}
      {fullView && !!captures?.length && (
        <Compare
          captures={captures}
          current={reference}
          result={comparison}
          {...{ choose, now, rows, seek, t, format }}
        />
      )}
      {selected && (
        <Inspector
          key={selected.id}
          signal={selected}
          t={t}
          now={now}
          timescale={trace.timescale}
          mark={mark}
          setMark={setMark}
          seek={seek}
          close={() => setActive()}
          base={radix}
          override={overrides.get(selected.id)}
          setOverride={(next) => {
            const changes = new Map(overrides)
            if (next) changes.set(selected.id, next)
            else changes.delete(selected.id)
            setSettings({ ...settings, overrides: changes })
          }}
        />
      )}
      <div className="scroll-lanes" ref={scroller}>
        <div className="lanes">
          <div className="channels">
            <div className="axis-name">
              <span>{t('信号', 'Signal')}</span>
              <label className="select">
                <select
                  aria-label={t('显示进制', 'Radix')}
                  value={radix}
                  onChange={(e) => setSettings({ ...settings, radix: e.target.value as Radix })}
                >
                  {formats.map((v) => (
                    <option key={v} value={v}>
                      {v.toUpperCase()}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            </div>
            {stream && (
              <div
                className="d-annotation-title"
                title={t(
                  '序号表示传输，Ⅱ 表示阻塞，! 表示异常。选择周期跳到沿前取样时刻。',
                  'Transfer index, Ⅱ stall, ! issue. Select a cycle to seek its setup sample.',
                )}
              >
                <span>M_AXIS</span>
                <code>{t('传输', 'Beat')}</code>
              </div>
            )}
            {rows.map((s, i) => {
              const color = tint(s, i)
              const override = overrides.get(s.id)
              const value = formatValue(valueAt(s, now), override ?? radix)
              const duplicate = rows.some((other) => other !== s && other.name === s.name)
              return (
                <div
                  className={'channel' + (selected === s ? ' wb-selected' : '')}
                  key={s.id}
                  title={s.path + ' = ' + value}
                >
                  <button
                    className="wb-signal"
                    data-diff={comparison?.matches.get(s.id)?.ranges.length || undefined}
                    type="button"
                    aria-pressed={selected === s}
                    aria-label={t('分析 ', 'Analyze ') + s.path}
                    onClick={() => setActive(selected === s ? undefined : s.id)}
                  >
                    {s.width === 1 ? <SquareActivity color={color} /> : <Binary color={color} />}
                    <span>
                      {duplicate ? s.path : s.name}
                      {bitRange(s) && <small> {bitRange(s)}</small>}
                    </span>
                    {override && <small className="wb-override">{override.toUpperCase()}</small>}
                    <code style={{ color }}>{value}</code>
                  </button>
                  <button
                    onClick={() => {
                      if (selected === s) setActive()
                      remove(s.id)
                    }}
                    title={t('移除', 'Remove')}
                    aria-label={t('移除 ', 'Remove ') + s.path}
                  >
                    <X size={14} />
                  </button>
                </div>
              )
            })}
          </div>
          <div
            className="plot"
            ref={plot}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              const n = timeAt(e.clientX)
              setHover(undefined)
              if (e.shiftKey) {
                setMark(n === mark ? undefined : n)
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
              seek(n)
            }}
            onPointerMove={(e) => {
              const n = timeAt(e.clientX)
              if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(n)
              else if (e.pointerType === 'mouse') setHover(n)
            }}
            onPointerLeave={() => setHover(undefined)}
            onDoubleClick={(e) => {
              if (!e.shiftKey) zoom(0.5)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              setMark(undefined)
            }}
          >
            <div className="ruler" />
            {ticks.map((v) => (
              <div className="gridline" key={v} style={{ left: at(v) }}>
                {Math.abs(now - v) > (span * 65) / width && (
                  <span
                    style={{
                      transform:
                        v > start + span * 0.94
                          ? 'translateX(-100%)'
                          : v < start + span * 0.06
                            ? 'none'
                            : 'translateX(-50%)',
                    }}
                  >
                    {format(v)}
                  </span>
                )}
              </div>
            ))}
            {stream && <Band report={stream} {...{ t, start, span, width, seek }} />}
            {rows.map((s, i) => (
              <div className={'lane' + (selected === s ? ' wb-selected' : '')} key={s.id}>
                <Lane
                  ranges={comparison?.matches.get(s.id)?.ranges}
                  s={s}
                  start={start}
                  span={span}
                  color={tint(s, i)}
                  radix={overrides.get(s.id) ?? radix}
                />
              </div>
            ))}
            {mark !== undefined && mark >= start && mark <= start + span && (
              <div className="marker" style={{ left: at(mark) }} />
            )}
            {hover !== undefined &&
              hover >= start &&
              hover <= start + span &&
              Math.abs(hover - now) > (span * 75) / width && (
                <div className="cursor hover" style={{ left: at(hover) }}>
                  <span>{format(hover)}</span>
                </div>
              )}
            <div className="cursor" style={{ left: at(now) }}>
              <span
                style={{
                  left:
                    clamp(((now - start) / span) * width, 42, width - 42) -
                    ((now - start) / span) * width,
                }}
              >
                {format(now)}
              </span>
            </div>
          </div>
        </div>
      </div>
      {!rows.length && (
        <div className="wb-no-signals">
          <button onClick={add}>
            <Plus />
            {t('选择要分析的信号', 'Choose signals to inspect')}
          </button>
        </div>
      )}
      {fullView && !!end && !!rows.length && (
        <Overview {...{ rows, end, start, span, now, seek, setView, t, format }} />
      )}
      {span < end && (
        <input
          className="pan"
          aria-label={t('移动视窗', 'Pan')}
          type="range"
          min={0}
          max={end - span}
          value={start}
          onChange={(e) => {
            const n = +e.target.value
            setView({ start: n, span })
            seek(n + now - start)
          }}
        />
      )}
      <div className="wave-foot">
        <span>
          {rows.length} / {trace.signals.length} {t('个信号', 'signals')}
        </span>
        <span>
          {t('时间精度', 'Timescale')} {trace.timescale}
        </span>
        {mark !== undefined ? (
          <button
            className="measure"
            title={t('参考游标', 'Reference') + ' · ' + format(mark)}
            onClick={() => setMark(undefined)}
          >
            Δ {format(Math.abs(now - mark))}
            <X size={14} />
          </button>
        ) : (
          <span className="hint">
            {t(
              '点击信号分析 · 拖动定位 · Shift + 单击测量时间差',
              'Click a signal to inspect · Drag to seek · Shift + click to measure Δt',
            )}
          </span>
        )}
      </div>
    </section>
  )
}
