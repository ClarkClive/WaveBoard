import { useCallback, useEffect, useRef, useState, useMemo, lazy, Suspense } from 'react'
import {
  Library,
  Cpu,
  Activity,
  ArrowUpRight,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  CircuitBoard,
  CodeXml,
  FileInput,
  FolderOpen,
  Languages,
  LoaderCircle,
  PanelLeft,
  Play,
  Radio,
  Save,
  Settings2,
  Square,
  Terminal,
  TestTube2,
  Upload,
  X,
  Download,
  ShieldCheck,
  AlertCircle,
  CheckCheck,
  History,
} from 'lucide-react'
import App, { GithubMark, Workspace, type Loaded, type Modal } from '../App.tsx'
import { MAX_FILE_SIZE, type Trace } from '../vcd.ts'
import type { T } from '../model.ts'
import { runHDL, stopHDL, type RunResult, type Diagnostic } from '../simulator/icarus.ts'
import { Dialog } from '../Dialogs.tsx'
import Reader from '../reader.worker.ts?worker&inline'
import {
  createProject,
  inputFiles,
  runInputs,
  getProjects,
  saveProject,
  removeProject,
  saveFile,
  usesStimulus,
  type Project,
  type Stimulus,
} from './project.ts'
import { Editor } from './Editor.tsx'
import type { Jump } from './Code.tsx'
import { Projects, Settings, StudioGuide, labs } from './Projects.tsx'
import { BoardStrip, StimulusEditor, toggleStimulus } from './Stimulus.tsx'
import { Vectors } from './Vectors.tsx'
import { Verify } from './Verify.tsx'
import { checkTrace } from './verification.ts'
const Debugger = lazy(() => import('../cpu/Debugger.tsx'))
const Synthesis = lazy(() => import('../synthesis/Synthesis.tsx'))
const Hardware = lazy(() => import('../hardware/Hardware.tsx'))
const Protocols = lazy(() => import('../protocols/Protocols.tsx'))
const nothing: Diagnostic[] = []
type Screen = 'design' | 'wave' | 'verify' | 'protocols' | 'synthesis' | 'hardware'
type Overlay = 'cpu' | 'projects' | 'settings' | 'help' | 'stimulus' | 'logs' | 'runs'
type RecordFile = Loaded & { vcd: Blob; signature?: string; time?: number; id: string }
const keyFor = (p: Project) =>
  JSON.stringify([p.files.map((f) => [f.name, f.text, f.role]), p.bench, p.stimulus])
