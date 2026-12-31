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
import Waves from './Waves.tsx'
import VgaView from './VgaView.tsx'
import { Dialog, Examples, Guide, Picker, PinEditor } from './Dialogs.tsx'
import { MAX_FILE_SIZE, type Trace } from './vcd.ts'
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

type Loaded = { trace: Trace; name: string; demo?: Demo; serial: number }
type Modal = 'guide' | 'examples' | 'signals' | Part
const icons = { led: Lightbulb, digits: PanelTop, sw: ToggleRight, key: MousePointerClick }

function Workspace({
  file,
  t,
  modal,
  dialog,
}: {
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
  const [mapping, setMapping] = useState(() => mapPins(signals))
  const defaultMode = demo && demo !== 'raster' ? 'time' : 'hex'
  const [mode, setMode] = useState<Mode>(defaultMode)
  const [visible, setVisible] = useState(() => initialSignals(signals, demo))
  const [expanded, setExpanded] = useState<'device' | 'waves'>()
  const [now, setNow] = useState(demo ? Math.floor(end / 2) : 0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(true)
  const [speed, setSpeed] = useState(1)
  const time = useRef(now)
  const running = !!end && playing && !modal
  const seek = useCallback(
    (n: number) => {
      setPlaying(false)
      time.current = Math.min(end, Math.max(0, Math.round(n)))
      setNow(time.current)
    },
    [end],
  )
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
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !modal) {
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
  }, [modal, onToggle, step, seek, end])
  const bits = (part: Part) =>
    pinBits(
      byId.get(mapping[part].id),
      mapping[part],
      now,
      part === 'digits' && mode === 'seg' ? 42 : widths[part],
    )
  const toggle = () => setExpanded(expanded ? undefined : 'device')
  const edit = parts.find((p) => p === modal)
  const rows = visible.map((id) => byId.get(id)!)
  return (
    <>
      <div className="top">
        {vga ? (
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
                  led={bits('led')}
                  sw={bits('sw')}
                  keyBits={bits('key')}
                  digits={bits('digits')}
                  mode={mode}
                />
              </div>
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
                  const high = Math.min((src?.width ?? 1) - 1, pin.offset + count - 1)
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
                            {src.width > 1 && (
                              <small>
                                [{high}:{pin.offset}]
                              </small>
                            )}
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

function GithubMark() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.11.79-.25.79-.56v-2.17c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.78 1.2 1.78 1.2 1.03 1.78 2.72 1.27 3.38.97.1-.75.4-1.27.74-1.56-2.58-.29-5.29-1.29-5.29-5.74 0-1.27.46-2.31 1.2-3.12-.12-.3-.52-1.48.12-3.08 0 0 .98-.32 3.19 1.19a11.1 11.1 0 0 1 5.81 0c2.22-1.51 3.2-1.19 3.2-1.19.63 1.6.23 2.78.11 3.08a4.5 4.5 0 0 1 1.2 3.12c0 4.46-2.72 5.44-5.3 5.73.42.36.79 1.07.79 2.16v3.18c0 .32.21.68.8.56A11.6 11.6 0 0 0 12 .7Z" />
    </svg>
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
          <span>WaveBoard v1.0</span>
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
