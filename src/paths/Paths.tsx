import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  GitFork,
  LoaderCircle,
  Play,
  Search,
  Square,
  Waypoints,
} from 'lucide-react'
import { inputFiles, saveFile, type Project } from '../studio/project.ts'
import type { T } from '../model.ts'
import type { Origin } from '../synthesis/netlist.ts'
import { backtrace, type Endpoint, type PathReport } from './graph.ts'
import './paths.css'

type Props = { p: Project; t: T; go: (file: string, line: number) => void }
type Stage = {
  label: string
  kind: string
  type: string
  depth: number | null
  source?: Origin
  pin?: string
  fanout?: number
}
type Row = { id: number; node: number; name: string; endpoint?: Endpoint }
type Column = 'name' | 'depth' | 'fanout' | 'start'
const size = 10
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
const sourceName = (s?: Origin) => (s ? s.file + ':' + s.line : '—')

export default function Paths({ p, t, go }: Props) {
  const [report, show] = useState<PathReport>()
  const [busy, running] = useState(false)
  const [error, fail] = useState('')
  const worker = useRef<Worker | null>(null)
  const timeout = useRef<number | undefined>(undefined)
  const sources = useMemo(() => inputFiles(p, true), [p.files])
  function stop() {
    worker.current?.terminate()
    worker.current = null
    window.clearTimeout(timeout.current)
  }
  useEffect(() => {
    show(undefined)
    running(false)
    fail('')
    return stop
  }, [sources, p.top, p.id, t])
  function finish(message = '') {
    stop()
    running(false)
    fail(message)
  }
  function run() {
    show(undefined)
    running(true)
    fail('')
    try {
      const task = new Worker(new URL('./paths.worker.ts', import.meta.url), { type: 'module' })
      worker.current = task
      task.onmessage = ({ data }: { data: { report?: PathReport; error?: string } }) => {
        if (worker.current !== task) return
        finish(data.error)
        show(data.report)
      }
      task.onerror = task.onmessageerror = () => {
        if (worker.current === task)
          finish(
            t(
              '无法加载分析引擎，或设计超出内存限制。',
              'Unable to load the engine or design exceeds available memory.',
            ),
          )
      }
      timeout.current = window.setTimeout(() => {
        if (worker.current === task)
          finish(
            t(
              '分析超过 60 秒。请使用较小的顶层模块。',
              'Analysis exceeded 60 s. Choose a smaller top module.',
            ),
          )
      }, 60000)
      task.postMessage({ sources, top: p.top, zh: t('zh', 'en') === 'zh' })
    } catch (e) {
      finish(String(e))
    }
  }
  return (
    <section className="pth" data-testid="paths">
      <div className="pth-head">
        <h3>
          <Waypoints />
          {t('组合逻辑路径', 'Combinational paths')}
        </h3>
        <code>{p.top || 'AUTO'}</code>
        <small>Yosys · techmap</small>
        <div className="pth-spacer" />
        {report && (
          <button
            data-testid="download-paths"
            onClick={() =>
              saveFile(report.top + '.paths.json', JSON.stringify(report, null, 2), 'application/json')
            }
          >
            <Download />
            JSON
          </button>
        )}
        {busy ? (
          <button onClick={() => finish(t('分析已停止。', 'Analysis cancelled.'))}>
            <Square />
            {t('停止', 'Stop')}
          </button>
        ) : (
          <button className="pth-run" data-testid="run-paths" onClick={run}>
            <Play />
            {t('分析路径', 'Analyze paths')}
          </button>
        )}
      </div>
      <div className="pth-note">
        {t(
          '每个通用逻辑门计 1 层，连线计 0 层。仅分析数据路径，层数不代表延迟、时序裕量或最高频率。',
          'One level per generic gate. Wires add zero. Data paths only. Levels do not measure delay, slack or maximum frequency.',
        )}
      </div>
      {error && <pre role="alert">{error}</pre>}
      {report ? (
        <Results report={report} t={t} go={go} />
      ) : (
        <div className="pth-empty" aria-live="polite">
          <h3>
            {busy ? (
              <>
                <LoaderCircle className="spin" />
                {t('正在展开层级并映射通用门…', 'Flattening hierarchy and mapping generic gates…')}
              </>
            ) : (
              t(
                '从输入或寄存器 Q 追踪到输出或寄存器 D',
                'Trace input and register Q signals to outputs and register D pins',
              )
            )}
          </h3>
          <div className="pth-method">
            <code>IN / Q</code>
            <i />
            <code>{t('组合逻辑', 'Combinational logic')}</code>
            <i />
            <code>OUT / D</code>
          </div>
          <span>
            {t(
              '按当前顶层运行综合。选中终点查看最长结构路径，或从扇出列表回溯信号来源。',
              'Synthesize the current top. Select an endpoint for its deepest structural path, or backtrace a high-fanout signal.',
            )}
          </span>
        </div>
      )}
    </section>
  )
}

