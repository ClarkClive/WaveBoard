import { useCallback, useEffect, useRef, useState, useMemo, lazy, Suspense } from 'react'
import {
  ListMinus,
  Ellipsis,
  AppWindow,
  GraduationCap,
  ScanLine,
  Layers3,
  PanelRightOpen,
  Archive,
  GitCompare,
  Search,
  AudioLines,
  Cpu,
  Activity,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  CircuitBoard,
  FileInput,
  FolderOpen,
  Languages,
  LoaderCircle,
  PanelLeft,
  Play,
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
import { GithubMark } from '../GithubMark.tsx'
import { Workspace, type Loaded, type Modal } from '../App.tsx'
import { MAX_FILE_SIZE, type Trace } from '../vcd.ts'
import type { T } from '../model.ts'
import { runHDL, stopHDL, type RunResult, type Diagnostic } from '../simulator/icarus.ts'
import { Dialog } from '../Dialogs.tsx'
import Reader from '../reader.worker.ts?worker&inline'
import {
  createProject,
  inputFiles,
  putEvent,
  runInputs,
  getProjects,
  storedProject,
  saveProject,
  ProjectConflict,
  removeProject,
  saveFile,
  usesStimulus,
  type Project,
  type Draft,
  type Stimulus,
} from './project.ts'
import { Commands, type Command } from './Commands.tsx'
import { Editor } from './Editor.tsx'
import type { Jump } from './Code.tsx'
import { Projects, Settings, StudioGuide, labs } from './Projects.tsx'
import { BoardStrip, StimulusEditor, toggleStimulus } from './Stimulus.tsx'
import { Vectors } from './Vectors.tsx'
import { Verify } from './Verify.tsx'
import { checkTrace } from './verification.ts'
import { challenges, identifyChallenge } from '../challenges/index.ts'
import Challenge from '../challenges/Challenge.tsx'
import { harbor, readScene, pixelTime } from '../discover/harbor.ts'
import { empty } from '../labs/core.ts'
import { sharedPulse } from '../pulse/link.ts'
import { pulseLab } from '../pulse/index.ts'
import { formalLab } from '../formal/index.ts'
import './studio.css'
import './small.css'
import './desk.css'
import './workspace.css'
import { useReading, ReadingDialog } from './Reading.tsx'
import { Rail, Menu, titles, type Screen } from './Navigation.tsx'
import { Find } from './Find.tsx'
import { Goldens } from '../golden/Goldens.tsx'
import { clearGoldens, type GoldenCapture } from '../golden/store.ts'
import { clearCampaigns } from '../regression/history.ts'
import { ClipStudio } from '../clip/ClipStudio.tsx'
import type { Segment } from '../clip/clip.ts'
import { clearTriggerPresets } from '../trigger/presets.ts'
const Trigger = lazy(() => import('../trigger/Trigger.tsx').then((m) => ({ default: m.Trigger })))
const Backup = lazy(() => import('../backup/Backup.tsx').then((m) => ({ default: m.Backup })))
const Regression = lazy(() =>
  import('../regression/Regression.tsx').then((m) => ({ default: m.Regression })),
)
import { StreamMonitor, ProbePanel, type Probe } from './Monitor.tsx'
import { createCursor, Watch, useWatch } from './Watch.tsx'
import { candidates } from './instruments.ts'
import { useSplits } from './Splitters.tsx'
import { streamLab, streamMode, injectFault, streamFaultLine, analyzeStream } from '../stream/index.ts'
const Reducer = lazy(() => import('../reducer/Reducer.tsx'))
const Stream = lazy(() => import('../stream/Stream.tsx'))
const Properties = lazy(() => import('../properties/Properties.tsx'))
const Paths = lazy(() => import('../paths/Paths.tsx'))
import type { RunInfo } from '../review/bundle.ts'
import { clearSnapshots } from '../revisions/store.ts'
const Revisions = lazy(() => import('../revisions/Revisions.tsx'))
const Review = lazy(() => import('../review/Review.tsx'))
const Formal = lazy(() => import('../formal/Formal.tsx'))
const Pulse = lazy(() => import('../pulse/Pulse.tsx'))
const Debugger = lazy(() => import('../cpu/Debugger.tsx'))
const Synthesis = lazy(() => import('../synthesis/Synthesis.tsx'))
const Hardware = lazy(() => import('../hardware/Hardware.tsx'))
const Protocols = lazy(() => import('../protocols/Protocols.tsx'))
const nothing: Diagnostic[] = []
type Overlay =
  | 'find'
  | 'reading'
  | 'backup'
  | 'revisions'
  | 'review'
  | 'commands'
  | 'pulse'
  | 'cpu'
  | 'projects'
  | 'settings'
  | 'help'
  | 'stimulus'
  | 'logs'
  | 'runs'
type RecordFile = Loaded & {
  vcd: Blob
  ok: boolean
  info?: RunInfo
  signature?: string
  time?: number
  id: string
}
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
  return (
    [...labs, ...challenges].some((s) => keyFor({ ...s.design, id: p.id }) === key) ||
    (p.top === 'harbor' && [0, 1, 2, 3].some((mode) => keyFor({ ...harbor(mode), id: p.id }) === key))
  )
}
const home = () => createProject(streamLab.design)

