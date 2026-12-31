import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  Bug,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  FileCode2,
  RotateCcw,
  Waves,
} from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import type { Trace } from '../vcd.ts'
import { saveFile, type Project } from '../studio/project.ts'
import {
  analyzeStream,
  streamCsv,
  injectFault,
  streamMode,
  streamFaultLine,
  type StreamIssue,
  type StreamReport,
  type Transaction,
} from './index.ts'
import './stream.css'

type Props = {
  p: Project
  t: T
  trace?: Trace
  stale: boolean
  busy: boolean
  apply: (files: Project['files']) => void
  seek: (time: number) => void
  go: (file: string, line: number) => void
}
type AnalysisProps = Pick<Props, 't' | 'seek'> & { report: StreamReport }
const id = (n: number) => String(n).padStart(2, '0')
const dash = '—'
const issueName = (kind: StreamIssue['kind'], t: T) =>
  ({
    hold: t('阻塞时载荷改变', 'Payload changed during stall'),
    payload: t('数据或 LAST 不匹配', 'Data or LAST mismatch'),
    order: t('输出早于输入', 'Output before input'),
    unknown: t('握手或有效载荷含 X/Z', 'X/Z in handshake or payload'),
    'missing-reset': t('缺少启动复位', 'Missing initial reset'),
    reset: t('采集中途复位或出现 X/Z', 'Reset or X/Z during capture'),
    pending: t('结束时仍有待传输数据', 'Transfer pending at end'),
    clock: t('时钟含 X/Z', 'Unknown clock'),
    empty: t('无完整传输', 'No transfers'),
    limit: t('超过 16384 周期', '16,384-cycle limit'),
    packet: t('末包缺少 LAST', 'Missing final LAST'),
  })[kind]

function Metrics({ report: r, t }: Omit<AnalysisProps, 'seek'>) {
  const metric = (name: string, value: string | number, unit: string) => (
    <div>
      <span>{name}</span>
      <b>{value}</b>
      <small>{unit}</small>
    </div>
  )
  return (
    <div className="axis-metrics">
      {metric(t('输入 / 输出', 'Input / output'), r.accepted + ' / ' + r.emitted, 'beats')}
      {metric(t('输出数据包', 'Output packets'), r.packets, 'TLAST')}
      {metric(
        t('输入 / 输出阻塞', 'Stalls · S / M'),
        r.sourceStalls + ' / ' + r.stalls,
        t('拍', 'cycles'),
      )}
      {metric(
        t('吞吐率', 'Throughput'),
        (r.throughput * 100).toFixed(2) + '%',
        r.emitted + ' / ' + r.cycles,
      )}
      {metric(t('平均延迟', 'Mean latency'), r.latency?.mean.toFixed(3) ?? dash, t('拍', 'cycles'))}
      {metric(
        t('最短 / 最长', 'Min / max latency'),
        r.latency ? r.latency.min + ' / ' + r.latency.max : dash,
        t('拍', 'cycles'),
      )}
    </div>
  )
}

const windowSize = 48
const cell = 25,
  left = 86
const xAt = (slot: number) => left + (slot + 0.5) * cell

