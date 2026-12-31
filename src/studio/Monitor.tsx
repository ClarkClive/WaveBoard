import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Eye,
  Activity,
  ArrowUpRight,
  ArrowLeftRight,
  CheckCircle2,
  CircleAlert,
  CornerDownRight,
  ListFilter,
  ScanLine,
  Search,
  SkipBack,
  SkipForward,
  X,
  Undo2,
  Zap,
  Waves,
  Binary,
} from 'lucide-react'
import { bitRange, formatValue, valueAt, type Trace, type Signal } from '../vcd.ts'
import { scaleInfo, type T } from '../model.ts'
import { scan, strip, transitions } from './instruments.ts'
import type { WatchState } from './Watch.tsx'
import type { StreamReport } from '../stream/index.ts'

type Common = { t: T; trace: Trace; now: number; seek: (time: number) => void }
export type Probe = { query: string; id?: string }

function Spark({ s, end }: { s: Signal; end: number }) {
  const bins = useMemo(() => strip(s, end), [s, end])
  const scale = [15, 3, 9, 2, 7]
  return (
    <svg viewBox="0 0 96 18" width="96" height="18" aria-hidden="true">
      {bins.map((v, i) => (
        <path
          key={i}
          stroke={v === 4 ? '#f3b86c' : '#5dd8bc'}
          d={'M' + i + ' ' + scale[bins[i - 1] ?? v] + 'V' + scale[v] + 'h1' + (v === 3 ? 'v14' : '')}
        />
      ))}
    </svg>
  )
}
export function ProbePanel({
  trace,
  t,
  now,
  seek,
  probe,
  pin,
  close,
  watch,
  toggle,
}: Common & WatchState & { probe: Probe; pin: (id: string) => void; close: () => void }) {
  const [query, search] = useState(probe.query)
  const [limit, more] = useState(60)
  const [id, select] = useState(probe.id)
  const rows = useMemo(() => scan(trace, query), [trace, query])
  const selected = rows.find((s) => s.id === id) ?? (rows.length === 1 ? rows[0] : undefined)
  const { prev, next } = selected ? transitions(selected, now) : {}
  useEffect(() => {
    search(probe.query)
    select(probe.id)
    more(60)
  }, [probe])
  const action = (s: Signal) => {
    select(s.id)
    pin(s.id)
  }
  return (
    <section className="instrument panel probe-box" data-testid="probe-panel">
      <div className="instrument-title">
        <ScanLine />
        {t('信号探针', 'Signal probe')}
        <span>
          {rows.length} / {trace.signals.length}
        </span>
        <button onClick={close} title={t('返回监视器', 'Back to monitor')}>
          <X />
        </button>
      </div>
      <label className="probe-search">
        <Search />
        <input
          value={query}
          aria-label={t('搜索信号路径', 'Search signal path')}
          onChange={(e) => {
            search(e.target.value)
            more(60)
            select(undefined)
          }}
          placeholder="tb.dut.…"
        />
      </label>
      <div className="trace-list">
        {rows.slice(0, limit).map((s) => (
          <button
            key={s.id}
            onClick={() => action(s)}
            aria-pressed={selected === s}
            title={s.id + ' · ' + t('置顶至波形', 'Pin to top of waves')}
          >
            <span>
              {s.id}
              <small>{bitRange(s)}</small>
            </span>
            <Spark s={s} end={trace.end} />
            <b>{formatValue(valueAt(s, now), 'hex')}</b>
          </button>
        ))}
        {rows.length > limit && (
          <button onClick={() => more(limit + 60)}>{t('显示更多', 'Show more')}</button>
        )}
        {!rows.length && (
          <p>
            {t(
              '当前波形没有匹配信号。请检查层级或测试台中的 $dumpvars。',
              'No matching net. Check the hierarchy and $dumpvars.',
            )}
          </p>
        )}
      </div>
      {selected ? (
        <div className="probe-selected">
          <div>
            <Binary />
            <code>{selected.id}</code>
            <span>{scaleInfo(trace.timescale).format(now)}</span>
          </div>
          <pre>{valueAt(selected, now)}</pre>
          <div>
            <button disabled={prev === undefined} onClick={() => seek(prev!)}>
              <SkipBack />
              {t('上一跳变', 'Previous')}
            </button>
            <button disabled={next === undefined} onClick={() => seek(next!)}>
              {t('下一跳变', 'Next')}
              <SkipForward />
            </button>
            <button
              onClick={() => toggle(selected.id)}
              disabled={!watch.includes(selected.id) && watch.length >= 12}
              aria-pressed={watch.includes(selected.id)}
            >
              <Eye />
              {watch.includes(selected.id) ? t('已监视', 'Watching') : t('监视', 'Watch')}
            </button>
            <button onClick={() => action(selected)}>
              <Waves />
              {t('置顶', 'Pin')}
            </button>
          </div>
        </div>
      ) : (
        <p>
          {t(
            '选择完整路径以固定信号。快览标出跳变和未知电平。',
            'Choose a path to pin. The overview marks changes and unknowns.',
          )}
        </p>
      )}
    </section>
  )
}