const lastKey = 'wb:active'
function readSetting(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeSetting(key: string, v: string) {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* Storage disabled. */
  }
}
function sameSample(p: Project) {
  const key = keyFor(p)
  return labs.some((s) => keyFor({ ...s.design, id: p.id }) === key)
}
const home = () => createProject(labs[0].design)
function requestedLab() {
  return labs.find((l) => l.id === new URLSearchParams(location.search).get('lab'))
}
export default function Studio() {
  if (new URLSearchParams(location.search).get('view') === 'scope') return <App />
  return <Shell />
}
function Shell() {
  const [en, language] = useState(() => readSetting('wb:lang') === 'en')
  const [projects, setProjects] = useState<Project[]>([])
  const [active, choose] = useState<{ id: string; run: boolean }>()
  const [saved, report] = useState<'saved' | 'saving' | 'error'>('saving')
  const p = projects.find((q) => q.id === active?.id)
  const t: T = useCallback((zh, english) => (en ? english : zh), [en])
  const save = useCallback((item: Project) => {
    const ticket = ++saving.current
    return saveProject(item).then(
      () => {
        if (ticket === saving.current) report('saved')
      },
      () => {
        if (ticket === saving.current) report('error')
      },
    )
  }, [])
  const saving = useRef(0)
  useEffect(() => {
    let live = true
    function begin(items: Project[]) {
      if (!live) return
      const lab = requestedLab()
      if (lab) {
        // Deep links are one-shot. Refresh resumes the current project and keeps edits.
        const url = new URL(location.href)
        url.searchParams.delete('lab')
        history.replaceState(null, '', url)
        let name = lab.design.name,
          i = 2
        while (items.some((q) => q.name === name)) name = lab.design.name + ' (' + i++ + ')'
        const item = createProject({ ...lab.design, name })
        setProjects([item, ...items])
        choose({ id: item.id, run: true })
        return
      }
      const selected = items.find((item) => item.id === readSetting(lastKey)) ?? items[0] ?? home()
      setProjects(items.length ? items : [selected])
      choose({ id: selected.id, run: sameSample(selected) })
    }
    void getProjects().then(begin, () => {
      report('error')
      begin([])
    })
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    if (!p) return
    writeSetting(lastKey, p.id)
    let pending = true
    const flush = () => {
      if (p && pending) {
        pending = false
        void save(p)
      }
    }
    const timer = window.setTimeout(flush, 180)
    function onHide() {
      if (document.hidden) flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
    }
  }, [p, save])
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = (p?.name ?? 'FPGA Studio') + ' · WaveBoard'
    writeSetting('wb:lang', en ? 'en' : 'zh')
  }, [en, p?.name])
  if (!active || !p)
    return (
      <div className="loading">
        <LoaderCircle />
        WaveBoard
      </div>
    )
  function select(q: Project, run: boolean) {
    if (p) void save(p)
    saving.current++
    report('saving')
    setProjects((items) => [q, ...items.filter((item) => item.id !== q.id)])
    choose({ id: q.id, run })
  }
  function patch(data: Partial<Project>) {
    if (!p) return
    saving.current++
    report('saving')
    setProjects((items) => items.map((q) => (q.id === p.id ? { ...q, ...data } : q)))
  }
  function remove(id: string) {
    if (id !== active?.id)
      void removeProject(id).then(
        () => {
          setProjects((items) => items.filter((item) => item.id !== id))
          try {
            localStorage.removeItem('wb:scope:' + id)
            localStorage.removeItem('wb:waves:' + id)
          } catch {
            /* optional */
          }
        },
        () => report('error'),
      )
  }
  return (
    <Lab
      key={p.id}
      {...{ p, projects, t, en, patch, select, remove, saved }}
      auto={active.run}
      toggleLang={() => language(!en)}
      save={() => save(p)}
    />
  )
}

