import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, AudioLines, ChevronLeft, ChevronRight, Download, Info } from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import type { Trace } from '../vcd.ts'
import { saveFile } from '../studio/project.ts'
import {
  jsonReport,
  sampledAt,
  scan,
  signature,
  starter,
  type Capture,
  type Scan,
  type TriggerConfig,
} from './engine.ts'
import { Scope, outcomes, type View, type LinkTools } from './Scope.tsx'
import { Controls } from './Controls.tsx'
import './trigger.css'

type Props = LinkTools & { trace?: Trace; t: T; projectId: string }
const filters = ['all', 'hit', 'timeout', 'unknown', 'pending'] as const
type Mode = (typeof filters)[number]
const perPage = 6

// Sample at most one event per pixel bin. The table still lists every event.
function Timeline({
  trace,
  result,
  selection,
  select,
  t,
}: {
  trace: Trace
  result: Scan
  selection: Capture | undefined
  select: (index: number) => void
  t: T
}) {
  const { captures, edges } = result
  const { format } = scaleInfo(trace.timescale)
  const bins = useMemo(() => {
    const visible = new Map<number, Capture>()
    for (const event of captures) visible.set(Math.floor((edges[event.stop] / trace.end) * 512), event)
    return Array.from(visible.values())
  }, [trace.end, edges, captures])
  const x = (i: number) => (edges[i] / trace.end) * 1000
  const interval = (event: Capture, picked = false) => (
    <g key={event.arm} className={'tg-' + event.kind} opacity={picked ? 1 : 0.7}>
      <line
        x1={x(event.arm)}
        x2={x(event.stop)}
        y1={22}
        y2={22}
        stroke="currentColor"
        strokeWidth={picked ? 6 : 4}
        strokeLinecap="round"
      />
      <line
        x1={x(event.stop)}
        x2={x(event.stop)}
        y1={picked ? 6 : 12}
        y2={picked ? 38 : 32}
        stroke="currentColor"
        strokeWidth={picked ? 4 : 2.5}
        strokeLinecap="round"
      />
    </g>
  )
  function nearest(time: number) {
    let low = 0,
      high = captures.length - 1
    while (low < high) {
      const middle = (low + high) >>> 1
      if (edges[captures[middle].stop] < time) low = middle + 1
      else high = middle
    }
    const prev = captures[low - 1],
      found = captures[low]
    if (prev && time - edges[prev.stop] < edges[found.arm] - time) return low - 1
    return low
  }
  return (
    <div className="tg-overview">
      <svg
        viewBox="0 0 1000 44"
        aria-hidden="true"
        preserveAspectRatio="none"
        style={{ cursor: captures.length ? 'crosshair' : 'default' }}
        onClick={(e) => {
          if (!captures.length) return
          const box = e.currentTarget.getBoundingClientRect()
          select(nearest(((e.clientX - box.left) / box.width) * trace.end))
        }}
      >
        {Array.from({ length: 41 }, (_, i) => (
          <line
            key={i}
            x1={i * 25}
            x2={i * 25}
            y1={i % 5 ? 19 : 15}
            y2={i % 5 ? 25 : 29}
            stroke="#344358"
          />
        ))}
        <line x1="0" y1={22} x2="1000" y2={22} stroke="#344358" strokeWidth="2" />
        {bins.map((e) => interval(e))}
        {selection && (
          <>
            <rect
              x={x(selection.arm) - 7}
              width={x(selection.stop) - x(selection.arm) + 14}
              y="1"
              height="42"
              rx="5"
              fill="#8cbaff18"
              stroke="#92b7ec80"
            />
            {interval(selection, true)}
          </>
        )}
      </svg>
      <div>
        <span>{format(0)}</span>
        <small>{t('全程概览 · 点选定位', 'Full trace · click to select')}</small>
        <span>{format(trace.end)}</span>
      </div>
    </div>
  )
}