function Timing({
  report,
  t,
  selected,
  select,
  seek,
}: { selected: number; select: (n: number) => void } & AnalysisProps) {
  const { format } = scaleInfo(report.timescale)
  const active = report.transactions[selected]
  const cycle = active?.input?.cycle ?? active?.output?.cycle ?? 0
  const [page, setPage] = useState(() => Math.floor(cycle / windowSize))
  const chart = useRef<HTMLDivElement>(null)
  const pages = Math.ceil(report.samples.length / windowSize)
  const start = page * windowSize
  const samples = report.samples.slice(start, start + windowSize)
  const n = samples.length
  const width = left + cell * n + 8
  const selectedSlot = cycle - start
  const peak = Math.max(2, ...samples.map((v) => v.depth))
  const incidents = new Set(report.errors.map((e) => e.side + e.cycle))
  useEffect(() => {
    setPage(Math.floor(cycle / windowSize))
  }, [cycle])
  useEffect(() => {
    const box = chart.current
    if (!box) return
    if (selectedSlot < 0 || selectedSlot >= n) box.scrollLeft = 0
    else {
      const left = xAt(selectedSlot)
      if (left < box.scrollLeft + 80 || left > box.scrollLeft + box.clientWidth - 70)
        box.scrollLeft = Math.max(0, left - box.clientWidth / 3)
    }
  }, [selectedSlot, n])
  if (!n) return null
  return (
    <div className="axis-chart">
      <div className="axis-line">
        <strong>{t('握手时序', 'Handshake timing')}</strong>
        <div className="axis-legend">
          <span>
            <i />
            {t('接收', 'In')}
          </span>
          <span>
            <i />
            {t('发出', 'Out')}
          </span>
          <span>
            <i />
            {t('阻塞', 'Stall')}
          </span>
          <span>◢ LAST</span>
        </div>
        <span className="axis-right">
          C{id(start)} – C{id(start + n - 1)}
        </span>
        {pages > 1 && (
          <div className="axis-pager">
            <button
              aria-label={t('上段时序', 'Earlier cycles')}
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label={t('下段时序', 'Later cycles')}
              disabled={page >= pages - 1}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div className="axis-tracks" ref={chart} data-testid="stream-timing">
        <svg
          viewBox={'0 0 ' + width + ' 158'}
          style={{ minWidth: width, maxWidth: Math.max(width, Math.floor(width * 1.35)) }}
          role="img"
          aria-label={t(
            '输入输出逐拍握手与在途数量',
            'Input and output handshakes with in-flight beat counts',
          )}
        >
          <text x="13" y="19">
            {t('周期', 'Cycle')}
          </text>
          <text x="13" y="47" className="ax-in">
            S_AXIS
          </text>
          <text x="13" y="104" className="ax-out">
            M_AXIS
          </text>
          <text x="13" y="139">
            {t('在途', 'In flight')}
          </text>
          {samples.map((s, i) => {
            const x = left + i * cell
            return (
              <g key={s.cycle}>
                <path
                  d={'M' + x + ' 25V148'}
                  stroke={s.cycle % 4 === 0 ? '#344257' : '#202836'}
                  strokeDasharray={s.cycle % 4 ? '2 3' : undefined}
                />
                <text
                  textAnchor="middle"
                  x={xAt(i)}
                  y={18}
                  className={i === selectedSlot ? 'ax-bright' : ''}
                >
                  {s.cycle < 1000 ? s.cycle : i % 4 ? '' : s.cycle}
                </text>
                <rect
                  x={x + 3}
                  y={146 - (Math.max(0, s.depth) * 24) / peak}
                  width={cell - 6}
                  height={(Math.max(0, s.depth) * 24) / peak}
                  fill="#304761"
                />
                {s.depth > 0 && (
                  <text textAnchor="middle" x={xAt(i)} y={143} className="ax-bright">
                    {s.depth}
                  </text>
                )}
              </g>
            )
          })}
          <path d={'M' + left + ' 146H' + (width - 8)} stroke="#344257" />
          {report.transactions
            .filter(
              (tx) => tx.input && tx.output && tx.input.cycle < start + n && tx.output.cycle >= start,
            )
            .map((tx) => {
              const from = xAt(tx.input!.cycle - start),
                to = xAt(tx.output!.cycle - start)
              const on = selected === tx.index
              if (from < left || to > width) return null
              return (
                <path
                  key={tx.index}
                  d={'M' + from + ' 54C' + from + ' 71 ' + to + ' 71 ' + to + ' 88'}
                  stroke={tx.match ? (on ? '#80bbff' : '#314760') : '#ec8287'}
                  strokeWidth={on ? 2.5 : 1.2}
                  fill="none"
                />
              )
            })}
          {samples.map((s, i) => (
            <g key={s.cycle}>
              {(['s', 'm'] as const).map((side) => {
                const p = s[side]
                const on = p.index === selected
                const y = side === 's' ? 31 : 88
                const x = left + i * cell + 1
                const active = p.state === 'transfer',
                  blocked = p.state === 'blocked'
                const bad = incidents.has(side + s.cycle)
                const ink = bad ? '#ff898b' : blocked ? '#f3b86c' : side === 's' ? '#659fff' : '#50cfbd'
                return (
                  <g
                    key={side}
                    className="axis-slot"
                    onClick={() => (active || blocked ? select(p.index) : seek(s.time))}
                  >
                    <title>
                      {'C' +
                        s.cycle +
                        '  ' +
                        format(s.time) +
                        '  ' +
                        side.toUpperCase() +
                        '  VALID=' +
                        p.valid +
                        '  READY=' +
                        p.ready +
                        '  DATA=' +
                        p.data +
                        '  LAST=' +
                        p.last}
                    </title>
                    <rect
                      x={x}
                      y={y}
                      width={cell - 2}
                      height={23}
                      rx={2}
                      fill={active || blocked || bad ? ink : '#19222e'}
                      fillOpacity={active && on ? 1 : active ? 0.3 : blocked ? 0.18 : 1}
                      stroke={
                        bad ? '#ff898b' : on && active ? '#e0f1ff' : active || blocked ? ink : '#26303c'
                      }
                      strokeOpacity={bad || on ? 1 : 0.4}
                    />
                    {active && (
                      <text
                        x={xAt(i)}
                        y={y + 15}
                        textAnchor="middle"
                        style={{ fill: on ? '#0d1118' : '#dce4f0' }}
                      >
                        {p.index < 100 ? id(p.index) : '··'}
                      </text>
                    )}
                    {blocked && (
                      <path
                        d={'M' + (x + 5) + ' ' + (y + 17) + 'l7 -11m-1 11l7 -11'}
                        stroke={ink}
                        strokeWidth={1.5}
                      />
                    )}
                    {(active || blocked) && p.last === '1' && (
                      <path d={'M' + (x + 16) + ' ' + (y + 22) + 'h6v-6Z'} fill="#ecf4ff" />
                    )}
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
      </div>
      <div className="axis-note">
        {t(
          '方格内为传输序号，曲线连接同序号的输入和输出。阻塞时 VALID=1、READY=0。点击方格选择事务。',
          'Cells show beat indices. Curves pair input and output by order. A stall means VALID=1, READY=0. Select a cell to inspect a beat.',
        )}
      </div>
    </div>
  )
}

function Inspect({ t, report, seek, tx }: { tx: Transaction } & AnalysisProps) {
  const { format } = scaleInfo(report.timescale)
  return (
    <div className="axis-inspect" data-testid="stream-inspector">
      <div className="axis-line">
        <strong>
          {t('事务', 'Beat')} #{id(tx.index)}
        </strong>
        <span>
          {t('包', 'Packet')} {tx.input?.packet ?? dash}
        </span>
        <span className={'axis-right ' + (tx.match ? 'axis-ok' : 'axis-bad')}>
          {tx.match ? t('载荷匹配', 'Payload match') : t('未匹配', 'Unmatched')}
        </span>
      </div>
      <dl>
        <dt>{t('采样端', 'Channel')}</dt>
        <dd className="ax-in">S_AXIS</dd>
        <dd className="ax-out">M_AXIS</dd>
        <dt>TDATA</dt>
        <dd>{tx.input?.data ?? dash}</dd>
        <dd className={tx.input?.data === tx.output?.data ? '' : 'axis-bad'}>
          {tx.output?.data ?? dash}
        </dd>
        <dt>TLAST</dt>
        <dd>{tx.input?.last ?? dash}</dd>
        <dd className={tx.input?.last === tx.output?.last ? '' : 'axis-bad'}>
          {tx.output?.last ?? dash}
        </dd>
        <dt>{t('沿', 'Edge')}</dt>
        {[tx.input, tx.output].map((beat, i) => (
          <dd key={i}>{beat ? format(beat.edge) : dash}</dd>
        ))}
        <dt>{t('采样点', 'Sample')}</dt>
        {[tx.input, tx.output].map((beat, i) => (
          <dd key={i}>
            {beat ? (
              <button
                className="axis-link"
                data-testid={i ? 'stream-output' : 'stream-input'}
                onClick={() => seek(beat.time)}
              >
                {format(beat.time)}
                <ArrowUpRight />
              </button>
            ) : (
              dash
            )}
          </dd>
        ))}
      </dl>
      <div className="axis-note">
        {t(
          '取上升沿前一个时间单位的稳定值，避开寄存器更新。',
          'Sample one tick before each rising edge, before register updates.',
        )}
      </div>
    </div>
  )
}

function Errors({ t, report: r, seek }: AnalysisProps) {
  const { format } = scaleInfo(r.timescale)
  if (!r.errors.length)
    return (
      <div className="axis-checks">
        <div className="axis-line">
          <strong>{t('检查结果', 'Scoreboard')}</strong>
          <CheckCircle2 className="axis-right axis-ok" />
        </div>
        {[
          [t('输入阻塞保持', 'Input stability'), r.sourceStalls],
          [t('输出阻塞保持', 'Output stability'), r.stalls],
          [t('数据与 LAST 顺序', 'Ordered data & LAST'), r.emitted],
        ].map(([label, n]) => (
          <div key={label}>
            <span>{label}</span>
            <b className="axis-ok">{n ? n + ' / ' + n : t('未触发', 'No stalls')}</b>
          </div>
        ))}
      </div>
    )
  return (
    <div className="axis-checks">
      <div className="axis-line">
        <strong>
          {t('诊断', 'Diagnostics')} · {r.errors.length}
        </strong>
        <span className="axis-right">DATA / LAST</span>
      </div>
      <div className="axis-incidents">
        {r.errors.slice(0, 100).map((e, i) => (
          <button
            key={i}
            data-testid={i === 0 ? 'stream-first-error' : undefined}
            onClick={() => seek(e.time)}
          >
            <span>
              <b>
                {e.side.toUpperCase()} · {issueName(e.kind, t)}
              </b>
              <small>
                {format(e.time)} <ArrowUpRight />
              </small>
            </span>
            <span>
              {t('期望', 'Expected')} {e.expected} · {t('实测', 'Actual')} {e.actual}
            </span>
          </button>
        ))}
        {r.errors.length > 100 && <p>{t('仅列出前 100 项', 'Showing first 100 issues')}</p>}
      </div>
    </div>
  )
}

function Results({ report, t, seek }: AnalysisProps) {
  const { format } = scaleInfo(report.timescale)
  const first =
    report.errors.find((e) => e.index !== undefined)?.index ??
    report.transactions.find((tx) => tx.latency === report.latency?.max)?.index ??
    0
  const [chosen, setChosen] = useState(first)
  const [filter, change] = useState<'all' | 'last' | 'issues'>('all')
  const current = useRef<HTMLTableRowElement>(null)
  const selected = report.transactions[chosen]
  const problems = useMemo(() => new Set(report.errors.map((e) => e.index)), [report])
  const visible = useMemo(
    () =>
      report.transactions.filter(
        (tx) =>
          filter === 'all' ||
          (filter === 'last'
            ? tx.input?.last === '1' || tx.output?.last === '1'
            : !tx.match || problems.has(tx.index)),
      ),
    [filter, report, problems],
  )
  const pageSize = 100
  const [page, turn] = useState(0)
  const start = page * pageSize
  const rows = visible.slice(start, start + pageSize)
  function select(index: number) {
    if (!report.transactions[index]) return
    const pos = visible.findIndex((tx) => tx.index === index)
    if (pos < 0) change('all')
    turn(Math.floor((pos < 0 ? index : pos) / pageSize))
    setChosen(index)
  }
  useEffect(() => {
    const row = current.current
    const container = row?.closest('.axis-scroll')
    if (!row || !container) return
    const top = row.offsetTop
    if (
      top < container.scrollTop + 30 ||
      top + row.offsetHeight > container.scrollTop + container.clientHeight
    )
      container.scrollTop = Math.max(0, top - container.clientHeight / 3)
  }, [chosen, filter, page])
  return (
    <>
      <Metrics t={t} report={report} />
      <Timing {...{ t, report, seek, select }} selected={chosen} />
      <div className="axis-grid">
        <div className="axis-ledger">
          <div className="axis-line">
            <strong>
              {t('传输记录', 'Transfers')} · {visible.length}
            </strong>
            <div className="axis-pager axis-right">
              {(['all', 'last', 'issues'] as const).map((key, i) => (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  onClick={() => {
                    change(key)
                    turn(0)
                  }}
                >
                  {[t('全部', 'All'), 'TLAST', t('异常', 'Issues')][i]}
                </button>
              ))}
            </div>
            {visible.length > pageSize && (
              <div className="axis-pager">
                <button
                  disabled={!page}
                  onClick={() => turn(page - 1)}
                  aria-label={t('上一页', 'Previous page')}
                >
                  <ChevronLeft />
                </button>
                {page + 1}/{Math.ceil(visible.length / pageSize)}
                <button
                  disabled={start + pageSize >= visible.length}
                  onClick={() => turn(page + 1)}
                  aria-label={t('下一页', 'Next page')}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          <div className="axis-scroll">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('包', 'Pkt')}</th>
                  <th>{t('输入采样', 'In sample')}</th>
                  <th>{t('期望值', 'Expected')}</th>
                  <th>{t('输出采样', 'Out sample')}</th>
                  <th>{t('实测值', 'Observed')}</th>
                  <th>
                    LAST
                    <br />S / M
                  </th>
                  <th>{t('延迟', 'Latency')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((tx) => {
                  const bad = !tx.match || problems.has(tx.index)
                  return (
                    <tr
                      key={tx.index}
                      ref={tx.index === chosen ? current : null}
                      data-current={tx.index === chosen}
                      data-error={bad}
                      data-testid={'stream-tx-' + tx.index}
                      onClick={() => select(tx.index)}
                    >
                      <td>
                        <button onClick={() => select(tx.index)}>
                          {bad ? '! ' : ''}
                          {id(tx.index)}
                        </button>
                      </td>
                      <td>{tx.input?.packet ?? dash}</td>
                      <td>
                        {tx.input ? (
                          <button className="axis-link" onClick={() => seek(tx.input!.time)}>
                            {format(tx.input.time)}
                          </button>
                        ) : (
                          dash
                        )}
                      </td>
                      <td>{tx.input?.data ?? dash}</td>
                      <td>
                        {tx.output ? (
                          <button className="axis-link" onClick={() => seek(tx.output!.time)}>
                            {format(tx.output.time)}
                          </button>
                        ) : (
                          dash
                        )}
                      </td>
                      <td className={tx.match ? '' : 'axis-bad'}>{tx.output?.data ?? dash}</td>
                      <td>
                        {tx.input?.last ?? dash} / {tx.output?.last ?? dash}
                      </td>
                      <td>
                        {tx.latency ?? dash}
                        {tx.latency !== undefined && (
                          <i
                            style={{
                              width: Math.max(
                                1,
                                Math.round((42 * tx.latency) / Math.max(1, report.latency?.max ?? 1)),
                              ),
                            }}
                          />
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!rows.length && <p>{t('没有符合条件的传输。', 'No matching transfers.')}</p>}
          </div>
        </div>
        <div className="axis-sidebar">
          {selected && <Inspect {...{ t, report, seek }} tx={selected} />}
          <Errors {...{ t, report, seek }} />
        </div>
      </div>
      <div className="axis-note">
        {t(
          '按握手顺序比对数据和 LAST。吞吐率为输出传输数除以复位后的时钟拍数。延迟仅统计匹配项，单位为时钟周期。',
          'Compare data and LAST in handshake order. Throughput is output beats per active cycle. Latency includes matched beats only, in clock cycles.',
        )}
      </div>
    </>
  )
}

export default function Stream({ p, t, trace, stale, busy, apply, seek, go }: Props) {
  const report = useMemo(
    () => (!busy && !stale && trace ? analyzeStream(trace) : undefined),
    [trace, stale, busy],
  )
  const mode = streamMode(p)
  const fault = mode === 'fault'
  const labels = {
    pass: t('通过', 'Pass'),
    fail: t('失败', 'Fail'),
    inconclusive: t('不确定', 'Inconclusive'),
  }
  function toggle() {
    const files = injectFault(p, !fault)
    if (files && !busy) apply(files)
  }
  return (
    <section className="axis-panel" data-testid="stream-panel">
      <div className="axis-head">
        <h2>
          <Activity /> AXI4-Stream
        </h2>
        {report && (
          <span
            className="axis-status"
            data-testid="stream-status"
            data-status={report.status}
            role="status"
          >
            {report.status === 'pass' ? <CheckCircle2 /> : <CircleAlert />}
            {labels[report.status]}
            {report.errors.length ? ' · ' + report.errors.length : ''}
          </span>
        )}
        {report && (
          <small>
            {report.width} bit · {report.cycles} {t('周期', 'cycles')} · {report.timescale}
          </small>
        )}
        <div className="axis-tools">
          {mode && (
            <>
              <button onClick={() => go('axis_pipe.v', streamFaultLine)}>
                <FileCode2 />
                axis_pipe.v:{streamFaultLine}
              </button>
              <button
                className={fault ? 'axis-fix' : 'axis-fault'}
                disabled={busy}
                data-testid={fault ? 'stream-repair' : 'stream-inject'}
                onClick={toggle}
                title={t(
                  '仅切换内置 RTL 的输出寄存器使能条件，随后重新仿真。',
                  'Toggle the stock output register enable and rerun simulation.',
                )}
              >
                {fault ? <RotateCcw /> : <Bug />}
                {fault ? t('修复并仿真', 'Repair & run') : t('注入覆盖故障', 'Inject overwrite')}
              </button>
            </>
          )}
          <button
            data-testid="stream-csv"
            disabled={!report?.transactions.length}
            onClick={() =>
              report && saveFile('axis-transfers.csv', streamCsv(report), 'text/csv;charset=utf-8')
            }
          >
            <Download />
            CSV
          </button>
        </div>
      </div>
      {report ? (
        <Results
          key={report.status + '-' + report.cycles + '-' + report.accepted}
          {...{ report, t, seek }}
        />
      ) : (
        <div className="axis-empty">
          <Waves />
          <strong>
            {busy
              ? t('正在仿真…', 'Simulation running…')
              : stale
                ? t('波形已过期，请重新仿真。', 'Trace out of date. Run the simulation again.')
                : trace
                  ? t('当前波形缺少匹配的握手端口。', 'No matching stream interface in this trace.')
                  : t('请运行仿真或载入波形。', 'Simulate the design or load a trace.')}
          </strong>
          <code>tb.clk · tb.rst · tb.[s/m]_valid · ready · data · last</code>
          <p>
            {t(
              '使用高有效复位及同宽、原样转发的输入和输出数据。',
              'Requires active-high reset and a width-preserving, in-order pass-through stream.',
            )}
          </p>
        </div>
      )}
    </section>
  )
}