type Props = {
  p: Project
  projects: Project[]
  t: T
  en: boolean
  auto: boolean
  saved: string
  patch: (q: Partial<Project>) => void
  select: (q: Project, run: boolean) => void
  remove: (id: string) => void
  toggleLang: () => void
  save: () => Promise<void>
}
function Lab({ p, projects, t, en, auto, saved, patch, select, remove, toggleLang, save }: Props) {
  const [screen, show] = useState<Screen>('design')
  const [overlay, dialog] = useState<Overlay>()
  const [scopeDialog, openScope] = useState<Modal>()
  const [busy, start] = useState<'compile' | 'run' | 'read'>()
  const [result, finish] = useState<RunResult & { signature: string }>()
  const [file, load] = useState<RecordFile>()
  const [history, record] = useState<RecordFile[]>([])
  const [jump, focus] = useState<Jump>()
  const [message, notify] = useState('')
  const [seekTo, setSeek] = useState<{ time: number }>()
  const [drop, setDrop] = useState(false)
  const [edits, undo] = useState<Stimulus[][]>([])
  const cpu = p.top === 'tiny_cpu' && p.files.some((f) => f.name === 'program.hex')
  const input = useRef<HTMLInputElement>(null)
  const reader = useRef<Worker | null>(null)
  const position = useRef(0)
  const [synthOpened, synth] = useState(false)
  const job = useRef(0)
  const view = screen === 'design' || screen === 'wave'
  const signature = useMemo(() => keyFor(p), [p.files, p.bench, p.stimulus])
  const stale = !!file?.signature && file.signature !== signature
  const diagnostics = result?.signature === signature ? result.diagnostics : nothing
  const ctx = useMemo(() => inputFiles(p, true), [p.files])
  const counts = useMemo(
    () => (file ? p.checks.filter((c) => checkTrace(file.trace, c).passed).length : 0),
    [p.checks, file],
  )
  const showInput =
    !!file?.signature &&
    !stale &&
    usesStimulus(p) &&
    file.trace.timescale === '1ns' &&
    file.trace.end > 0
  const timedProject = showInput ? { ...p, duration: file.trace.end } : p
  const cursor = useCallback((now: number) => {
    position.current = now
  }, [])
  function updateTime(time: number) {
    setSeek({ time })
    show('wave')
  }
  function go(name: string, line: number) {
    if (!p.files.some((f) => f.name === name)) {
      notify(t('请在激励时间线中查看生成的文件。', 'Inspect the generated stimulus in the timeline.'))
      return
    }
    patch({ active: name })
    focus({ file: name, line })
    show('design')
    dialog(undefined)
  }
  function stop() {
    job.current++
    stopHDL()
    reader.current?.terminate()
    reader.current = null
    start(undefined)
  }
  function parse(blob: Blob, filename: string, n: number, key?: string, now = 0) {
    if (blob.size > MAX_FILE_SIZE) throw Error('VCD > 32 MiB')
    const worker = new Reader()
    reader.current = worker
    function settle(trace?: Trace, error?: string) {
      worker.terminate()
      if (n !== job.current) return
      reader.current = null
      start(undefined)
      if (!trace) {
        notify(error ?? t('波形读取失败', 'Could not read trace'))
        return
      }
      const next = {
        trace,
        name: filename,
        serial: n,
        vcd: blob,
        signature: key,
        id: crypto.randomUUID(),
        time: Math.min(now, trace.end),
      }
      setSeek(undefined)
      load(next)
      // Avoid keeping many large traces alive when comparing consecutive runs.
      record((items) => {
        let size = 0,
          events = 0
        return [next, ...items].slice(0, 6).filter((item, i) => {
          size += item.vcd.size
          events += item.trace.signals.reduce((n, s) => n + s.changes.length, 0)
          return i === 0 || (size <= MAX_FILE_SIZE && events < 1500000)
        })
      })
    }
    worker.onmessage = ({ data }) => settle(data.trace, data.error)
    worker.onerror = () => settle()
    worker.postMessage(blob)
  }
  async function run(design = p, compileOnly = false, now = position.current) {
    if (busy) return
    const n = ++job.current
    start(compileOnly ? 'compile' : 'run')
    notify('')
    const key = keyFor(design)
    try {
      const outcome = await runHDL({ ...runInputs(design), compileOnly })
      if (n !== job.current) return
      finish({ ...outcome, signature: key })
      if (outcome.vcd && !compileOnly) {
        parse(new Blob([outcome.vcd]), design.name + '.vcd', n, key, now)
      } else start(undefined)
      if (!outcome.ok || (!outcome.vcd && !compileOnly)) dialog('logs')
    } catch (e) {
      if (n !== job.current) return
      notify((e as Error).message)
      start(undefined)
    }
  }
  function importVcd(source: File) {
    if (!/\.vcd$/i.test(source.name)) {
      notify(t('请在工程库中导入源码或 ZIP。', 'Use Projects to import HDL or a ZIP.'))
      return
    }
    stop()
    notify('')
    start('read')
    show('wave')
    try {
      parse(source, source.name, job.current)
    } catch (e) {
      start(undefined)
      notify((e as Error).message)
    }
  }
  function editEvents(events: Stimulus[], now: number, revert = false) {
    if (busy) return
    if (events.length > 2048) {
      notify('2048 events max')
      return
    }
    undo((older) => (revert ? older.slice(0, -1) : [...older.slice(-19), p.stimulus]))
    patch({ stimulus: events })
    dialog(undefined)
    void run({ ...p, stimulus: events }, false, now)
  }
  useEffect(() => {
    if (auto) void run(p, false, Math.floor(p.duration / 2))
    return () => {
      job.current++
      reader.current?.terminate()
      stopHDL()
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]'))
        return
      if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        void run()
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  const heading = {
    design: t('设计', 'Design'),
    wave: t('波形', 'Waves'),
    verify: t('验证', 'Verify'),
    protocols: t('协议', 'Protocols'),
    synthesis: t('综合', 'Synthesis'),
    hardware: t('硬件', 'Hardware'),
  }
  const tabs = {
    design: CodeXml,
    wave: Activity,
    verify: TestTube2,
    protocols: Radio,
    synthesis: Box,
    hardware: CircuitBoard,
  }
  const close = () => dialog(undefined)
  const exportWave = () => {
    if (file) void file.vcd.arrayBuffer().then((data) => saveFile(file.name, new Uint8Array(data)))
  }
  const runButton = busy ? (
    <button className="outline abort" onClick={stop}>
      <Square />
      {t('停止', 'Stop')}
    </button>
  ) : (
    <button className="primary simulate" onClick={() => void run()} title="Ctrl + Enter">
      <Play fill="currentColor" />
      {t('运行仿真', 'Simulate')}
    </button>
  )
  return (
    <div
      className="studio app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrop(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrop(false)
        const f = e.dataTransfer.files[0]
        if (f) importVcd(f)
      }}
    >
      <header className="studio-mast">
        <nav>
          <div className="brand">
            <img src="./waveboard.svg" width="32" height="32" alt="" />
            WaveBoard<small>2.0</small>
          </div>
          <div className="studio-tabs">
            {(Object.keys(tabs) as Screen[]).map((v) => {
              const Icon = tabs[v]
              return (
                <button
                  key={v}
                  data-testid={'view-' + v}
                  aria-pressed={screen === v}
                  onClick={() => {
                    show(v)
                    if (v === 'synthesis') synth(true)
                  }}
                >
                  <Icon />
                  {heading[v]}
                </button>
              )
            })}
          </div>
          <div className="nav-tools">
            <button
              aria-label={t('使用指南', 'Guide')}
              title={t('使用指南', 'Guide')}
              onClick={() => dialog('help')}
            >
              <BookOpen />
            </button>
            <button aria-label={t('English', '中文')} title={t('English', '中文')} onClick={toggleLang}>
              <Languages />
            </button>
            <a
              title="GitHub"
              href="https://github.com/ClarkClive/WaveBoard"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
            >
              <GithubMark />
            </a>
          </div>
        </nav>
      </header>
      <main>
        <div className="project-bar">
          <button
            className="project-title"
            data-testid="projects"
            onClick={() => dialog('projects')}
            title={t('工程与实验库', 'Projects and labs')}
          >
            <FolderOpen />
            <b>{p.name}</b>
            <ChevronDown />
          </button>
          <button
            className="settings-launch"
            onClick={() => dialog('settings')}
            aria-label={t('工程配置', 'Project settings')}
            title={t('工程配置', 'Project settings')}
          >
            <Settings2 />
          </button>
          <button onClick={() => void save()} className={'save-state ' + saved} title="Ctrl + S">
            {saved === 'saving' ? <Save /> : saved === 'saved' ? <CheckCheck /> : <AlertCircle />}
            {saved === 'saving'
              ? t('保存中', 'Saving')
              : saved === 'saved'
                ? t('本地已保存', 'Saved locally')
                : t('存储失败，请导出', 'Export now')}
          </button>
          <div className="actions">
            <button className="project-launch" onClick={() => dialog('projects')}>
              <Library />
              {t('实验库', 'Labs')}
            </button>
            {cpu && (
              <button
                className="open-cpu outline"
                data-testid="open-cpu"
                onClick={() => dialog('cpu')}
                disabled={!!busy}
              >
                <Cpu />
                {t('调试 CPU', 'CPU debugger')}
              </button>
            )}
            <button
              className="upload-trace"
              title={t('导入波形', 'Import VCD')}
              onClick={() => input.current?.click()}
            >
              <Upload />
              <span>{t('导入 VCD', 'Import VCD')}</span>
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept=".vcd"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importVcd(f)
                e.target.value = ''
              }}
            />
            <button className="outline compile" disabled={!!busy} onClick={() => void run(p, true)}>
              <Check />
              {t('编译检查', 'Compile')}
            </button>
            {runButton}
          </div>
        </div>
        {(message ||
          stale ||
          (!file?.signature && file && (view || screen === 'verify' || screen === 'protocols'))) && (
          <div className={'notice' + (message ? ' failed' : '')}>
            <AlertCircle />
            {message ||
              (stale
                ? t(
                    '源码或激励已修改，当前显示上一次的波形。',
                    'Source or inputs changed. Showing the previous trace.',
                  )
                : t(
                    '外部 VCD 只读回放。运行仿真可返回当前工程。',
                    'Read-only imported VCD. Run to return to the active project.',
                  ))}
            {message && (
              <button onClick={() => notify('')}>
                <X />
              </button>
            )}
          </div>
        )}
        <div
          className={'work-grid ' + (screen === 'design' ? 'design-grid' : 'wave-grid')}
          hidden={!view}
        >
          <div className="editor-area" hidden={screen !== 'design'}>
            <Editor
              {...{ p, t, patch, jump, diagnostics, go, notify }}
              settings={() => dialog('settings')}
            />
          </div>
          <div className="runbar">
            <button
              className={
                'run-status ' + (busy ? 'waiting' : result?.ok ? 'passed' : result ? 'failed' : '')
              }
              onClick={() => dialog('logs')}
            >
              {busy ? (
                <LoaderCircle className="spin" />
              ) : result?.ok ? (
                <Check />
              ) : result ? (
                <AlertCircle />
              ) : (
                <Terminal />
              )}
              {busy
                ? t('运行中', 'Running')
                : !result
                  ? t('控制台', 'Console')
                  : result.ok
                    ? result.stage === 'compile'
                      ? t('编译通过', 'Compiled')
                      : t('仿真完成', 'Simulated')
                    : t('运行失败', 'Failed')}
              {result && !busy && <small>{Math.round(result.durationMs)} ms</small>}
            </button>
            <button onClick={() => dialog('logs')}>
              <Terminal />
              {t('控制台', 'Console')}
              {diagnostics.length > 0 && <b>{diagnostics.length}</b>}
            </button>
            <button onClick={() => dialog('runs')}>
              <History />
              {t('历史', 'History')} · {history.length}
            </button>
            {file && p.checks.length > 0 && (
              <button
                className={counts === p.checks.length ? 'passed' : 'failed'}
                onClick={() => show('verify')}
              >
                <TestTube2 />
                {counts}/{p.checks.length}
              </button>
            )}
            <span>{file?.name}</span>
            {file && (
              <button
                onClick={exportWave}
                aria-label={t('导出波形', 'Export VCD')}
                title={t('导出波形', 'Export VCD')}
              >
                <Download />
                VCD
              </button>
            )}
            <button
              onClick={() => show(screen === 'design' ? 'wave' : 'design')}
              title={t('切换视图', 'Toggle view')}
            >
              <ArrowUpRight />
              {screen === 'design' ? heading.wave : heading.design}
            </button>
          </div>
          {file && (
            <Workspace
              file={file}
              key={file.id}
              t={t}
              modal={scopeDialog}
              dialog={openScope}
              active={view && !overlay && !busy}
              compact={screen === 'design'}
              sessionKey={file.signature ? p.id : undefined}
              initialTime={file.time}
              initialMode={file.signature ? p.mode : undefined}
              onCursor={cursor}
              seekTo={seekTo}
              live={
                showInput && !busy
                  ? (port, bit, time) => editEvents(toggleStimulus(p.stimulus, port, bit, time), time)
                  : undefined
              }
              extra={
                screen === 'design'
                  ? (now) => (
                      <BoardStrip
                        p={timedProject}
                        {...{ t, now }}
                        interactive={!!showInput}
                        edit={() => dialog('stimulus')}
                        inspect={() => show('wave')}
                        undo={
                          edits.length && !busy
                            ? () => editEvents(edits[edits.length - 1], now, true)
                            : undefined
                        }
                      />
                    )
                  : undefined
              }
            />
          )}
          {!file && (
            <section className="panel empty-screen">
              {busy ? <LoaderCircle className="spin" /> : <CircuitBoard />}
              <h2>
                {busy
                  ? t('正在准备仿真…', 'Starting simulator…')
                  : t('运行代码以生成波形', 'Run to generate a trace')}
              </h2>
              <p>
                {t(
                  '在本机运行 Icarus Verilog。也可以打开实验库或导入 VCD。',
                  'Run Icarus locally, open a lab or load a VCD trace.',
                )}
              </p>
              <button className="outline" onClick={() => dialog('projects')}>
                <PanelLeft />
                {t('打开实验库', 'Open labs')}
              </button>
            </section>
          )}
        </div>
        <Suspense
          fallback={
            <div className="loading">
              <LoaderCircle />
            </div>
          }
        >
          {synthOpened && (
            <div hidden={screen !== 'synthesis'}>
              <Synthesis t={t} sources={ctx} top={p.top} active={screen === 'synthesis'} onJump={go} />
            </div>
          )}
          {screen === 'hardware' && <Hardware {...{ p, t, patch }} />}
          {file && (
            <div hidden={screen !== 'verify'}>
              <Verify
                source={{ name: file.name, external: !file.signature }}
                {...{ p, t, patch, stale }}
                trace={file.trace}
                busy={!!busy}
                time={position.current}
                onSeek={updateTime}
                rerun={() => void run()}
              />
              {showInput && (
                <Vectors
                  {...{ p, patch, t }}
                  trace={file.trace}
                  revision={signature}
                  busy={!!busy}
                  replay={(events, at) => {
                    show('design')
                    editEvents(events, at)
                  }}
                />
              )}
            </div>
          )}
          {file && screen === 'protocols' && <Protocols t={t} trace={file.trace} onSeek={updateTime} />}
          {!file && ['protocols', 'verify'].includes(screen) && (
            <section className="panel empty-screen">
              <Activity />
              <h2>{t('请先运行仿真或导入 VCD', 'Run simulation or import VCD first')}</h2>
            </section>
          )}
        </Suspense>
        <div className="local">
          <ShieldCheck />
          {t('浏览器本地运行', 'In-browser')} · Icarus Verilog 12
          <span>
            {p.top} / {p.bench}
          </span>
          {import.meta.env.PROD && (
            <a href="./third-party/" target="_blank" rel="noreferrer">
              {t('工具与许可', 'Licenses')}
            </a>
          )}
        </div>
        {drop && (
          <div className="drop">
            <FileInput />
            {t('松开以载入波形', 'Drop VCD here')}
          </div>
        )}
      </main>
      {overlay === 'cpu' && (
        <Dialog close={close} title={t('CPU 调试器', 'CPU debugger')}>
          <Suspense fallback={<p>Loading…</p>}>
            <Debugger
              {...{ p, t, stale, close }}
              trace={file?.signature ? file.trace : undefined}
              time={position.current}
              onSeek={(time) => {
                position.current = time
                setSeek({ time })
              }}
              apply={(text) => {
                const files = p.files.map((f) => (f.name === 'program.hex' ? { ...f, text } : f))
                patch({ files, active: 'program.hex' })
                close()
                show('design')
                void run({ ...p, files }, false, position.current)
              }}
            />
          </Suspense>
        </Dialog>
      )}
      {overlay === 'projects' && <Projects {...{ p, select, remove, t, close, en }} all={projects} />}
      {overlay === 'settings' && <Settings {...{ p, t, patch, close }} />}
      {overlay === 'help' && <StudioGuide t={t} close={close} />}
      {overlay === 'stimulus' && (
        <StimulusEditor
          p={timedProject}
          {...{ t, close }}
          at={position.current}
          apply={(list) => editEvents(list, position.current)}
        />
      )}
      {overlay === 'logs' && (
        <Dialog close={close} title={t('编译与运行控制台', 'Build console')}>
          <div className="console">
            <div>
              <span>Icarus Verilog · -g2012</span>
              <code> -s {p.bench}</code>
            </div>
            {result?.signature && result.signature !== signature && (
              <p>{t('对应上一次运行的版本', 'From a previous revision')}</p>
            )}
            {result?.diagnostics.map((d, i) => (
              <button
                key={i}
                className={d.severity === 'error' ? 'failed' : ''}
                onClick={() => go(d.file, d.line)}
              >
                <code>
                  {d.file}:{d.line}
                </code>{' '}
                {d.message}
                <ArrowUpRight />
              </button>
            ))}
            <pre>{result?.log || t('暂无控制台输出。', 'No console output.')}</pre>
            {result?.ok && result.stage === 'run' && !result.vcd && (
              <p>
                {t(
                  '未生成 VCD，请在测试文件中加入 $dumpfile 和 $dumpvars。',
                  'No VCD produced. Add $dumpfile and $dumpvars.',
                )}
              </p>
            )}
            {Object.entries(result?.outputs ?? {}).map(([name, bytes]) => (
              <button key={name} onClick={() => saveFile(name, bytes)}>
                <Download />
                {name} · {Math.ceil(bytes.byteLength / 1024)} KiB
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {overlay === 'runs' && (
        <Dialog close={close} title={t('最近波形', 'Recent traces')}>
          <p>
            {t(
              '当前工程会话最多保留 6 份记录，总计不超过 32 MiB。打开记录不会覆盖源文件。',
              'Up to six traces or 32 MiB in this session. Opening a trace preserves your code.',
            )}
          </p>
          <div className="runs">
            {history.map((h) => (
              <button
                key={h.id}
                aria-pressed={h.id === file?.id}
                onClick={() => {
                  load(h)
                  setSeek(undefined)
                  close()
                }}
              >
                <code>#{h.serial}</code> <b>{h.name}</b>{' '}
                <small>
                  {h.trace.signals.length} {t('个信号', 'signals')}
                </small>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  )
}