function Captures({
  selection,
  setIndex,
  list,
  result,
  t,
  trace,
  config,
}: View & { selection: number; setIndex: (index: number) => void; list: Capture[] }) {
  const { format } = scaleInfo(trace.timescale)
  const { edges } = result
  const start = Math.floor(selection / perPage) * perPage
  const labels = outcomes(t)
  const sequence = !!config.b.length
  return (
    <section className="tg-panel tg-index">
      <div className="tg-page">
        <h3>{t('采集记录', 'Captures')}</h3>
        <span>
          {selection + 1} / {list.length}
        </span>
        <button
          type="button"
          className="tg-icon"
          title={t('上一条', 'Previous')}
          data-testid="trigger-prev"
          disabled={selection === 0}
          onClick={() => setIndex(selection - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          className="tg-icon"
          title={t('下一条', 'Next')}
          data-testid="trigger-next"
          disabled={selection >= list.length - 1}
          onClick={() => setIndex(selection + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="tg-scroll">
        <div className={'tg-list' + (sequence ? '' : ' tg-one')}>
          <div className="tg-row tg-row-title">
            <span>#</span>
            <span>{t('状态', 'Status')}</span>
            <span>{t('起点 A', 'Arm A')}</span>
            {sequence && (
              <>
                <span>{t('结束沿', 'Stop edge')}</span>
                <span>{t('等待', 'Wait')}</span>
              </>
            )}
          </div>
          {list.slice(start, start + perPage).map(({ arm, stop, kind }, i) => (
            <button
              key={arm}
              className="tg-row"
              type="button"
              data-testid="trigger-row"
              aria-pressed={selection === start + i}
              onClick={() => setIndex(start + i)}
            >
              <span>{String(start + i + 1).padStart(2, '0')}</span>
              <span className={'tg-status tg-' + kind}>{labels[kind]}</span>
              <span>{format(edges[arm])}</span>
              {sequence && (
                <>
                  <span>{format(edges[stop])}</span>
                  <span className="tg-bar">
                    <span>
                      <i
                        className={'tg-' + kind}
                        style={{ width: ((stop - arm) / config.window) * 100 + '%' }}
                      />
                    </span>
                    {stop - arm} {t('拍', 'cy')}
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      </div>
      {list.length > perPage && (
        <div className="tg-pages">
          <button type="button" disabled={!start} onClick={() => setIndex(start - perPage)}>
            {t('上一页', 'Prev page')}
          </button>
          <input
            type="range"
            aria-label={t('选择采集记录', 'Select capture')}
            min={0}
            max={list.length - 1}
            value={selection}
            onChange={(e) => setIndex(+e.target.value)}
          />
          <button
            type="button"
            disabled={start + perPage >= list.length}
            onClick={() => setIndex(start + perPage)}
          >
            {t('下一页', 'Next page')}
          </button>
        </div>
      )}
    </section>
  )
}
function Results(props: View & LinkTools) {
  const { t, trace, result, config } = props
  const { captures, counts, unknownA, partialA } = result
  const [pick, setPick] = useState<{ source: Scan; index: number; mode: Mode }>({
    source: result,
    index: 0,
    mode: 'all',
  })
  const firstUnknown =
    result.firstUnknownA === undefined
      ? undefined
      : sampledAt(result.edges[result.firstUnknownA], config.phase)
  useEffect(() => {
    if (pick.source !== result) setPick({ source: result, index: 0, mode: 'all' })
  }, [result, pick.source])
  const { index, mode } = pick.source === result ? pick : { index: 0, mode: 'all' as const }
  const setIndex = (index: number, filter: Mode = mode) =>
    setPick({ source: result, index, mode: filter })
  const list = useMemo(
    () => (mode === 'all' ? captures : captures.filter((e) => e.kind === mode)),
    [captures, mode],
  )
  const event = list[index]
  const labels = { ...outcomes(t), all: t('全部', 'All') }
  return (
    <div className="tg-results">
      <section className="tg-panel tg-summary">
        <div className="tg-head">
          <h3>
            <AudioLines />
            {t('扫描结果', 'Trigger scan')}
          </h3>
          <span data-testid="trigger-scanned">
            {result.edges.length.toLocaleString()} {t('拍', 'cycles')} · {result.rows[0].name}{' '}
            {config.edge === 'posedge' ? '↑' : '↓'}
          </span>
          <button
            type="button"
            data-testid="trigger-json"
            onClick={() =>
              saveFile(
                'trigger-captures.json',
                JSON.stringify(jsonReport(trace, config, result)),
                'application/json',
              )
            }
          >
            <Download /> JSON
          </button>
        </div>
        <div className="tg-filters">
          {filters.map((key) => {
            const count = key === 'all' ? captures.length : counts[key]
            if (key === 'timeout' && !config.b.length) return null
            if ((key === 'pending' || key === 'unknown') && !count) return null
            return (
              <button
                type="button"
                className={'tg-' + key}
                key={key}
                data-testid={'trigger-filter-' + key}
                aria-pressed={key === mode}
                disabled={!count}
                onClick={() => setIndex(0, key)}
              >
                {labels[key]}
                <b>{count}</b>
              </button>
            )
          })}
        </div>
        <Timeline {...{ trace, result, t }} selection={event} select={(n) => setIndex(n, 'all')} />
        {firstUnknown !== undefined && (
          <div className="tg-unknown-a">
            <span>
              {t(
                'A 有 ' + unknownA + ' 拍因 X/Z 无法判定',
                'Indeterminate A samples (X/Z) · ' + unknownA,
              )}
            </span>
            <button
              type="button"
              onClick={() => props.seek(firstUnknown)}
              data-testid="trigger-uncertain"
            >
              {t('首次', 'First')} {scaleInfo(trace.timescale).format(firstUnknown)} <ArrowUpRight />
            </button>
          </div>
        )}
        {!!partialA && (
          <p className="tg-info">
            {t('末段 A 连续采样不足', 'Incomplete A streak at end')} · {partialA}/{config.hold}
          </p>
        )}
      </section>
      {event ? (
        <>
          <Scope {...props} event={event} />
          <Captures {...props} selection={index} {...{ list, setIndex }} />
        </>
      ) : (
        <Notice>
          {t(
            '没有采集记录。请检查采样相位、A 的条件和连续拍数。',
            'No captures. Check sample phase, conditions for A and the hold count.',
          )}
        </Notice>
      )}
    </div>
  )
}
function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="tg-panel tg-note" role="status" data-testid="trigger-notice">
      <Info />
      {children}
    </div>
  )
}
function Analyzer({ trace, projectId, t, seek, clip }: Props & { trace: Trace }) {
  const [custom, setCustom] = useState<{ q: TriggerConfig; shape: string }>()
  const initial = useMemo(() => starter(trace), [trace])
  const q = custom?.q ?? initial
  const run = useMemo(() => {
    try {
      if (custom && signature(trace, q) !== custom.shape)
        throw Error(
          t(
            '波形通道已改变。请恢复推荐条件或重新选择匹配的通道。',
            'Channel layout changed. Restore defaults or select compatible signals.',
          ),
        )
      return { result: scan(trace, q, t) }
    } catch (e) {
      return { reason: (e as Error).message }
    }
  }, [trace, q, custom, t])
  return (
    <>
      <Controls
        {...{ t, trace, projectId }}
        config={q}
        valid={!!run.result}
        update={(q) => setCustom({ q, shape: signature(trace, q) })}
        reset={() => setCustom(undefined)}
      />
      {run.result ? (
        <Results {...{ t, trace, seek, clip }} config={q} result={run.result} />
      ) : (
        <Notice>{run.reason}</Notice>
      )}
    </>
  )
}
export function Trigger(props: Props) {
  const { trace, t } = props
  return (
    <div className="tg-container" data-testid="trigger-panel">
      <div className="tg-layout">
        {!trace ? (
          <Notice>
            {t(
              '运行仿真或导入 VCD，即可在已有波形中搜索触发片段。',
              'Simulate or import a VCD to search the captured waveforms.',
            )}
          </Notice>
        ) : !trace.signals.some((s) => s.width === 1) ? (
          <Notice>{t('波形中缺少单比特时钟。', 'A 1-bit clock signal is required.')}</Notice>
        ) : (
          <Analyzer {...props} key={props.projectId} trace={trace} />
        )}
      </div>
    </div>
  )
}