type Intent = { time?: number; panel?: Overlay; screen?: Screen }
function intentFor(p: Project, featured = false): Intent {
  if (p.top === pulseLab.design.top && p.files.some((f) => f.name === 'pattern.hex'))
    return { panel: 'pulse' }
  if (featured && p.top === streamLab.design.top) return { screen: 'stream' }
  if (featured && p.top === formalLab.design.top) return { screen: 'verify' }
  if (featured && p.top === 'tiny_cpu') return { panel: 'cpu' }
  return {}
}
export default function Shell() {
  const [en, language] = useState(() => readSetting('wb:lang') === 'en')
  const [projects, setProjects] = useState<Project[]>([])
  const [active, choose] = useState<{ id: string; run: boolean; intent?: Intent }>()
  const [saved, report] = useState<'saved' | 'saving' | 'error' | 'conflict'>('saving')
  const p = projects.find((q) => q.id === active?.id)
  const t: T = useCallback((zh, english) => (en ? english : zh), [en])
  const dirty = useRef(false)
  const save = useCallback((item: Project) => {
    const ticket = ++saving.current
    return saveProject(item).then(
      () => {
        if (ticket === saving.current) {
          dirty.current = false
          report('saved')
        }
        return true
      },
      (error) => {
        if (ticket === saving.current) report(error instanceof ProjectConflict ? 'conflict' : 'error')
        return false
      },
    )
  }, [])
  const saving = useRef(0)
  const switching = useRef(false)
  const current = useRef(p)
  current.current = p
  useEffect(() => {
    let live = true
    function begin(items: Project[]) {
      if (!live) return
      const url = new URL(location.href),
        params = url.searchParams
      const lab =
        challenges.find((c) => c.id === params.get('challenge')) ??
        labs.find((l) => l.id === params.get('lab'))
      const scene = lab?.id === 'video' && params.has('scene') ? readScene(url) : undefined
      const mix = lab?.id === 'pulse' ? sharedPulse(url.hash) : undefined
      const newDraft = scene
        ? harbor(scene.mode)
        : (mix ??
          lab?.design ??
          (params.has('new') ? { ...empty, name: t('新建工程', 'Untitled') } : undefined))
      // A template link creates one editable copy. Refresh resumes this copy.
      if (newDraft) {
        let name = newDraft.name,
          i = 2
        while (items.some((q) => q.name === name)) name = newDraft.name + ' (' + i++ + ')'
        const item = createProject({ ...newDraft, name })
        const intent = scene
          ? { time: pixelTime(scene) }
          : intentFor(item, params.get('focus') === 'feature')
        const area = params.get('tool')
        if (!scene && lab && area && Object.hasOwn(titles(t), area)) {
          intent.screen = area as Screen
          intent.panel = undefined
        }
        setProjects([item, ...items])
        choose({ id: item.id, run: !!lab, intent })
      } else {
        const last = readSetting(lastKey)
        const selected =
          items.find((q) => q.id === params.get('resume')) ??
          items.find((q) => q.id === last) ??
          items[0] ??
          home()
        const area = params.get('tool')
        const screen = area && Object.hasOwn(titles(t), area) ? (area as Screen) : undefined
        let handoff = false
        if (params.has('from') && selected.id === params.get('resume')) {
          try {
            handoff = sessionStorage.getItem('wb:from-game') === JSON.stringify(selected)
            sessionStorage.removeItem('wb:from-game')
          } catch {
            /* manual run */
          }
        }
        setProjects(items.length ? items : [selected])
        choose({
          id: selected.id,
          run: handoff || sameSample(selected) || streamMode(selected) === 'fault',
          intent:
            params.get('panel') === 'projects'
              ? { panel: 'projects' }
              : params.get('panel') === 'backup'
                ? { panel: 'backup' }
                : { screen },
        })
      }
      if (url.search || url.hash) history.replaceState(null, '', './?view=studio')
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
  useEffect(() => {
    if (saved === 'saved') return
    function warn(e: BeforeUnloadEvent) {
      if (saved === 'saving' && !dirty.current) return
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saved])
  if (!active || !p)
    return (
      <div className="loading">
        <LoaderCircle />
        WaveBoard
      </div>
    )
  async function select(q: Project, run: boolean, copy = false, targetScreen?: Screen) {
    if (!p || current.current !== p || switching.current) return
    switching.current = true
    try {
      // Only the explicit save-as-copy action can leave a conflicted draft.
      // Persist it first, then put the other tab's original back in the list.
      const existing = projects.some((item) => item.id === q.id)
      await saveProject(copy ? q : p)
      const old = copy ? await storedProject(p.id) : p
      const target = existing ? await storedProject(q.id, true) : q
      if (current.current !== p) return
      if (!target) {
        setProjects((items) => items.filter((item) => item.id !== q.id))
        return
      }
      saving.current++
      dirty.current = false
      report('saving')
      setProjects((items) => [
        target,
        ...(old ? [old] : []),
        ...items.filter((item) => item.id !== q.id && item.id !== p.id),
      ])
      choose({
        id: target.id,
        run: run || (existing && (sameSample(target) || streamMode(target) === 'fault')),
        intent: targetScreen ? { screen: targetScreen } : run ? intentFor(target) : {},
      })
    } catch (error) {
      if (current.current === p) {
        saving.current++
        report(error instanceof ProjectConflict || copy ? 'conflict' : 'error')
      }
    } finally {
      switching.current = false
    }
  }
  function patch(data: Partial<Project>) {
    if (!p) return
    if (Object.keys(data).some((k) => k !== 'active')) dirty.current = true
    saving.current++
    report('saving')
    setProjects((items) => items.map((q) => (q.id === p.id ? { ...q, ...data } : q)))
  }
  function remove(id: string) {
    if (id !== active?.id)
      void removeProject(id).then(
        () => {
          clearTriggerPresets(id)
          void clearGoldens(id).catch(() => report('error'))
          void clearCampaigns(id).catch(() => report('error'))
          void clearSnapshots(id).catch(() => report('error'))
          setProjects((items) => items.filter((item) => item.id !== id))
          try {
            localStorage.removeItem('wb:scope:' + id)
            localStorage.removeItem('wb:waves:' + id)
            localStorage.removeItem('wb:watch:' + id)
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
      intent={active.intent}
      toggleLang={() => language(!en)}
      leave={async (url) => {
        // IndexedDB writes started by pagehide may be cancelled during navigation.
        // Wait for this exact draft, and never leave if it changed while saving.
        if (saved === 'saving' && !(await save(p))) return
        if (current.current === p) location.assign(url)
      }}
      save={async () => {
        await save(p)
      }}
    />
  )
}

type Props = {
  p: Project
  projects: Project[]
  t: T
  en: boolean
  intent?: Intent
  auto: boolean
  saved: string
  patch: (q: Partial<Project>) => void
  select: (q: Project, run: boolean, copy?: boolean, targetScreen?: Screen) => void
  remove: (id: string) => void
  toggleLang: () => void
  leave: (url: string) => Promise<void>
  save: () => Promise<void>
}
function Lab({
  p,
  projects,
  t,
  en,
  intent,
  auto,
  saved,
  patch,
  select: switchProject,
  remove,
  toggleLang,
  save,
  leave,
}: Props) {
  function navigate(e: import('react').MouseEvent<HTMLAnchorElement>) {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return
    e.preventDefault()
    void leave(e.currentTarget.href)
  }
  const appearance = useReading()
  const [focusMode, setFocusMode] = useState(false)
  useEffect(() => {
    if (!focusMode) return
    const end = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open],.nav-pop,.cm-tooltip'))
        setFocusMode(false)
    }
    document.addEventListener('keydown', end)
    return () => document.removeEventListener('keydown', end)
  }, [focusMode])
  const [screen, show] = useState<Screen>(intent?.screen ?? 'design')
  const [mounted, keep] = useState<Set<Screen>>(() => new Set())
  useEffect(() => {
    if (['properties', 'paths', 'reducer', 'regression', 'trigger'].includes(screen))
      keep((prev) => (prev.has(screen) ? prev : new Set([...prev, screen])))
    window.scrollTo(0, 0)
    if (screen === 'synthesis') synth(true)
    if (screen !== 'design') setFocusMode(false)
  }, [screen])
  const [overlay, dialog] = useState<Overlay | undefined>(intent?.panel)
  const { vars, splitters } = useSplits(t)
  const [probe, setProbe] = useState<Probe>()
  const [pin, pinSignal] = useState<{ id: string }>()
  const [proof, viewProof] = useState(p.top === formalLab.design.top)
  const [scopeDialog, openScope] = useState<Modal>()
  const [busy, start] = useState<'compile' | 'run' | 'read'>()
  const [result, finish] = useState<RunResult & { signature: string }>()
  const [file, load] = useState<RecordFile>()
  const [clip, setClip] = useState<Segment>()
  const [golden, pickGolden] = useState<GoldenCapture>()
  const [history, record] = useState<RecordFile[]>([])
  const [jump, focus] = useState<Jump>()
  const [message, notify] = useState('')
  const [seekTo, setSeek] = useState<{ time: number }>()
  const [drop, setDrop] = useState(false)
  const [edits, undo] = useState<Stimulus[][]>([])
  const pulse = p.top === pulseLab.design.top && p.files.some((f) => f.name === 'pattern.hex')
  const challenge = identifyChallenge(p)
  function select(q: Project, run: boolean, copy = false, targetScreen?: Screen) {
    dialog(undefined)
    switchProject(q, run, copy, targetScreen)
  }
  function restore(draft: Draft, copy = false) {
    let name = draft.name.slice(0, 72),
      n = 2
    while (projects.some((q) => q.name === name)) {
      const extra = ' (' + n++ + ')'
      name = draft.name.slice(0, 72 - extra.length) + extra
    }
    select(createProject({ ...draft, name }), false, copy)
  }
  function fresh(id: string, targetScreen?: Screen) {
    const sample = [...labs, ...challenges].find((s) => s.id === id)
    if (!sample) return
    let name = sample.design.name,
      n = 2
    while (projects.some((q) => q.name === name)) name = sample.design.name + ' (' + n++ + ')'
    select(createProject({ ...sample.design, name }), true, false, targetScreen)
  }
  const cpu = p.top === 'tiny_cpu' && p.files.some((f) => f.name === 'program.hex')
  const input = useRef<HTMLInputElement>(null)
  const reader = useRef<Worker | null>(null)
  const position = useRef(0)
  const clock = useMemo(createCursor, [])
  const watches = useWatch(p.id, file?.trace)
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
  const stream = useMemo(
    () =>
      file?.trace.signals.some((s) => s.name === 'm_valid') ? analyzeStream(file.trace) : undefined,
    [file?.trace],
  )
  const variant = useMemo(() => streamMode(p), [p.files, p.bench, p.top, p.stimulus])
  const guided = useRef(false)
  const inspect = (query: string) => {
    if (!file) {
      notify(t('请先运行仿真。', 'Simulate first.'))
      return
    }
    const matches = candidates(file.trace, query)
    const s = matches.length === 1 ? matches[0] : undefined
    setFocusMode(false)
    setProbe({ query, id: s?.id })
    if (s) pinSignal({ id: s.id })
    show('design')
  }
  function inject() {
    const files = injectFault(p, variant === 'clean')
    if (!files || busy) return
    patch({ files, active: 'axis_pipe.v' })
    guided.current = screen === 'design'
    void run({ ...p, files }, false, position.current)
  }
  useEffect(() => {
    if (!stream || !guided.current) return
    guided.current = false
    const time = stream.errors[0]?.time
    if (time !== undefined) setSeek({ time })
    focus({ file: 'axis_pipe.v', line: streamFaultLine })
  }, [stream])
  const showInput =
    !!file?.signature &&
    !stale &&
    usesStimulus(p) &&
    file.trace.timescale === '1ns' &&
    file.trace.end > 0
  const timedProject = showInput ? { ...p, duration: file.trace.end } : p
  const cursor = useCallback(
    (now: number) => {
      position.current = now
      clock.move(now)
    },
    [clock],
  )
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
    guided.current = false
    job.current++
    stopHDL()
    reader.current?.terminate()
    reader.current = null
    start(undefined)
  }
  function parse(
    blob: Blob,
    filename: string,
    n: number,
    key?: string,
    now = 0,
    ok = false,
    info?: RunInfo,
  ) {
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
        ok,
        info,
        signature: key,
        id: crypto.randomUUID(),
        time: Math.min(now, trace.end),
      }
      setSeek(undefined)
      pinSignal(undefined)
      if (!key) setProbe(undefined)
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
        parse(new Blob([outcome.vcd]), design.name + '.vcd', n, key, now, outcome.ok, {
          time: new Date().toISOString(),
          elapsed: outcome.durationMs,
          log: outcome.log,
        })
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
    if (auto) void run(p, false, intent?.time ?? Math.floor(p.duration / 2))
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
      if (e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        e.stopPropagation()
        dialog('find')
        return
      }
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        dialog('commands')
        return
      }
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
  const heading = titles(t)
  function chooseView(v: Screen) {
    setFocusMode(false)
    show(v)
    if (v === 'verify' && p.top === formalLab.design.top) viewProof(true)
  }
  const close = () => dialog(undefined)
  const exportWave = () => {
    if (file) void file.vcd.arrayBuffer().then((data) => saveFile(file.name, new Uint8Array(data)))
  }
  function commands(): Command[] {
    const items: Command[] = []
    function add(
      title: string | [string, string],
      action: () => void,
      keywords?: string,
      key?: string,
      group = t('操作', 'Action'),
    ) {
      items.push({
        title: typeof title === 'string' ? title : t(...title),
        group,
        action: () => {
          close()
          action()
        },
        keywords: [keywords, ...(typeof title === 'string' ? [] : title)].join(' '),
        key,
      })
    }
    if (!busy) add(['运行仿真', 'Simulate'], () => void run(), 'icarus', 'Ctrl Enter')
    else add(['停止', 'Stop'], stop)
    if (!busy) add(['编译检查', 'Compile'], () => void run(p, true), 'check syntax')
    add(['导入波形', 'Import VCD'], () => input.current?.click())
    add(['切换工作空间', 'Switch workspace'], () => void leave('./?view=home'))
    add(['电路游乐场', 'Playground'], () => void leave('./?view=learn'))
    add(['全工程查找', 'Find in project'], () => dialog('find'), 'search 搜索', 'Ctrl Shift F')
    add(['波形历史与基准', 'Traces and baselines'], () => dialog('runs'), 'golden 波形对比')
    add(['代码阅读偏好', 'Editor appearance'], () => dialog('reading'), 'font 颜色 字体 wrap 行距')
    add(['版本快照', 'Snapshots'], () => dialog('revisions'), 'compare history diff')
    add(['复现包', 'Review bundle'], () => dialog('review'), 'export report zip')
    add(['保存工程', 'Save project'], () => void save(), '', 'Ctrl S')
    add(
      ['工程备份与迁移', 'Project backup'],
      () => dialog('backup'),
      '备份 迁移 restore import snapshots baseline',
    )
    add(['工程与实验库', 'Projects and labs'], () => dialog('projects'), 'import zip')
    add(['工程配置', 'Project settings'], () => dialog('settings'))
    add(['排错挑战', 'Debug challenges'], () => {
      void leave('./?view=challenges')
    })
    if (!busy && pulse) add(['打开音序器', 'Open sequencer'], () => dialog('pulse'))
    if (!busy && cpu) add(['调试 CPU', 'CPU debugger'], () => dialog('cpu'))
    if (showInput && !busy) add(['编辑激励', 'Edit inputs'], () => dialog('stimulus'))
    if (file) add(['信号探针', 'Signal probe'], () => inspect(''), 'inspect nets')
    if (variant && !busy && stream)
      add(['切换故障注入', 'Toggle fault injection'], inject, 'axis stream')
    if (file) add(['导出波形', 'Export VCD'], exportWave)
    add(['使用指南', 'Guide'], () => dialog('help'))
    for (const page of Object.keys(heading) as Screen[])
      add(
        heading[page],
        () => {
          show(page)
          if (page === 'verify' && p.top === formalLab.design.top) viewProof(true)
          if (page === 'synthesis') synth(true)
        },
        page === 'verify' ? 'verify formal sat equivalence 断言 等价验证' : page,
        undefined,
        t('工作区', 'View'),
      )
    for (const f of p.files) add(f.name, () => go(f.name, 1), f.role, undefined, t('文件', 'File'))
    for (const lab of [...labs, ...challenges])
      add(
        lab.title[en ? 1 : 0],
        () => fresh(lab.id),
        lab.id + ' ' + lab.title.join(' '),
        undefined,
        challenges.includes(lab) ? t('新挑战', 'Challenge') : t('新实验', 'New lab'),
      )
    return items
  }
  const canExport =
    !busy && file?.signature === signature && file?.ok && file.info && file.serial === job.current
      ? { blob: file.vcd, info: file.info }
      : undefined
  const runButton = busy ? (
    <button className="outline abort" onClick={stop}>
      <Square />
      {t('停止', 'Stop')}
    </button>
  ) : (
    <button
      className="primary simulate"
      aria-label={t('运行仿真', 'Simulate')}
      onClick={() => void run()}
      title="Ctrl + Enter"
    >
      <Play fill="currentColor" />
      {t('运行仿真', 'Simulate')}
    </button>
  )
  return (
    <div
      className={
        'studio app desk spacious ' +
        (focusMode ? 'focused-editor ' : '') +
        (stream ? 'has-stream ' : '') +
        'page-' +
        screen
      }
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
          <a
            className="brand"
            onClick={navigate}
            href="./?view=home"
            title={t('切换空间', 'Switch workspace')}
          >
            <img src="./waveboard.svg" width="27" height="27" alt="" />
            WaveBoard
          </a>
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
            <button onClick={() => void save()} className={'save-state ' + saved} title="Ctrl + S">
              {saved === 'saving' ? <Save /> : saved === 'saved' ? <CheckCheck /> : <AlertCircle />}
              {saved === 'saving'
                ? t('保存中', 'Saving')
                : saved === 'saved'
                  ? t('本地已保存', 'Saved locally')
                  : saved === 'conflict'
                    ? t('保存冲突', 'Conflict')
                    : t('存储失败，请导出', 'Export now')}
            </button>
            <div className="nav-tools">
              <button
                data-testid="commands"
                aria-label={t('命令面板', 'Commands')}
                title={t('命令面板', 'Commands') + ' · Ctrl + K'}
                onClick={() => dialog('commands')}
              >
                <Search />
                <span>{t('查找命令', 'Find commands')}</span>
                <kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
              </button>
              <Menu
                kind="options"
                label={t('更多操作', 'More actions')}
                trigger={<Ellipsis />}
                test="options"
              >
                <button className="mobile-option" onClick={() => dialog('commands')}>
                  <Search />
                  {t('命令面板', 'Commands')}
                </button>
                <button className="mobile-option" disabled={!!busy} onClick={() => void run(p, true)}>
                  <Check />
                  {t('编译检查', 'Compile')}
                </button>
                <small>{t('工程', 'Project')}</small>
                <button data-testid="find" onClick={() => dialog('find')}>
                  <Search />
                  {t('全工程查找', 'Find in project')}
                </button>
                <button onClick={() => dialog('settings')}>
                  <Settings2 />
                  {t('工程配置', 'Project settings')}
                </button>
                <button data-testid="revisions" onClick={() => dialog('revisions')}>
                  <GitCompare />
                  {t('版本快照', 'Snapshots')}
                </button>
                <button data-testid="review" onClick={() => dialog('review')}>
                  <Archive />
                  {t('复现包', 'Review bundle')}
                </button>
                <button className="upload-trace" onClick={() => input.current?.click()}>
                  <Upload />
                  {t('导入波形', 'Import VCD')}
                </button>
                <a onClick={navigate} href="./?view=projects">
                  <FolderOpen />
                  {t('我的工程', 'My projects')}
                </a>
                <hr />
                <a onClick={navigate} href="./?view=home">
                  <AppWindow />
                  {t('切换工作空间', 'Switch workspace')}
                </a>
                <a onClick={navigate} href="./?view=learn">
                  <GraduationCap />
                  {t('电路游乐场', 'Playground')}
                </a>
                <button data-testid="reading" onClick={() => dialog('reading')}>
                  <BookOpen />
                  {t('代码阅读偏好', 'Editor appearance')}
                </button>
                <button onClick={toggleLang}>
                  <Languages />
                  {t('English', '中文')}
                </button>
                <button onClick={() => dialog('help')}>
                  <BookOpen />
                  {t('使用指南', 'Guide')}
                </button>
                <a href="https://github.com/ClarkClive/WaveBoard" target="_blank" rel="noreferrer">
                  <GithubMark />
                  GitHub
                </a>
              </Menu>
            </div>
            <div className="actions">
              {pulse && (
                <button
                  data-testid="open-pulse"
                  className="outline pulse-opener"
                  onClick={() => dialog('pulse')}
                >
                  <AudioLines />
                  {t('节拍机', 'Sequencer')}
                </button>
              )}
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
              <button
                className="outline compile"
                aria-label={t('编译检查', 'Compile')}
                title={t('编译检查', 'Compile')}
                disabled={!!busy}
                onClick={() => void run(p, true)}
              >
                <Check />
                {t('编译检查', 'Compile')}
              </button>
              {runButton}
            </div>
          </div>
        </nav>
      </header>
      <Rail {...{ t, screen, navigate }} choose={chooseView} />
      <main>
        {!view && (
          <div className="view-heading">
            <div>
              <Layers3 />
              {heading[screen]}
              <span>/</span>
              <code>{p.top}</code>
            </div>
            {screen === 'verify' && (
              <div className="proof-switch">
                <button aria-pressed={!proof} onClick={() => viewProof(false)}>
                  {t('波形检查', 'Assertions')}
                </button>
                <button aria-pressed={proof} onClick={() => viewProof(true)}>
                  {t('组合逻辑等价验证', 'Equivalence')}
                </button>
              </div>
            )}
            {['stream', 'properties', 'paths', 'trigger'].includes(screen) && (
              <button
                className="example-switch"
                onClick={() => fresh(screen === 'paths' ? 'pwm' : 'stream', screen)}
              >
                <PanelRightOpen />
                {t('打开示例工程', 'Load demo')}
              </button>
            )}
            {screen !== 'verify' &&
              screen !== 'stream' &&
              screen !== 'paths' &&
              screen !== 'trigger' &&
              screen !== 'properties' && <small>{p.name}</small>}
          </div>
        )}
        {saved === 'conflict' && (
          <div className="notice conflict" role="alert">
            <AlertCircle />
            {t(
              '另一窗口已更新或删除这个工程。当前修改仍在本页，未覆盖另一份内容。',
              'The project changed or was removed in another window. Edits here are unsaved.',
            )}
            <button
              data-testid="save-copy"
              onClick={() =>
                restore({ ...p, name: p.name.slice(0, 60) + t(' · 副本', ' · Copy') }, true)
              }
            >
              {t('另存副本', 'Save a copy')}
            </button>
          </div>
        )}
        {(message ||
          stale ||
          (!file?.signature && file && !['paths', 'hardware', 'synthesis'].includes(screen))) && (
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
        {challenge && (
          <div hidden={screen !== 'design'}>
            <Challenge
              p={p}
              t={t}
              busy={!!busy}
              stale={stale}
              ok={!!file?.signature && !stale && file.ok}
              trace={file?.signature ? file.trace : undefined}
              run={() => void run()}
              seek={updateTime}
              go={go}
              open={fresh}
            />
          </div>
        )}
        <div
          style={vars}
          className={'work-grid ' + (screen === 'design' ? 'design-grid' : 'wave-grid')}
          hidden={!view}
        >
          {screen === 'design' && file && !focusMode && splitters}
          <div className="editor-area" hidden={screen !== 'design'}>
            <Editor
              reading={appearance.reading}
              focusMode={focusMode}
              toggleFocus={() => setFocusMode((v) => !v)}
              probe={inspect}
              watches={
                file && (
                  <Watch
                    t={t}
                    trace={file.trace}
                    stale={stale}
                    clock={clock}
                    inspect={inspect}
                    {...watches}
                  />
                )
              }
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
            <button data-testid="runs" onClick={() => dialog('runs')}>
              <History />
              {t('历史与基准', 'Traces')} · {history.length}
            </button>
            {file && p.checks.length > 0 && (
              <button
                className={counts === p.checks.length ? 'passed' : 'failed'}
                onClick={() => {
                  viewProof(false)
                  show('verify')
                }}
              >
                <TestTube2 />
                {counts}/{p.checks.length}
              </button>
            )}
            {stream && !!stream.errors.length && !stale && file?.signature && (
              <button
                className="d-reduce-link"
                title={t('自动缩减失败激励', 'Reduce the failing input')}
                onClick={() => show('reducer')}
              >
                <ListMinus />
                {t('缩减激励', 'Reduce')}
              </button>
            )}
            <span title={file?.name}>
              {file
                ? file.trace.timescale + ' · ' + file.trace.signals.length + t(' 信号', ' signals')
                : ''}
            </span>
            {file && (
              <button
                onClick={() => (probe ? setProbe(undefined) : inspect(''))}
                aria-pressed={!!probe}
                data-testid="probe"
                title={t('Alt + 单击代码中的信号', 'Alt + click a signal in source')}
              >
                <ScanLine />
                {t('探针', 'Probe')}
              </button>
            )}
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
              captures={[
                ...(golden ? [{ ...golden, serial: -1 }] : []),
                ...history.filter((item) => item !== file),
              ]}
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
              stream={stream}
              pinpoint={pin}
              side={
                screen === 'design' && probe
                  ? (now, seek) => (
                      <ProbePanel
                        {...watches}
                        {...{ trace: file.trace, t, now, seek, probe }}
                        pin={(id) => pinSignal({ id })}
                        close={() => setProbe(undefined)}
                      />
                    )
                  : stream
                    ? (now, seek) => (
                        <StreamMonitor
                          {...{ t, now, seek, stale }}
                          report={stream}
                          trace={file.trace}
                          open={() => show('stream')}
                          explore={() => inspect('')}
                          inject={variant && !busy && !stale && file.signature ? inject : undefined}
                          fault={variant === 'fault'}
                        />
                      )
                    : undefined
              }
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
          {(screen === 'trigger' || mounted.has('trigger')) && (
            <div hidden={screen !== 'trigger'}>
              <Trigger
                t={t}
                projectId={p.id}
                trace={file?.trace}
                seek={updateTime}
                clip={(rows, start, end, time, mark) => {
                  if (file) setClip({ rows, start, end, time, mark, trace: file.trace })
                }}
              />
            </div>
          )}
          {(screen === 'regression' || mounted.has('regression')) && (
            <div hidden={screen !== 'regression'}>
              <Regression p={p} t={t} busy={!!busy} open={(draft) => restore(draft)} />
            </div>
          )}
          {(screen === 'properties' || mounted.has('properties')) && (
            <div hidden={screen !== 'properties'}>
              <Properties {...{ p, t, stale }} trace={file?.trace} seek={updateTime} />
            </div>
          )}
          {(screen === 'reducer' || mounted.has('reducer')) && (
            <div hidden={screen !== 'reducer'}>
              <Reducer
                {...{ p, t, restore }}
                stale={stale || !!busy}
                trace={file?.signature && file.ok ? file.trace : undefined}
                inject={
                  variant === 'clean' && file?.signature && file.ok && !busy && !stale
                    ? inject
                    : undefined
                }
              />
            </div>
          )}
          {(screen === 'paths' || mounted.has('paths')) && (
            <div hidden={screen !== 'paths'}>
              <Paths {...{ p, t, go }} />
            </div>
          )}
          {screen === 'stream' && (
            <Stream
              {...{ p, t, stale, go }}
              trace={file?.trace}
              busy={!!busy}
              seek={updateTime}
              apply={(files) => {
                if (!busy) {
                  patch({ files })
                  void run({ ...p, files })
                }
              }}
            />
          )}
          {screen === 'verify' && proof && (
            <div className="proof-slot">
              <Formal
                p={p}
                t={t}
                go={go}
                reproduce={
                  busy
                    ? undefined
                    : (sw, key) => {
                        show('design')
                        editEvents(
                          putEvent(putEvent(p.stimulus, { time: 0, port: 'sw', value: sw }), {
                            time: 0,
                            port: 'key',
                            value: key,
                          }),
                          10,
                        )
                      }
                }
                example={() => fresh('equiv', 'verify')}
              />
            </div>
          )}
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
          {!file && (screen === 'protocols' || (screen === 'verify' && !proof)) && (
            <section className="panel empty-screen">
              <Activity />
              <h2>{t('请先运行仿真或导入 VCD', 'Run simulation or import VCD first')}</h2>
            </section>
          )}
        </Suspense>
        <div className="local">
          <span className="engine-dot"></span>
          <ShieldCheck />
          {t('浏览器本地运行', 'In-browser')} · Icarus Verilog 12
          <span className="context-signals">
            {file &&
              file.trace.signals.length + ' ' + t('信号', 'signals') + '  ·  ' + file.trace.timescale}
          </span>
          <span className="context-target">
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
      {clip && <ClipStudio segment={clip} t={t} close={() => setClip(undefined)} />}
      {overlay === 'backup' && (
        <Dialog title={t('工程备份与迁移', 'Project backup')} close={close}>
          <Suspense fallback={<p>Loading…</p>}>
            <Backup {...{ p, t, projects }} open={(q) => select(q, false)} />
          </Suspense>
        </Dialog>
      )}
      {overlay === 'commands' && (
        <Dialog title={t('命令面板', 'Commands')} close={close}>
          <Commands items={commands()} t={t} />
        </Dialog>
      )}
      {overlay === 'revisions' && (
        <Dialog title={t('版本快照', 'Snapshots')} close={close}>
          <Suspense fallback={<p>Loading…</p>}>
            <Revisions {...{ p, t, restore, close }} />
          </Suspense>
        </Dialog>
      )}
      {overlay === 'review' && (
        <Dialog title={t('复现包', 'Review bundle')} close={close}>
          <Suspense fallback={<p>Loading…</p>}>
            <Review {...{ p, t, en, restore }} run={canExport} />
          </Suspense>
        </Dialog>
      )}
      {overlay === 'pulse' && (
        <Dialog close={close} title={t('Pulse · 16 步音序器', 'Pulse · 16-step sequencer')}>
          <Suspense fallback={<p>Loading…</p>}>
            <Pulse
              p={p}
              tempo={(pulseBpm) => patch({ pulseBpm })}
              t={t}
              busy={!!busy}
              stale={stale}
              ok={!!file?.signature && !stale && file.ok}
              trace={file?.signature ? file.trace : undefined}
              close={close}
              apply={(files) => {
                patch({ files })
                void run({ ...p, files }, false, position.current)
              }}
              run={() => void run()}
              seek={(time) => {
                close()
                updateTime(time)
              }}
            />
          </Suspense>
        </Dialog>
      )}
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
      {overlay === 'projects' && (
        <Projects
          {...{ p, select, remove, t, close, en }}
          migrate={() => dialog('backup')}
          all={projects}
        />
      )}
      {overlay === 'settings' && <Settings {...{ p, t, patch, close }} />}
      {overlay === 'find' && (
        <Dialog close={close} title={t('全工程查找', 'Find in project')}>
          <Find {...{ p, t, go }} />
        </Dialog>
      )}
      {overlay === 'reading' && <ReadingDialog {...appearance} t={t} close={close} />}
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
        <Dialog close={close} title={t('波形历史与基准', 'Traces and baselines')}>
          <Goldens
            p={p}
            t={t}
            current={file}
            selectedId={golden?.id}
            compare={(c) => {
              pickGolden(c)
              if (c) {
                close()
                chooseView('wave')
              }
            }}
          />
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
