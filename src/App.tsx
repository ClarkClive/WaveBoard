import { GithubMark } from './GithubMark.tsx'
import { useState, useRef, useMemo, useEffect, useCallback } from 'react'
import {
  BookOpen,
  ChevronDown,
  Check,
  CircuitBoard,
  Cpu,
  FileChartColumn,
  Languages,
  Lightbulb,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Monitor,
  MousePointerClick,
  PanelTop,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  ToggleRight,
  Upload,
  X,
} from 'lucide-react'
import Board from './Board.tsx'
import { release } from './release.ts'
import Waves from './Waves.tsx'
import VgaView from './VgaView.tsx'
import { Dialog, Examples, Guide, Picker, PinEditor } from './Dialogs.tsx'
import { bitRange, MAX_FILE_SIZE, type Trace } from './vcd.ts'
import Reader from './reader.worker.ts?worker&inline'
import { asset } from './assets.ts'
import { detectVga } from './vga.ts'
import {
  demos,
  initialSignals,
  labels,
  mapPins,
  parts,
  pinBits,
  stepTime,
  widths,
  type Demo,
  type T,
  type Part,
  type Mode,
} from './model.ts'

export type Loaded = { trace: Trace; name: string; demo?: Demo; serial: number }
export type Modal = 'guide' | 'examples' | 'signals' | Part
const icons = { led: Lightbulb, digits: PanelTop, sw: ToggleRight, key: MousePointerClick }

