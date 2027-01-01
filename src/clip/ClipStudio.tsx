import { useMemo, useState } from 'react'
import { Clock, Download, Check, Layers3, Sun, Moon, ArrowLeftRight } from 'lucide-react'
import { Dialog } from '../Dialogs.tsx'
import { scaleInfo, type T } from '../model.ts'
import { bounds, clipVCD, maxRows, type Segment } from './clip.ts'
import { diagram, plotTick } from './diagram.ts'
import './clip.css'

function save(body: Blob, name: string) {
  const url = URL.createObjectURL(body)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

async function raster(image: string) {
  const img = new Image()
  img.src = image
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 2 * img.naturalWidth
  c.height = 2 * img.naturalHeight
  const ctx = c.getContext('2d')
  if (!ctx) throw Error()
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((data) => (data ? resolve(data) : reject()), 'image/png'),
  )
}

function timeField(str: string, mult: number) {
  if (!/^\d{1,20}$/.test(str)) return NaN
  const n = BigInt(str)
  return n % BigInt(mult) === 0n ? Number(n / BigInt(mult)) : NaN
}
export function ClipStudio({ segment: s, t, close }: { segment: Segment; t: T; close: () => void }) {
  const { unit, mult, format } = scaleInfo(s.trace.timescale)
  const input = (n: number) => String(BigInt(n) * BigInt(mult))
  const [from, setFrom] = useState(input(s.start)),
    [to, setTo] = useState(input(s.end))
  const [title, setTitle] = useState(t('时序分析', 'Timing diagram'))
  const [note, setNote] = useState('')
  const [paper, setPaper] = useState(true)
  const [busy, lock] = useState(false)
  const [failed, fail] = useState(false)
  const [selection, select] = useState(() => new Set(s.rows.slice(0, maxRows).map((row) => row.id)))
  const [time, setB] = useState(s.time)
  const [mark, setA] = useState(s.mark)
  const [current, switchMarker] = useState<'A' | 'B'>(s.mark === undefined ? 'A' : 'B')
  const [extra, show] = useState(false)
  const rows = useMemo(() => s.rows.filter((row) => selection.has(row.id)), [s, selection])
  const start = timeField(from, mult),
    end = timeField(to, mult)
  const valid =
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    end <= s.trace.end &&
    end > start
  const preview = useMemo(() => {
    if (!valid || !rows.length) return
    const params = { ...s, rows, start, end, title, note, paper, time, mark }
    const { large, events } = bounds(params)
    const { svg, dense } = diagram(params)
    return {
      large,
      events,
      dense,
      svg,
      url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg),
    }
  }, [s, start, end, title, note, rows, valid, paper, time, mark])
  function windowOf(a: number, b: number) {
    setFrom(input(Math.min(a, b)))
    setTo(input(Math.max(a, b)))
  }
  async function download(kind: 'svg' | 'vcd' | 'png') {
    if (!preview || busy) return
    fail(false)
    lock(true)
    try {
      const data =
        kind === 'vcd'
          ? new Blob([clipVCD({ ...s, start, end, rows })], { type: 'text/plain' })
          : kind === 'svg'
            ? new Blob([preview.svg], { type: 'image/svg+xml' })
            : await raster(preview.url)
      save(data, 'waveboard-' + from + '-' + to + unit + '.' + kind)
    } catch {
      fail(true)
    } finally {
      lock(false)
    }
  }
  const fixed = mark !== undefined && mark !== time
  const place = (tick: number) => {
    if (current === 'A') setA(tick)
    else setB(tick)
    switchMarker(current === 'A' ? 'B' : 'A')
  }
  const selected = current === 'A' ? mark : time
  const outside = (n?: number) => n !== undefined && (n < start || n > end)
  const pos = selected === undefined || selected < start || selected > end ? start : selected
  return (
    <Dialog title={t('导出波形片段', 'Export waveform clip')} close={close}>
      <div className="clip-studio" data-testid="clip-studio">
        <div className="clip-options">
          <label>
            {t('图表标题', 'Title')}
            <input
              data-testid="clip-title"
              value={title}
              maxLength={24}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            {t('图注', 'Caption')}
            <input
              data-testid="clip-note"
              placeholder={t('记录异常现象或预期行为', 'Describe the observed behavior')}
              value={note}
              maxLength={70}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="clip-palette">
            <button aria-pressed={paper} onClick={() => setPaper(true)}>
              <Sun />
              {t('明亮', 'Light')}
            </button>
            <button aria-pressed={!paper} onClick={() => setPaper(false)}>
              <Moon />
              {t('深色', 'Dark')}
            </button>
          </div>
        </div>
        <div className={'clip-canvas' + (paper ? ' light' : '')}>
          {preview ? (
            <img
              alt={t('时序图预览', 'Timing preview')}
              src={preview.url}
              data-testid="clip-preview"
              draggable={false}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                place(plotTick((e.clientX - box.left) / box.width, start, end))
              }}
            />
          ) : (
            <span role="alert">
              {!valid
                ? t('请输入有效的起止时间，步长为 ', 'Use a valid range with a step of ') + format(1)
                : t('请至少选择一个信号。', 'Select a signal.')}
            </span>
          )}
        </div>
        {preview && (
          <div className="clip-markers">
            <span>{t('点击图表放置游标', 'Click the diagram to place')}</span>
            {(['A', 'B'] as const).map((m) => {
              const v = m === 'A' ? mark : time
              return (
                <button
                  key={m}
                  data-testid={'clip-marker-' + m}
                  aria-pressed={current === m}
                  className={outside(v) ? 'clip-outside' : ''}
                  title={
                    outside(v)
                      ? t('游标位于导出范围外，图中不显示。', 'Marker is outside the exported interval.')
                      : undefined
                  }
                  onClick={() => switchMarker(m)}
                >
                  {m} · {v === undefined ? '—' : format(v)}
                </button>
              )
            })}
            <input
              type="range"
              aria-label={t('微调游标 ', 'Adjust marker ') + current}
              data-testid="clip-fine"
              value={pos - start}
              min={0}
              max={end - start}
              onChange={(e) => {
                const value = start + Number(e.target.value)
                if (current === 'A') setA(value)
                else setB(value)
              }}
            />
            {fixed && <b>Δ {format(Math.abs(time - mark!))}</b>}
            {(outside(time) || outside(mark)) && (
              <small>{t('图中只显示区间内的游标。', 'Only markers in range are drawn.')}</small>
            )}
          </div>
        )}
        <div className="clip-controls">
          <div className="clip-window">
            <Clock />
            <input
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label={t('开始时间', 'Start time')}
              inputMode="numeric"
              data-testid="clip-from"
            />
            <ArrowLeftRight />
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label={t('结束时间', 'End time')}
              inputMode="numeric"
              data-testid="clip-to"
            />
            <span>{unit}</span>
          </div>
          <button onClick={() => windowOf(s.start, s.end)}>{t('原窗口', 'Original')}</button>
          {fixed && (
            <button data-testid="clip-between" onClick={() => windowOf(mark!, time)}>
              {t('两游标间', 'Between markers')}
            </button>
          )}
          <button onClick={() => windowOf(0, s.trace.end)}>{t('全部时间', 'Full duration')}</button>
          <button
            aria-expanded={extra}
            data-testid="clip-channels"
            className="clip-list"
            onClick={() => show(!extra)}
          >
            <Layers3 />
            {t('信号', 'Signals')} {rows.length} / {s.rows.length}
          </button>
        </div>
        {extra && (
          <div className="clip-channels">
            {s.rows.map((row) => (
              <button
                key={row.id}
                title={row.path}
                aria-pressed={selection.has(row.id)}
                disabled={selection.size >= maxRows && !selection.has(row.id)}
                onClick={() => {
                  const next = new Set(selection)
                  if (next.has(row.id)) next.delete(row.id)
                  else next.add(row.id)
                  select(next)
                }}
              >
                <Check />
                <span>{row.path}</span>
              </button>
            ))}
          </div>
        )}
        {s.rows.length > maxRows && (
          <p>
            {t(
              '每次最多导出 16 条信号，默认选择前 16 条。',
              'Exports up to 16 signals. The first 16 are preselected.',
            )}
          </p>
        )}
        {preview?.dense && (
          <p role="status">
            {t(
              '密集通道以 ACTIVITY 标出发生变化的位置。缩小时间范围可显示电平。',
              'Dense lanes marked ACTIVITY show transition locations. Narrow the interval for levels.',
            )}
          </p>
        )}
        {preview?.large && (
          <p role="alert">
            {t(
              'VCD 片段过大，请缩短时间范围或减少信号。',
              'Select fewer signals or a shorter interval for VCD.',
            )}
          </p>
        )}
        {failed && (
          <p role="alert">
            {t(
              '导出失败。请检查信号名或改用 SVG 格式。',
              'Cannot export. Check signal names or use SVG.',
            )}
          </p>
        )}
        <div className="clip-footer">
          <div>
            <b>
              {preview
                ? t('时长 ', 'Duration ') +
                  format(end - start) +
                  ' · ' +
                  preview.events.toLocaleString() +
                  t(' 次变化', ' transitions')
                : t('总时长 ', 'Total duration ') + format(s.trace.end)}
            </b>
            <span>
              {t(
                '图表保留原时间，VCD 从 0 开始并注明偏移。',
                'Images keep the timeline. VCD starts at 0 and records the offset.',
              )}
            </span>
          </div>
          <div>
            {(['vcd', 'png', 'svg'] as const).map((kind) => (
              <button
                key={kind}
                className={kind === 'svg' ? 'primary' : 'outline'}
                data-testid={'clip-' + kind}
                disabled={!preview || busy || (kind === 'vcd' && preview.large)}
                onClick={() => void download(kind)}
              >
                <Download />
                {kind.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