function Results({ report, t, go }: { report: PathReport; t: T; go: Props['go'] }) {
  const [hot, setHot] = useState(false)
  const [query, find] = useState('')
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<{ column: Column; desc: boolean }>({ column: 'depth', desc: true })
  const [page, move] = useState(0)
  const [choice, choose] = useState<number>()
  const { nodes, endpoints, status } = report
  const rows = useMemo(() => {
    const all: Row[] = hot
      ? nodes.flatMap((node, id) =>
          typeof node.bit === 'number' && node.fanout > 0 ? [{ id, node: id, name: node.name }] : [],
        )
      : endpoints.map((endpoint, id) => ({ id, node: endpoint.node, name: endpoint.name, endpoint }))
    const term = query.toLowerCase().trim()
    const value = (r: Row) => {
      const n = nodes[r.node]
      if (sort.column === 'name') return r.name
      if (sort.column === 'start') return n.start === undefined ? '' : nodes[n.start].name
      if (sort.column === 'depth') return n.depth ?? -1
      return n.fanout
    }
    return all
      .filter((r) => {
        const n = nodes[r.node]
        const start = n.start === undefined ? undefined : nodes[n.start]
        if (
          filter &&
          (filter === 'unknown' ? !n.unknown : filter !== r.endpoint?.kind && filter !== start?.kind)
        )
          return false
        return (
          !term ||
          [
            r.name,
            n.type,
            n.name,
            start?.name,
            r.endpoint?.type,
            sourceName(n.source),
            sourceName(r.endpoint?.source),
          ]
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      })
      .sort((a, b) => {
        const x = value(a),
          y = value(b)
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.desc ? -1 : 1)
      })
  }, [nodes, endpoints, query, hot, filter, sort])
  const visible = rows.slice(page * size, (page + 1) * size)
  const selected = visible.find((r) => r.id === choice) ?? visible[0]
  function switchTab(next: boolean) {
    setHot(next)
    find('')
    setFilter('')
    move(0)
    choose(undefined)
    setSort({ column: next ? 'fanout' : 'depth', desc: true })
  }
  function heading(column: Column, title: string) {
    const active = sort.column === column
    return (
      <th aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button
          onClick={() => {
            setSort({ column, desc: active ? !sort.desc : column === 'depth' || column === 'fanout' })
            move(0)
            choose(undefined)
          }}
        >
          {title}
          {active ? (sort.desc ? ' ↓' : ' ↑') : ''}
        </button>
      </th>
    )
  }
  function depth(index: number) {
    const n = nodes[index]
    return n.unknown ? '?' : (n.depth ?? 'CONST')
  }
  const maxFanout = nodes.reduce(
    (max, n) => (typeof n.bit === 'number' ? Math.max(max, n.fanout) : max),
    0,
  )
  return (
    <>
      <div className="pth-stats" data-testid="paths-result" data-state={status}>
        <b>
          {status === 'complete'
            ? t('完整', 'Complete')
            : status === 'partial'
              ? t('部分可用', 'Partial')
              : t('无法判定', 'Unresolved')}
        </b>
        <span>
          {status === 'complete' ? t('最长路径', 'Max depth') : t('已解析最长', 'Known maximum')}{' '}
          <strong data-testid="paths-depth">{report.knownDepth ?? '—'}</strong> {t('层', 'levels')}
        </span>
        <span>
          {t('通用门', 'Gates')} <b>{report.gates}</b>
        </span>
        <span>
          {t('触发器', 'FFs')} <b>{report.registers}</b>
        </span>
        <span>
          {t('终点', 'Endpoints')} <b>{endpoints.length}</b>
        </span>
        <span>
          {t('最大扇出', 'Peak fanout')} <b>{maxFanout}</b>
        </span>
      </div>
      {!!report.warnings.length && (
        <details className="pth-warnings">
          <summary>
            <AlertTriangle />
            {t('分析限制', 'Analysis limits')} · {report.warnings.length}　
            {t(
              '未知路径标为 ?，不计入已解析最长层数。',
              'Unresolved paths (?) are excluded from the known maximum.',
            )}
          </summary>
          <pre>{report.warnings.join('\n')}</pre>
        </details>
      )}
      <div className="pth-tools">
        <button data-testid="paths-endpoints" aria-pressed={!hot} onClick={() => switchTab(false)}>
          <Waypoints />
          {t('路径终点', 'Endpoints')}
        </button>
        <button data-testid="paths-fanout" aria-pressed={hot} onClick={() => switchTab(true)}>
          <GitFork />
          {t('扇出热点', 'Fanout')}
        </button>
        <div className="pth-spacer" />
        <select
          aria-label={t('路径筛选', 'Path filter')}
          value={filter}
          onChange={(e) => {
            move(0)
            choose(undefined)
            setFilter(e.target.value)
          }}
        >
          <option value="">{t('全部路径', 'All paths')}</option>
          <option value="input">{t('从输入出发', 'From input')}</option>
          <option value="q">{t('从 Q 出发', 'From Q')}</option>
          {!hot && (
            <>
              <option value="output">{t('到输出', 'To output')}</option>
              <option value="d">{t('到 D', 'To D')}</option>
            </>
          )}
          <option value="unknown">{t('未解析', 'Unresolved')}</option>
        </select>
        <label>
          <Search />
          <input
            data-testid="paths-search"
            type="search"
            aria-label={t('搜索路径', 'Search paths')}
            placeholder={t('信号、单元、文件', 'Signal, cell, file')}
            value={query}
            onChange={(e) => {
              move(0)
              choose(undefined)
              find(e.target.value)
            }}
          />
        </label>
      </div>
      {selected && (
        <PathDetail key={String(hot) + selected.id} row={selected} report={report} t={t} go={go} />
      )}
      <div className="pth-list">
        <div className="pth-list-head">
          <span>
            {hot
              ? t(
                  '扇出统计每位的负载引脚，含顶层输出、时钟与控制端。',
                  'Fanout counts load pins per bit, including outputs, clocks and controls.',
                )
              : t(
                  '每个终点保留一条最深路径。CONST 表示仅常量驱动。',
                  'One deepest path per endpoint. CONST means constant-driven.',
                )}
          </span>
          <Pager
            page={page}
            count={rows.length}
            set={(p) => {
              move(p)
              choose(undefined)
            }}
            t={t}
          />
        </div>
        <div className="pth-scroll">
          <table data-testid="paths-table">
            <thead>
              <tr>
                {heading('name', hot ? t('网络', 'Net') : t('终点', 'Endpoint'))}
                <th>{hot ? t('驱动', 'Driver') : t('类型', 'Type')}</th>
                {heading('start', t('起点', 'Start'))}
                {heading('depth', t('层数', 'Depth'))}
                {heading('fanout', t('扇出', 'Fanout'))}
                <th>{hot ? t('控制 / 输出', 'Control / out') : t('终点源码', 'Endpoint source')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const n = nodes[r.node]
                const start = n.start === undefined ? undefined : nodes[n.start]
                const location = r.endpoint?.source
                return (
                  <tr key={r.id} data-selected={r.id === selected?.id} onClick={() => choose(r.id)}>
                    <td title={r.name}>
                      <button aria-pressed={r.id === selected?.id}>{r.name}</button>
                    </td>
                    <td>{r.endpoint ? (r.endpoint.kind === 'd' ? 'FF · D' : 'OUT') : n.type}</td>
                    <td title={start?.name}>
                      {start ? (start.kind === 'q' ? 'Q' : 'IN') + ' · ' + start.name : '—'}
                    </td>
                    <td className="pth-level">{depth(r.node)}</td>
                    <td>{n.fanout}</td>
                    <td title={sourceName(location)}>
                      {hot ? n.controls + ' / ' + n.outputs : sourceName(location)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <div className="pth-note">{t('没有匹配项。', 'No matching entries.')}</div>}
      </div>
    </>
  )
}

function Pager({
  page,
  count,
  set,
  t,
}: {
  page: number
  count: number
  set: (i: number) => void
  t: T
}) {
  return (
    <div className="pth-pages">
      <button
        disabled={page === 0}
        aria-label={t('上一页', 'Previous page')}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <code>
        {count ? page * size + 1 : 0}–{Math.min(count, (page + 1) * size)} / {count}
      </code>
      <button
        disabled={(page + 1) * size >= count}
        aria-label={t('下一页', 'Next page')}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}

function outline(type: string) {
  switch (type) {
    case 'AND':
      return 'M-34 39H15Q34 39 34 56T15 73H-34Z'
    case 'OR':
      return 'M-42 39Q18 36 34 56Q18 76 -42 73Q-26 56 -42 39Z'
    case 'XOR':
      return 'M-42 39Q18 36 34 56Q18 76 -42 73Q-26 56 -42 39Z M-46 39Q-30 56 -46 73'
    case 'NOT':
      return 'M-34 35L26 56L-34 77Z M26 56a4 4 0 1 0 8 0a4 4 0 1 0-8 0'
    case 'MUX':
      return 'M-34 35L34 43V69L-34 77Z'
    default:
      return 'M-34 39H34V73H-34Z'
  }
}

function PathDetail({ row, report, t, go }: { row: Row; report: PathReport; t: T; go: Props['go'] }) {
  const stages = useMemo(() => {
    const chain: Stage[] = backtrace(report, row.node).map((i) => {
      const n = report.nodes[i]
      return {
        label: n.name,
        kind: n.kind,
        type: n.kind === 'q' ? 'FF · Q' : n.type,
        depth: n.depth,
        source: n.source,
        pin: n.pin,
        fanout: n.fanout,
      }
    })
    const end = row.endpoint
    if (end)
      chain.push({
        label: end.name,
        kind: end.kind,
        type: end.kind === 'd' ? 'FF · D' : 'OUT',
        source: end.source,
        depth: end.depth,
        pin: end.kind === 'd' ? 'D' : '',
      })
    return chain
  }, [row, report])
  const [active, focus] = useState(0)
  const view = useRef<HTMLDivElement>(null)
  const selected = stages[active]
  const windowSize = 32
  const first = Math.floor(active / windowSize) * windowSize
  const visible = stages.slice(first, first + windowSize)
  const step = 144
  const width = visible.length * step
  const source = selected.source
  useEffect(() => {
    const el = view.current
    if (!el) return
    const left = (active - first) * step
    if (left < el.scrollLeft || left + step > el.scrollLeft + el.clientWidth)
      el.scrollLeft = Math.max(0, left - el.clientWidth / 2 + step / 2)
  }, [active, first])
  return (
    <div className="pth-detail">
      <div className="pth-selection">
        <code>{row.name}</code>
        <span>{t('点击逻辑门查看对应源码。', 'Select a stage to inspect its source.')}</span>
        <div className="pth-spacer" />
        <div className="pth-pages">
          <button aria-label={t('路径起点', 'First stage')} disabled={!active} onClick={() => focus(0)}>
            <ChevronsLeft />
          </button>
          <button
            aria-label={t('上一级', 'Previous stage')}
            disabled={!active}
            onClick={() => focus(active - 1)}
          >
            <ChevronLeft />
          </button>
          <code>
            {active + 1} / {stages.length}
          </code>
          <button
            data-testid="paths-next"
            aria-label={t('下一级', 'Next stage')}
            disabled={active === stages.length - 1}
            onClick={() => focus(active + 1)}
          >
            <ChevronRight />
          </button>
          <button
            aria-label={t('路径终点', 'Last stage')}
            disabled={active === stages.length - 1}
            onClick={() => focus(stages.length - 1)}
          >
            <ChevronsRight />
          </button>
        </div>
      </div>
      <div className="pth-scroll pth-diagram" ref={view}>
        <svg
          width={width}
          height={122}
          data-testid="paths-graph"
          aria-label={t('所选结构路径', 'Selected structural path')}
        >
          {visible.map((s, i) => {
            const index = i + first
            return (
              <g
                key={index}
                transform={'translate(' + (i * step + step / 2) + ',0)'}
                role="button"
                tabIndex={0}
                aria-label={s.type + ' ' + s.label}
                aria-pressed={index === active}
                onClick={() => focus(index)}
                onKeyDown={(e) => {
                  if (['Enter', ' '].includes(e.key)) {
                    e.preventDefault()
                    focus(index)
                  }
                }}
              >
                <title>{s.type + ' · ' + s.label + ' · ' + sourceName(s.source)}</title>
                <rect x={-67} y="6" width="134" height="110" rx="4" />
                {index > 0 && (
                  <>
                    <path d="M-72 56H-34m-6 -4 6 4-6 4" />
                    <text x="-54" y="46">
                      {s.pin}
                    </text>
                  </>
                )}
                {index < stages.length - 1 && <path d="M34 56H72" />}
                <text y="23">
                  {s.kind === 'gate'
                    ? 'L' + (s.depth ?? '?')
                    : s.kind === 'q' || s.kind === 'input'
                      ? t('起点', 'Start')
                      : s.kind === 'd' || s.kind === 'output'
                        ? t('终点', 'End')
                        : '—'}
                </text>
                <g className={'pth-symbol pth-' + s.kind}>
                  <path d={outline(s.type)} />
                  <text x={s.type === 'NOT' ? -12 : 0} y="60">
                    {clip(s.type, 9)}
                  </text>
                </g>
                <text className="pth-net" y="94">
                  {clip(s.label, 17)}
                </text>
                <text y="109">{clip(sourceName(s.source), 17)}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="pth-source">
        <b>{selected.type}</b>
        <code>{selected.label}</code>
        {selected.fanout !== undefined && (
          <span>
            {t('扇出', 'Fanout')} {selected.fanout}
          </span>
        )}
        <div className="pth-spacer" />
        {source ? (
          <button data-testid="paths-source" onClick={() => go(source.file, source.line)}>
            <ArrowUpRight />
            {sourceName(source)}
          </button>
        ) : (
          <span>{t('此级没有可定位的源码。', 'No source location for this stage.')}</span>
        )}
      </div>
    </div>
  )
}