export function Workspace({
  captures,
  compact = false,
  sessionKey,
  live,
  initialTime,
  initialMode,
  seekTo,
  active = true,
  onCursor,
  extra,
  side,
  stream,
  pinpoint,
  file,
  t,
  modal,
  dialog,
}: {
  captures?: Loaded[]
  active?: boolean
  compact?: boolean
  sessionKey?: string
  live?: (port: 'sw' | 'key', bit: number, now: number) => void
  initialMode?: Mode
  initialTime?: number
  seekTo?: { time: number }
  onCursor?: (n: number) => void
  side?: (n: number, seek: (n: number) => void) => import('react').ReactNode
  stream?: import('./stream/index.ts').StreamReport
  pinpoint?: { id: string }
  extra?: (n: number) => import('react').ReactNode
  file: Loaded
  t: T
  modal?: Modal
  dialog: (v?: Modal) => void
}) {
  const { trace, demo } = file
  const { signals, end } = trace
  const byId = useMemo(() => new Map(signals.map((s) => [s.id, s])), [signals])
  const detected = useMemo(() => detectVga(signals), [signals])
  const [vga, setVga] = useState(!!detected)
  const prefKey = sessionKey ? 'wb:scope:' + sessionKey : ''
  const saved = useMemo(() => {
    if (!prefKey) return null
    try {
      return JSON.parse(localStorage.getItem(prefKey) ?? 'null') as {
        mapping: ReturnType<typeof mapPins>
        mode: Mode
        visible: string[]
      } | null
    } catch {
      return null
    }
  }, [prefKey])
  const [mapping, setMapping] = useState(() => {
    const initial = mapPins(signals)
    if (saved?.mapping)
      for (const k of parts) {
        const pin = saved.mapping[k]
        if (
          pin &&
          typeof pin.id === 'string' &&
          typeof pin.invert === 'boolean' &&
          Number.isSafeInteger(pin.offset) &&
          pin.offset >= 0 &&
          (!pin.id || (byId.get(pin.id)?.width ?? 0) > pin.offset)
        )
          initial[k] = pin
      }
    return initial
  })
  const defaultMode = initialMode ?? (demo && demo !== 'raster' ? 'time' : 'hex')
  const [mode, setMode] = useState<Mode>(
    saved && ['hex', 'dec', 'seg', 'time'].includes(saved.mode) ? saved.mode : defaultMode,
  )
  const [visible, setVisible] = useState(() => {
    const restored = Array.isArray(saved?.visible)
      ? Array.from(new Set(saved.visible.filter((id) => byId.has(id)))).slice(0, 32)
      : []
    return restored.length ? restored : initialSignals(signals, demo)
  })
  useEffect(() => {
    if (!prefKey) return
    try {
      localStorage.setItem(prefKey, JSON.stringify({ visible, mapping, mode }))
    } catch {
      /* Storage disabled */
    }
  }, [prefKey, visible, mapping, mode])
  useEffect(() => {
    if (!pinpoint || !byId.has(pinpoint.id)) return
    setVisible((list) => [pinpoint.id, ...list.filter((id) => id !== pinpoint.id)].slice(0, 32))
  }, [pinpoint, byId])
  const [expanded, setExpanded] = useState<'device' | 'waves'>()
  const [now, setNow] = useState(Math.min(end, initialTime ?? (demo ? Math.floor(end / 2) : 0)))
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(true)
  const [speed, setSpeed] = useState(1)
  const time = useRef(now)
  const running = !!end && playing && !modal && active
  const seek = useCallback(
    (n: number) => {
      setPlaying(false)
      time.current = Math.min(end, Math.max(0, Math.round(n)))
      setNow(time.current)
    },
    [end],
  )
  useEffect(() => {
    if (seekTo) seek(seekTo.time)
  }, [seekTo, seek])
  useEffect(() => {
    onCursor?.(now)
  }, [onCursor, now])
  const onToggle = useCallback(() => {
    if (!end) return
    if (time.current === end) seek(0)
    setPlaying((v) => !v)
  }, [seek, end])
  const step = useCallback(
    (next: boolean) => seek(stepTime(trace.times, time.current, next)),
    [trace, seek],
  )
  useEffect(() => {
    if (!running) return
    let raf = 0
    let previous = performance.now()
    let position = time.current
    function tick(ms: number) {
      position += (Math.min(100, Math.max(0, ms - previous)) * end * speed) / 16000
      previous = ms
      if (position >= end) {
        if (!loop) {
          seek(end)
          return
        }
        position %= end
      }
      time.current = Math.floor(position)
      setNow(time.current)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, speed, loop, end, seek])
  useEffect(() => {
    if (!active) return
    function key(e: KeyboardEvent) {
      if ((e.target as HTMLElement).isContentEditable || e.defaultPrevented) return
      if (e.key === 'Escape' && !modal && !document.querySelector('dialog[open]')) {
        setExpanded(undefined)
        return
      }
      if (
        document.querySelector('dialog[open]') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        modal ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
      )
        return
      if (e.key === ' ') {
        if ((e.target as HTMLElement).closest('button:focus-visible')) return
        onToggle()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(e.key === 'ArrowRight')
      else if (e.key === 'Home' || e.key === 'End') seek(e.key === 'Home' ? 0 : end)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active, modal, onToggle, step, seek, end])
  const bits = (part: Part) =>
    pinBits(
      byId.get(mapping[part].id),
      mapping[part],
      now,
      part === 'digits' && mode === 'seg' ? 42 : widths[part],
    )
  const toggle = () => setExpanded(expanded ? undefined : 'device')
  const edit = parts.find((p) => p === modal)
  const rows = useMemo(() => visible.map((id) => byId.get(id)!), [visible, byId])
  return (
    <>
      <div className="top">
        {side ? (
          side(now, seek)
        ) : vga ? (
          <VgaView
            t={t}
            signals={signals}
            detected={detected}
            now={now}
            back={() => setVga(false)}
            full={expanded === 'device'}
            toggle={toggle}
          />
        ) : (
          <>
            <section className={'panel device' + (expanded === 'device' ? ' full' : '')}>
              <div className="panel-head">
                <h2>
                  <Cpu />
                  {t('虚拟开发板', 'Virtual board')}
                </h2>
                <div className="tools">
                  <button onClick={() => setVga(true)}>
                    <Monitor />
                    VGA
                  </button>
                  <i />
                  <button
                    onClick={toggle}
                    aria-label={t('切换全屏开发板', 'Toggle full board')}
                    title={t('切换全屏开发板', 'Toggle full board')}
                  >
                    {expanded ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </div>
              </div>
              <div className="board-wrap">
                <Board
                  interact={
                    live &&
                    (['sw', 'key'] as const).every((port) => {
                      const pin = mapping[port],
                        s = byId.get(pin.id)
                      return s?.name === port && s.width === widths[port] && !pin.offset && !pin.invert
                    })
                      ? (port, bit) => {
                          seek(now)
                          live(port, bit, now)
                        }
                      : undefined
                  }
                  led={bits('led')}
                  sw={bits('sw')}
                  keyBits={bits('key')}
                  digits={bits('digits')}
                  mode={mode}
                />
              </div>
              {extra?.(now)}
            </section>
            <section className="panel mapping">
              <div className="panel-head">
                <h2>
                  <SlidersHorizontal />
                  {t('引脚映射', 'Pin mapping')}
                </h2>
                <button
                  className="reset"
                  onClick={() => {
                    setMapping(mapPins(signals))
                    setMode(defaultMode)
                  }}
                >
                  <RotateCcw />
                  {t('重置', 'Reset')}
                </button>
              </div>
              <div className="pin-list">
                {parts.map((part) => {
                  const Icon = icons[part]
                  const pin = mapping[part]
                  const src = byId.get(pin.id)
                  const count = part === 'digits' && mode === 'seg' ? 42 : widths[part]

                  return (
                    <div className={'pin ' + part} key={part}>
                      <span>
                        <i>
                          <Icon />
                        </i>
                        {labels(t)[part]}
                      </span>
                      <button
                        className="assignment"
                        aria-label={labels(t)[part] + t(' 信号映射', ' mapping')}
                        title={src?.path ?? labels(t)[part]}
                        onClick={() => dialog(part)}
                      >
                        {src ? (
                          <>
                            <code>
                              {pin.invert ? '~' : ''}
                              {src.name}
                            </code>
                            {src.width > 1 && <small>{bitRange(src, pin.offset, count)}</small>}
                          </>
                        ) : (
                          <small>{t('选择信号', 'Map signal')}</small>
                        )}
                        <ChevronDown />
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="mapping-foot">
                <CircuitBoard />
                {parts.filter((p) => mapping[p].id).length} / 4 {t('已连接', 'mapped')}
                <span />
                {t('只读回放', 'Read-only')}
              </div>
            </section>
          </>
        )}
      </div>
      <Waves
        captures={captures}
        stream={stream}
        pinpoint={pinpoint}
        compact={compact}
        sessionKey={sessionKey}
        {...{ trace, t, now, running, onToggle, loop, setLoop, speed, setSpeed, seek, step, rows }}
        expanded={expanded === 'waves'}
        expand={() => setExpanded(expanded ? undefined : 'waves')}
        add={() => dialog('signals')}
        remove={(id) => setVisible(visible.filter((k) => k !== id))}
      />
      {modal === 'signals' && (
        <Dialog title={t('选择波形信号', 'Select signals')} close={() => dialog(undefined)}>
          <Picker
            t={t}
            signals={signals}
            selected={visible}
            disabled={(s) => visible.length >= 32 && !visible.includes(s.id)}
            toggle={(s) =>
              setVisible(visible.includes(s.id) ? visible.filter((k) => k !== s.id) : [...visible, s.id])
            }
          />
          <footer>
            <button onClick={() => setVisible(initialSignals(signals, demo))}>
              <RotateCcw />
              {t('重置', 'Reset')}
            </button>
            <span>{visible.length}/32</span>
            <button className="primary" onClick={() => dialog()}>
              <Check />
              {t('完成', 'Done')}
            </button>
          </footer>
        </Dialog>
      )}
      {edit && (
        <Dialog
          title={labels(t)[edit] + ' · ' + t('引脚映射', 'Pin mapping')}
          close={() => dialog(undefined)}
        >
          <PinEditor
            {...{ t, signals, part: edit, initial: mapping[edit], mode }}
            apply={(pin, m) => {
              setMapping({ ...mapping, [edit]: pin })
              setMode(m)
              dialog()
            }}
          />
        </Dialog>
      )}
    </>
  )
}

export default function App() {
  const [en, setEn] = useState(() => {
    try {
      return localStorage.getItem('wb:lang') === 'en'
    } catch {
      return false
    }
  })
  const [file, setFile] = useState<Loaded>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, dialog] = useState<Modal>()
  const [drop, setDrop] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const worker = useRef<Worker | null>(null)
  const serial = useRef(0)
  const t: T = (zh, english) => (en ? english : zh)
  async function open(source: Demo | File) {
    const n = ++serial.current
    worker.current?.terminate()
    dialog(undefined)
    setError('')
    setLoading(true)
    const fail = (msg: string) => {
      if (serial.current === n) {
        setError(msg)
        setLoading(false)
        worker.current?.terminate()
      }
    }
    try {
      let blob: Blob
      const demo = typeof source === 'string' ? source : undefined
      if (typeof source === 'string') {
        const response = await fetch(asset('examples/' + source + '.vcd'))
        if (!response.ok) throw new Error(t('无法加载示例', 'Example unavailable'))
        blob = await response.blob()
      } else {
        if (!source.name.toLowerCase().endsWith('.vcd'))
          throw new Error(t('请选择 .vcd 波形文件。', 'Choose a .vcd trace.'))
        if (source.size > MAX_FILE_SIZE)
          throw new Error(
            t('文件超出 32 MiB。请缩短仿真时间。', 'File exceeds 32 MiB. Export a shorter trace.'),
          )
        blob = source
      }
      if (serial.current !== n) return
      const reader = new Reader()
      worker.current = reader
      reader.onmessage = ({ data }) => {
        if (n !== serial.current) return
        if (data.error) {
          fail(data.error)
          return
        }
        setFile({
          trace: data.trace,
          name: typeof source === 'string' ? source + '.vcd' : source.name,
          demo,
          serial: n,
        })
        setLoading(false)
        reader.terminate()
      }
      reader.onerror = () => fail(t('解析失败，请检查 VCD 格式。', 'Could not read the VCD file.'))
      reader.postMessage(blob)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  useEffect(() => {
    void open('clock')
    return () => worker.current?.terminate()
  }, [])
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = t('WaveBoard · FPGA 波形实验室', 'WaveBoard · FPGA waveform lab')
    try {
      localStorage.setItem('wb:lang', en ? 'en' : 'zh')
    } catch {
      /* Private browsing */
    }
  }, [en])
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (e.dataTransfer.types.includes('Files')) setDrop(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrop(false)
        if (e.dataTransfer.files[0]) void open(e.dataTransfer.files[0])
      }}
    >
      <header className="mast">
        <nav>
          <div className="brand">
            <img src={asset('waveboard.svg')} width="34" height="34" alt="" />
            WaveBoard
          </div>
          <i />
          <button
            className="current"
            onClick={() => dialog('examples')}
            title={t('切换示例或下载文件', 'Switch examples or download files')}
          >
            <FileChartColumn />
            <span>
              {file?.demo ? demos(t)[file.demo][0] : (file?.name ?? t('选择示例', 'Examples'))}
            </span>
            {file?.demo && <b>{t('示例', 'Demo')}</b>}
            <ChevronDown />
          </button>
          <div className="nav-tools">
            {location.protocol !== 'file:' && <a href="./?view=studio">{t('设计工作台', 'Studio')}</a>}
            <button
              className="guide-btn"
              onClick={() => dialog('guide')}
              aria-label={t('使用指南', 'Guide')}
            >
              <BookOpen />
              <span>{t('使用指南', 'Guide')}</span>
            </button>
            <button
              onClick={() => setEn(!en)}
              title={t('English', '中文')}
              aria-label={t('English', '中文')}
            >
              <Languages />
            </button>
            <a
              href="https://github.com/ClarkClive/WaveBoard"
              target="_blank"
              rel="noopener noreferrer"
              title="GitHub"
              aria-label="GitHub"
            >
              <GithubMark />
            </a>
            <i />
            <button className="primary import" onClick={() => input.current?.click()}>
              <Upload />
              <span>{t('导入 VCD', 'Import VCD')}</span>
            </button>
            <input
              type="file"
              accept=".vcd"
              ref={input}
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void open(f)
                e.target.value = ''
              }}
            />
          </div>
        </nav>
      </header>
      <main>
        {error && (
          <div role="alert">
            {t('未能打开文件', 'Cannot open file')} · {error}
            <button onClick={() => setError('')}>
              <X />
            </button>
          </div>
        )}
        {file && <Workspace key={file.serial} file={file} t={t} modal={modal} dialog={dialog} />}
        {loading && (
          <div className="loading" role="status">
            <LoaderCircle />
            {t('正在解析波形…', 'Reading trace…')}
          </div>
        )}
        {drop && (
          <div className="drop">
            <Upload />
            {t('松开以导入 VCD', 'Drop a VCD file')}
          </div>
        )}
        <div className="local">
          <ShieldCheck />
          {t('本地解析，文件不会上传', 'Local processing · files stay on your device')}
          <span>WaveBoard {release} · Viewer</span>
        </div>
      </main>
      {modal === 'examples' && (
        <Dialog title={t('示例项目', 'Example projects')} close={() => dialog(undefined)}>
          <Examples t={t} open={open} demo={file?.demo} />
        </Dialog>
      )}
      {modal === 'guide' && (
        <Dialog title={t('使用指南', 'Guide')} close={() => dialog(undefined)}>
          <Guide t={t} />
        </Dialog>
      )}
    </div>
  )
}