type Options = Common & {
  report: StreamReport
  open: () => void
  explore: () => void
  inject?: () => void
  fault: boolean
  stale: boolean
}
export function StreamMonitor({
  trace,
  t,
  now,
  seek,
  report,
  open,
  explore,
  inject,
  fault,
  stale,
}: Options) {
  const { transactions, cycles, emitted, accepted, throughput, stalls, latency, errors } = report
  const [filter, only] = useState(false)
  const first = errors[0]
  const ok = report.status === 'pass'
  const rows = useRef<HTMLDivElement>(null)
  const beats = useMemo(() => transactions.filter((tx) => tx.input || tx.output), [transactions])
  const { format } = scaleInfo(trace.timescale)
  const selected = useMemo(() => {
    const issue = errors.find((e) => e.time === now || e.edge === now)
    if (issue?.index !== undefined) return beats.find((tx) => tx.index === issue.index)
    for (let i = beats.length - 1; i >= 0; i--)
      if ((beats[i].output ?? beats[i].input)!.time <= now) return beats[i]
  }, [errors, beats, now])
  const lines = filter ? beats.filter((tx) => !tx.match) : beats
  const [page, showPage] = useState(0)
  const pageCount = Math.ceil(lines.length / 200)
  const current = Math.min(Math.max(0, pageCount - 1), page)
  useEffect(() => {
    if (selected && !filter) showPage(Math.floor(beats.indexOf(selected) / 200))
  }, [filter, beats, selected])
  useEffect(() => {
    const row = rows.current?.querySelector<HTMLElement>('[aria-current=true]')
    if (!row || !rows.current) return
    const box = rows.current,
      y = row.offsetTop
    if (y < box.scrollTop || y + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = Math.max(0, y - box.clientHeight / 2)
  }, [selected, current])
  const pct = (n: number) => Math.max(0, Math.min(100, (n * 100) / Math.max(trace.end, 1)))
  const bands = useMemo(() => {
    const n = Math.max(1, Math.min(180, cycles))
    const data = Array.from({ length: n }, () => [0, 0, 0])
    for (const row of beats) {
      for (const [i, b] of [row.input, row.output].entries())
        if (b) {
          const v = data[Math.min(n - 1, Math.floor((n * b.time) / Math.max(trace.end, 1)))]
          v[i]++
          if (!row.match) v[2]++
        }
    }
    return data
  }, [beats, cycles, trace.end])
  const detail = t('事务分析', 'Transactions')
  return (
    <section className="panel instrument flow-monitor" data-testid="monitor">
      <div className="instrument-title">
        <ArrowLeftRight />
        {t('数据流监视器', 'Stream monitor')}
        <span>AXI4-Stream</span>
        <button title={t('信号探针', 'Probe')} onClick={explore}>
          <ScanLine />
        </button>
        <button aria-label={detail} title={detail} onClick={open}>
          <ArrowUpRight />
        </button>
      </div>
      <div className="meter-row">
        <div>
          <small>{t('传输完成', 'Emitted')}</small>
          <strong>
            {emitted}
            <em> / {accepted}</em>
          </strong>
        </div>
        <div>
          <small>{t('吞吐率', 'Throughput')}</small>
          <strong>
            {(throughput * 100).toFixed(2)}
            <em>%</em>
          </strong>
        </div>
        <div>
          <small>{t('平均延迟', 'Mean latency')}</small>
          <strong>
            {latency ? latency.mean.toFixed(3) : '—'}
            <em> cyc</em>
          </strong>
        </div>
        <div>
          <small>{t('阻塞周期', 'Stalls')}</small>
          <strong>
            {stalls}
            <em> cyc</em>
          </strong>
        </div>
      </div>
      <div className="flow-ribbon">
        <div>
          <small>S</small>
          <small>M</small>
        </div>
        <button
          title={t(
            '按时间显示输入与输出握手，点击定位',
            'Input and output handshakes over time. Click to seek',
          )}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            seek(Math.round(((e.clientX - r.left) / r.width) * trace.end))
          }}
        >
          <svg
            width="100%"
            height="30"
            viewBox={'0 0 ' + bands.length * 10 + ' 30'}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {bands.map(([a, b, fail], i) => (
              <g key={i}>
                <rect
                  x={i * 10}
                  width="8"
                  y="1"
                  height="12"
                  fill={!a ? '#222e3e' : fail ? '#f4a372' : '#639efc'}
                />
                <rect
                  x={i * 10}
                  width="8"
                  y="17"
                  height="12"
                  fill={!b ? '#222e3e' : fail ? '#f4a372' : '#41c7b1'}
                />
              </g>
            ))}
          </svg>
          <i style={{ left: pct(now) + '%' }} />
        </button>
      </div>
      <div className="tx-head">
        <span>{t('传输记录', 'Transfers')}</span>
        <button onClick={() => only(!filter)} aria-pressed={filter}>
          <ListFilter />
          {filter ? t('显示全部', 'Show all') : t('仅异常', 'Mismatches')}
        </button>
        <button onClick={open}>
          {t('详情', 'Inspect')}
          <ArrowUpRight />
        </button>
      </div>
      <div className="tx-row tx-label">
        <span>#</span>
        <span>{t('输入值', 'Input')}</span>
        <span>{t('输出值', 'Output')}</span>
        <span>LAST</span>
        <span>{t('延迟', 'Latency')}</span>
        <span>{t('出队沿', 'Out edge')}</span>
      </div>
      <div className="tx-table" ref={rows}>
        {lines.slice(current * 200, current * 200 + 200).map((tx) => (
          <button
            key={tx.index}
            className={'tx-row' + (tx.match ? '' : ' bad')}
            aria-current={tx === selected}
            onClick={() => seek((tx.output ?? tx.input)!.time)}
            title={t('跳到沿前采样点', 'Jump to the pre-edge sample')}
          >
            <span>{String(tx.index).padStart(2, '0')}</span>
            <span>{tx.input?.data ?? '—'}</span>
            <span>{tx.output?.data ?? '—'}</span>
            <span>{tx.output?.last === '1' ? <CornerDownRight /> : '·'}</span>
            <span>{tx.latency == null ? '—' : tx.latency + ' cyc'}</span>
            <span>{tx.output ? format(tx.output.edge) : '—'}</span>
          </button>
        ))}
        {!lines.length && <p>{t('没有匹配的传输', 'No matching transfers')}</p>}
        {pageCount > 1 && (
          <div className="tx-pages">
            <button disabled={!current} onClick={() => showPage(current - 1)}>
              ←
            </button>
            {current + 1} / {pageCount}
            <button disabled={current >= pageCount - 1} onClick={() => showPage(current + 1)}>
              →
            </button>
          </div>
        )}
      </div>
      <div className="tx-status">
        <button
          className={stale ? '' : ok ? 'good' : 'bad'}
          onClick={() => (first ? seek(first.time) : open())}
        >
          {stale ? <Activity /> : ok ? <CheckCircle2 /> : <CircleAlert />}
          {stale
            ? t('待重新仿真', 'Rerun required')
            : ok
              ? t('传输一致', 'All matched')
              : first
                ? t('首个异常', 'First issue') + ' · ' + format(first.edge)
                : t('结果未定', 'Inconclusive')}
        </button>
        {inject && (
          <button className="fault-action" data-testid="inject" onClick={inject}>
            {fault ? <Undo2 /> : <Zap />}
            {fault ? t('恢复设计', 'Restore RTL') : t('注入故障', 'Inject fault')}
          </button>
        )}
      </div>
    </section>
  )
}
