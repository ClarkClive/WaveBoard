import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CircuitBoard,
  CodeXml,
  Download,
  FileCode2,
  Layers,
  LoaderCircle,
  Play,
  Square,
  Terminal,
  X,
} from 'lucide-react'
import type { T } from '../model.ts'
import type { Request, Response } from './synthesis.worker.ts'
import type { Result } from './engine.ts'
import { origin, type Block, type Diagram, type Sources, type Origin } from './netlist.ts'
import Schematic from './Schematic.tsx'
import './synthesis.css'

type Props = {
  t: T
  sources: Sources
  top: string
  onJump: (file: string, line: number) => void
  active: boolean
}
type State = { diagram?: Diagram; name: string; notice?: string }
type Tab = 'resources' | 'inspect' | 'log'

function Intro({ t }: { t: T }) {
  return (
    <div className="syn-intro">
      <svg width={240} height={100} viewBox="0 0 240 100" aria-hidden="true" fill="none">
        <g stroke="#75b1cf" strokeWidth={1.5}>
          <path d="M36 22h21v20h31M36 78h21V58h31M150 50h54" />
          <path stroke="#5ee4be" d="M170 50v38H119V72" />
          <circle cx={170} cy={50} r={3} fill="#5ee4be" stroke="none" />
          {[22, 78].map((y) => (
            <rect key={y} x={7} y={y - 9} width={29} height={18} rx={9} fill="#20303e" />
          ))}
          <rect x={204} y={41} width={29} height={18} rx={9} fill="#20303e" />
          <rect x={88} y={28} width={62} height={44} rx={7} stroke="#5ee4be" fill="#16372f" />
          <path d="M101 56h9V44h15v12h10" strokeWidth={2} stroke="#5ee4be" />
        </g>
      </svg>
      <h3>{t('从 Verilog 查看逻辑电路', 'Explore your RTL schematic')}</h3>
      <p>
        {t(
          '运行综合后，点击逻辑单元查看引脚和源码。双击子模块可进入下一层。',
          'Run synthesis to inspect pins and locate source lines. Double-click an instance to open its module.',
        )}
      </p>
    </div>
  )
}
function save(result: Result) {
  const blob = new Blob([result.raw], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = result.root.replace(/[^a-z0-9_-]/gi, '_') + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

export default function Synthesis({ t, top, sources, active, onJump }: Props) {
  const [result, setResult] = useState<Result>()
  const [scene, setScene] = useState<State>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'run' | 'layout'>()
  const [selected, setSelected] = useState<string>()
  const [tab, setTab] = useState<Tab>('resources')
  const [snapshot, setSnapshot] = useState<{ sources: Sources; top: string }>()
  const worker = useRef<Worker | null>(null)
  const deadline = useRef<number | undefined>(undefined)
  const files = Object.keys(sources)
  const changed =
    !!snapshot &&
    (snapshot.top !== top ||
      files.length !== Object.keys(snapshot.sources).length ||
      files.some((path) => snapshot.sources[path] !== sources[path]))
  const mod = result?.modules.find((m) => m.name === scene?.name)
  const node = scene?.diagram?.nodes.find((n) => n.id === selected)
  const peers = scene?.diagram?.nodes.flatMap((n) => n.pins.map((p) => ({ n, p }))) ?? []
  const pins = new Map(peers.map((entry) => [entry.p.id, entry]))
  const warningLines = result?.warnings.trim().split('\n').filter(Boolean) ?? []
  const errorLocation = error ? origin(error, sources) : undefined

  function dispose() {
    window.clearTimeout(deadline.current)
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => dispose, [])
  function fail(reason: string) {
    dispose()
    setBusy(undefined)
    setError(reason)
    setTab('log')
  }
  function invoke(request: Request) {
    setError('')
    setSelected(undefined)
    setTab('resources')
    setScene(undefined)
    if ('sources' in request) {
      setResult(undefined)
      setSnapshot({ sources, top })
      setBusy('run')
    } else setBusy('layout')
    try {
      const w = (worker.current ??= new Worker(new URL('./synthesis.worker.ts', import.meta.url), {
        type: 'module',
      }))
      w.onmessage = ({ data }: MessageEvent<Response>) => {
        if (worker.current !== w) return
        if ('error' in data) return fail(data.error)
        if ('result' in data) {
          setBusy('layout')
          setResult(data.result)
        } else {
          window.clearTimeout(deadline.current)
          setBusy(undefined)
          setScene(data)
        }
      }
      w.onerror = (event) => {
        if (worker.current === w)
          fail(event.message || t('加载综合引擎失败。', 'Could not load the synthesis engine.'))
      }
      deadline.current = window.setTimeout(
        () =>
          fail(
            t(
              '综合超时。请缩小设计规模，或检查网络后重试。',
              'Timed out. Try a smaller design or check the connection.',
            ),
          ),
        60000,
      )
      w.postMessage(request)
    } catch (err) {
      fail(String(err))
    }
  }
  const zh = t('1', '0') === '1'
  function pick(id?: string) {
    setSelected(id)
    setTab(id ? 'inspect' : 'resources')
  }
  function jump(loc: Origin) {
    if (changed) return
    if (document.fullscreenElement) void document.exitFullscreen()
    onJump(loc.file, loc.line)
  }
  function open(n: Block) {
    if (n.target) invoke({ name: n.target, zh })
    else if (n.source) jump(n.source)
  }
  const tabs: [Tab, string][] = [
    ['resources', t('资源', 'Resources')],
    ['inspect', t('属性', 'Inspect')],
    ['log', t('日志', 'Log')],
  ]
  const maxTypeCount = mod?.types[0]?.[1] ?? 1
  const stats = mod
    ? [
        [t('端口', 'Ports'), mod.ports],
        [t('单元', 'Cells'), mod.cells],
        [t('触发器位', 'FF bits'), mod.registerBits],
      ]
    : []
  const rtl = files.filter((f) => /\.(s?v|vl)$/i.test(f))
  const runLabel = t('运行综合', 'Run synthesis')
  const busyLabel =
    busy === 'run' ? t('正在综合 RTL…', 'Synthesizing RTL…') : t('正在布线…', 'Routing schematic…')
  return (
    <section className="syn-shell">
      <div className="syn-header">
        <h2>
          <CircuitBoard />
          {t('逻辑综合', 'Logic synthesis')}
        </h2>
        <div className="syn-id">
          {t('顶层', 'Top')} <code title={top}>{top || t('自动', 'Auto')}</code>
        </div>
        <div className="syn-actions">
          {result && (
            <button
              type="button"
              className="outline"
              data-testid="netlist-download"
              onClick={() => save(result)}
            >
              <Download />
              {t('下载网表', 'Netlist')} JSON
            </button>
          )}
          {busy ? (
            <button type="button" className="outline" onClick={() => fail(t('已取消。', 'Cancelled.'))}>
              <Square />
              {t('取消', 'Cancel')}
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              data-testid="synthesize"
              onClick={() => invoke({ top, sources, zh })}
            >
              <Play fill="currentColor" />
              {runLabel}
            </button>
          )}
        </div>
      </div>
      {changed && (
        <div className="syn-alert" role="status">
          <AlertTriangle />
          {t(
            '项目有变更。请重新综合以更新电路图和源码位置。',
            'Inputs changed. Run synthesis again to update the schematic and source locations.',
          )}
        </div>
      )}
      <div className="syn-grid">
        <div className="syn-board">
          <div className="syn-toolbar">
            <Layers />
            {result && scene ? (
              <select
                aria-label={t('查看模块', 'View module')}
                value={scene.name}
                disabled={!!busy}
                onChange={(e) => invoke({ name: e.target.value, zh })}
              >
                {result.modules.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name === result.root ? '★ ' : ''}
                    {m.label}
                    {m.label !== m.name ? ' · ' + m.name.slice(-26) : ''}
                  </option>
                ))}
              </select>
            ) : (
              <span>{t('逻辑电路图', 'RTL schematic')}</span>
            )}
            <span className="syn-indicator">
              {busy ? (
                <>
                  <LoaderCircle className="syn-spin" />
                  {busyLabel}
                </>
              ) : error ? (
                <>
                  <AlertTriangle />
                  {t('已停止', 'Stopped')}
                </>
              ) : result ? (
                <>
                  <CheckCircle2 />
                  {t('已综合', 'Synthesized')}
                </>
              ) : (
                'Yosys 0.50'
              )}
            </span>
          </div>
          <div className="syn-canvas">
            {busy ? (
              <div className="syn-intro" role="status">
                <LoaderCircle className="syn-spin" />
                <h3>{busyLabel}</h3>
                <p>
                  {t(
                    '首次运行需要下载引擎，源码留在浏览器内。',
                    'The engine downloads on first run. Source files stay in your browser.',
                  )}
                </p>
              </div>
            ) : error ? (
              <div className="syn-intro syn-error" data-testid="synthesis-error" role="alert">
                <AlertTriangle />
                <h3>{t('综合已停止', 'Synthesis stopped')}</h3>
                <pre>{error}</pre>
                {errorLocation && (
                  <button className="outline" disabled={changed} onClick={() => jump(errorLocation)}>
                    <CodeXml />
                    {errorLocation.file}:{errorLocation.line}
                    <ArrowUpRight />
                  </button>
                )}
              </div>
            ) : scene?.diagram?.nodes.length ? (
              <Schematic
                t={t}
                active={active}
                diagram={scene.diagram}
                selected={selected}
                select={pick}
                open={open}
              />
            ) : scene ? (
              <div className="syn-intro">
                <Boxes />
                <p>
                  {scene.notice ??
                    t(
                      '模块无可显示的逻辑。检查输出端口及优化日志。',
                      'No logic to display. Check output ports and optimization messages.',
                    )}
                </p>
              </div>
            ) : (
              <Intro t={t} />
            )}
          </div>
          <div className="syn-bottom">
            <span>
              {scene?.diagram
                ? t(
                    '拖动平移 · 滚轮缩放 · 双击定位',
                    'Drag to pan · Scroll to zoom · Double-click to open',
                  )
                : t(
                    '首次运行按需加载引擎，源码只在本地处理。',
                    'Engine loads on demand. Sources stay local.',
                  )}
            </span>
            {scene?.diagram && (
              <span>
                {scene.diagram.links.length} {t('组连线', 'links')}
              </span>
            )}
          </div>
        </div>
        <div className="syn-sidebar">
          <div className="syn-tabs">
            {tabs.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={key === tab ? 'syn-chosen' : ''}
                aria-pressed={key === tab}
                onClick={() => setTab(key)}
              >
                {label}
                {key === 'log' && !!warningLines.length && <AlertTriangle />}
              </button>
            ))}
          </div>
          <div className="syn-info" key={tab}>
            {tab === 'log' ? (
              <>
                <h3>
                  <Terminal />
                  {t('综合日志', 'Synthesis log')}
                </h3>
                {warningLines.slice(0, 50).map((line, i) => {
                  const loc = origin(line, sources)
                  return loc ? (
                    <button
                      type="button"
                      key={i}
                      className="syn-warning"
                      disabled={changed}
                      onClick={() => jump(loc)}
                    >
                      {line}
                      <ArrowUpRight />
                    </button>
                  ) : (
                    <p key={i} className="syn-warning">
                      {line}
                    </p>
                  )
                })}
                <pre>
                  {error ||
                    result?.log ||
                    t('运行综合后可查看 Yosys 的输出。', 'Run synthesis to see Yosys output.')}
                </pre>
              </>
            ) : tab === 'inspect' ? (
              node ? (
                <>
                  <h3>
                    <CircuitBoard />
                    {node.title}
                    <button
                      type="button"
                      title={t('取消选择', 'Clear selection')}
                      onClick={() => pick()}
                    >
                      <X />
                    </button>
                  </h3>
                  <code>{node.name}</code>
                  {node.source && (
                    <button
                      type="button"
                      className="syn-jump outline"
                      disabled={changed}
                      onClick={() => jump(node.source!)}
                    >
                      <CodeXml />
                      {node.source.file}:{node.source.line}
                      <ArrowUpRight />
                    </button>
                  )}
                  {node.target && (
                    <button type="button" className="syn-jump outline" onClick={() => open(node)}>
                      <Layers />
                      {t('进入子模块', 'Open submodule')}
                      <ArrowUpRight />
                    </button>
                  )}
                  <h4>{t('端口连接', 'Pin connections')}</h4>
                  {node.pins.map((p) => (
                    <div key={p.id}>
                      <div className="syn-row">
                        <code>
                          {p.out ? '→' : '←'} {p.label}
                        </code>
                        <span title={p.net}>
                          {p.net && p.net !== p.label ? p.net + ' · ' : ''}
                          {p.width}b
                        </span>
                      </div>
                      {scene?.diagram?.links.map((link) => {
                        const other = pins.get(link.a === p.id ? link.b : link.b === p.id ? link.a : '')
                        if (!other) return null
                        return (
                          <button
                            type="button"
                            className="syn-peer"
                            key={link.id}
                            onClick={() => pick(other.n.id)}
                            title={other.n.name}
                          >
                            <span>
                              {other.n.title}
                              {other.p.label !== other.n.title ? ' · ' + other.p.label : ''}
                            </span>
                            {link.count}b <ArrowUpRight />
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </>
              ) : (
                <p>
                  {t(
                    '点击图中的端口或逻辑单元，查看位宽、连接和源码。',
                    'Select a port or a cell to inspect width, connections and source.',
                  )}
                </p>
              )
            ) : mod ? (
              <>
                <h3>
                  <Boxes />
                  {mod.label}
                </h3>
                <div className="syn-meters">
                  {stats.map(([label, count]) => (
                    <div key={label}>
                      <strong>{count}</strong>
                      {label}
                    </div>
                  ))}
                </div>
                <h4>{t('单元分布', 'Cell breakdown')}</h4>
                {mod.types.length ? (
                  mod.types.map(([type, count]) => (
                    <div key={type} className="syn-row">
                      <code>{type}</code>
                      <span>{count}</span>
                      <i style={{ width: (100 * count) / maxTypeCount + '%' }} />
                    </div>
                  ))
                ) : (
                  <p>{t('仅端口和直连信号。', 'Only ports and direct connections.')}</p>
                )}
                <p>
                  {t(
                    '统计当前模块的直接实例，子模块单独计数。器件资源用量需查看厂商工具报告。',
                    'Counts are local to this module. Inspect submodules separately. Use vendor tools for device utilization.',
                  )}
                </p>
              </>
            ) : (
              <>
                <h3>
                  <FileCode2 />
                  {t('综合输入', 'Synthesis inputs')}
                </h3>
                <h4>RTL · {rtl.length}</h4>
                {rtl.map((file) => (
                  <button
                    key={file}
                    type="button"
                    className="syn-file"
                    onClick={() => {
                      if (document.fullscreenElement) void document.exitFullscreen()
                      onJump(file, 1)
                    }}
                  >
                    <FileCode2 />
                    {file}
                    <ArrowUpRight />
                  </button>
                ))}
                {!rtl.length && <p>{t('请添加 RTL 文件。', 'Add RTL files to your project.')}</p>}
                {files.length > rtl.length && (
                  <h4>
                    {t('头文件和数据', 'Includes and data')} · {files.length - rtl.length}
                  </h4>
                )}
                {files
                  .filter((f) => !rtl.includes(f))
                  .map((file) => (
                    <code className="syn-row" key={file}>
                      {file}
                    </code>
                  ))}
                <p>
                  {t(
                    '仅综合 RTL 源码。测试平台和延时激励用于仿真。',
                    'Synthesis uses RTL sources. Use simulation for testbenches and timed stimuli.',
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
