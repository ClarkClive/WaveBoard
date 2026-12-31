import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileInput,
  ListChecks,
  Play,
  Save,
} from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { saveFile, type Project } from '../studio/project.ts'
import { checkValue } from '../studio/verification.ts'
import type { Trace } from '../vcd.ts'
import {
  evaluateProperties,
  eventLimit,
  type PropertyReport,
  type RuleReport,
  type Outcome,
} from './engine.ts'
import { clockEdges, parseRules, readSource, fifoRules, streamRules, maxSource } from './rules.ts'
import './properties.css'

type Props = { p: Project; t: T; trace?: Trace; stale: boolean; seek: (time: number) => void }
type Preset = 'stream' | 'fifo' | 'basic' | 'known'
// The editor unmounts on waveform navigation. Keep a small in-memory draft
// cache so jumping to evidence never discards a user's unsaved rule text.
const sessions = new Map<string, { draft: string | null; applied: string | null; chosen?: number }>()
function labels(t: T) {
  return {
    pass: t('通过', 'Pass'),
    fail: t('失败', 'Fail'),
    unknown: 'X/Z',
    pending: t('未观测完', 'Pending'),
    uncovered: t('未覆盖', 'Uncovered'),
    hit: t('命中', 'Hit'),
    failure: t('失败', 'Failure'),
    aborted: t('复位中止', 'Aborted'),
  }
}
function examples(p: Project, trace?: Trace): Record<Preset, string> {
  const clk =
    trace?.signals.find((s) => s.width === 1 && /^(clk|clock|pclk)$/i.test(s.name))?.id ??
    p.bench + '.clk'
  const reset = trace?.signals.find((s) => s.width === 1 && /^(rst|reset)$/i.test(s.name))?.id
  const bus =
    trace?.signals.find((s) => s.id === p.bench + '.led') ??
    trace?.signals.find((s) => s.width <= 256 && s.id !== clk && s.id !== reset)
  return {
    stream: streamRules,
    fifo: fifoRules,
    known:
      'clock ' +
      clk +
      ' posedge before\n' +
      (reset ? 'disable ' + reset + '=1\n' : '') +
      'Defined output: if * -> 0 known ' +
      (bus?.id ?? p.bench + '.led'),
    basic:
      'clock ' +
      clk +
      ' posedge before\n' +
      (reset ? 'disable ' + reset + '=1\n' : '') +
      'Acknowledge: if ' +
      p.bench +
      '.req=1 -> 1..4 expect ' +
      p.bench +
      '.ack=1\nBus held: if ' +
      p.bench +
      '.valid=1 & ' +
      p.bench +
      '.ready=0 -> 1 stable ' +
      p.bench +
      '.data',
  }
}
function stored(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
export default function Properties({ p, trace, t, seek, stale }: Props) {
  const key = 'wb:properties:v1:' + p.id
  const presets = useMemo(() => examples(p, trace), [p, trace])
  const defaultText =
    p.top === 'axis_pipe' || trace?.signals.some((s) => s.id === 'tb.m_valid')
      ? presets.stream
      : p.top === 'fifo_demo'
        ? presets.fifo
        : presets.known
  const [saved, setSaved] = useState(() => stored(key))
  const [draft, edit] = useState<string | null>(() => sessions.get(key)?.draft ?? saved)
  const source = draft ?? defaultText
  const [applied, setApplied] = useState<string | null>(() => sessions.get(key)?.applied ?? saved)
  const current = applied ?? defaultText
  const dirty = current !== source
  const [note, notify] = useState('')
  const [chosen, select] = useState<number | undefined>(() => sessions.get(key)?.chosen)
  useEffect(() => {
    sessions.delete(key)
    if (sessions.size >= 12) sessions.delete(sessions.keys().next().value!)
    sessions.set(key, { draft, applied, chosen })
  }, [key, draft, applied, chosen])
  const input = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const { report, error } = useMemo(() => {
    if (!trace || stale) return {}
    try {
      return { report: evaluateProperties(trace, current, t) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [current, trace, stale, t])
  function apply(text: string) {
    edit(text)
    setApplied(text)
    notify('')
    select(undefined)
  }
  function save() {
    try {
      localStorage.setItem(key, source)
      setSaved(source)
      notify(t('规则已保存到本机', 'Saved on this device'))
    } catch {
      notify(t('保存失败，请导出 JSON', 'Save failed. Export JSON instead.'))
    }
  }
  async function load(file: File) {
    try {
      if (file.size > 16 * 1024 * 1024) throw Error('JSON > 16 MiB')
      apply(readSource(await file.text(), t))
    } catch (e) {
      notify((e as Error).message)
    }
  }
  const selected =
    report?.rules[chosen ?? -1] ?? report?.rules.find((r) => r.status !== 'pass') ?? report?.rules[0]
  const display = labels(t)
  const details = report && !dirty && trace && selected
  const [search, query] = useState('')
  const matching = useMemo(
    () =>
      search && trace
        ? trace.signals.filter((s) => s.id.toLowerCase().includes(search.toLowerCase())).slice(0, 12)
        : [],
    [search, trace],
  )
  return (
    <div className="pr-work" data-testid="property-panel">
      <div className="pr-bar">
        <h2>
          <Activity />
          {t('时序断言', 'Temporal checks')}
        </h2>
        <span>
          {trace ? trace.timescale + ' · ' + trace.signals.length + ' ' + t('个信号', 'signals') : 'VCD'}
        </span>
        <div className="pr-actions">
          <button onClick={save} disabled={!source.trim()}>
            <Save />
            {t('保存', 'Save')}
          </button>
          <button onClick={() => saved && apply(saved)} disabled={!saved || source === saved}>
            {t('加载已存', 'Reload saved')}
          </button>
          <button onClick={() => input.current?.click()}>
            <FileInput />
            {t('导入', 'Import')}
          </button>
          <input
            hidden
            ref={input}
            type="file"
            accept=".json,.txt"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              if (file) void load(file)
              e.currentTarget.value = ''
            }}
          />
          <button
            onClick={() =>
              saveFile(
                p.name + '-properties.json',
                JSON.stringify({ version: 1, source, report: dirty ? undefined : report }, null, 2),
                'application/json',
              )
            }
          >
            <Download />
            JSON
          </button>
        </div>
      </div>
      <div className="pr-top">
        <section>
          <div className="pr-title">
            <strong>
              {t('规则集', 'Ruleset')}
              {source !== saved && draft !== null ? ' *' : ''}
            </strong>
            <select
              aria-label={t('载入示例', 'Use example')}
              value=""
              onChange={(e) => apply(presets[e.target.value as Preset])}
            >
              <option value="" disabled>
                {t('载入示例', 'Use example')}
              </option>
              <option value="stream">AXI4-Stream</option>
              <option value="fifo">FIFO</option>
              <option value="basic">{t('请求与应答', 'Request / ACK')}</option>
              <option value="known">{t('已知值', 'Known values')}</option>
            </select>
            <button
              className="pr-run"
              data-testid="evaluate-properties"
              onClick={() => apply(source)}
              disabled={!trace || stale}
            >
              <Play />
              {t('分析', 'Analyze')}
            </button>
          </div>
          <textarea
            ref={editor}
            aria-label={t('时序规则', 'Property rules')}
            spellCheck={false}
            maxLength={maxSource}
            wrap="off"
            value={source}
            onChange={(e) => {
              edit(e.target.value)
              notify('')
            }}
          />
          <div className="pr-assist">
            <input
              placeholder={t('查找并插入信号', 'Find and insert signal')}
              aria-label={t('查找信号', 'Find signal')}
              value={search}
              onChange={(e) => query(e.target.value)}
            />
            <small role="status">
              {note || t('按边沿采样 · 规则子集', 'Sampled checks · limited syntax')}
            </small>
          </div>
          {search && (
            <div className="pr-found">
              {matching.length
                ? matching.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        const el = editor.current
                        if (!el) return
                        const at = el.selectionStart + s.id.length
                        edit(
                          (
                            source.slice(0, el.selectionStart) +
                            s.id +
                            source.slice(el.selectionEnd)
                          ).slice(0, maxSource),
                        )
                        query('')
                        requestAnimationFrame(() => {
                          el.focus()
                          el.setSelectionRange(at, at)
                        })
                      }}
                    >
                      {s.id}
                    </button>
                  ))
                : t('没有匹配的信号', 'No matching signals')}
            </div>
          )}
          <details>
            <summary>{t('语法、采样与判定', 'Syntax and sampling')}</summary>
            <code>
              clock tb.clk posedge before
              <br />
              disable tb.rst=1
              <br />
              ACK: if tb.req=1 -&gt; 1..3 expect tb.ack=1
            </code>
            <p>
              {t(
                'before 读沿前一刻，after 读沿后稳定值。posedge / negedge 选择上升沿或下降沿。disable 在采样沿屏蔽触发并中止待决检查。',
                'before samples one tick earlier. after uses settled values. Choose posedge or negedge. A sampled disable cancels pending checks.',
              )}
            </p>
            <p>
              {t(
                '每个条件为真的沿都独立触发。* 表示每拍，& 连接条件。窗口含两端。expect 至少一次，hold 每拍为真，stable 每拍等于触发值，known 每拍无 X/Z。',
                'Each true edge triggers independently. Use * for every edge and & for AND. In the inclusive window, expect needs one match, hold needs all, stable compares each sample to the trigger and known checks for X/Z.',
              )}
            </p>
            <p>
              {t(
                '命中率 = 命中 /（确定触发 − 复位中止）。X/Z 与末尾不足单列。规则仅保存在本浏览器，跳转前请保存。',
                'Hit rate = hits / (definite triggers − reset aborts). Unknown and incomplete samples are separate. Save locally before leaving.',
              )}
            </p>
          </details>
        </section>
        <section>
          <div className="pr-title">
            <ListChecks />
            <strong>{t('覆盖概览', 'Coverage')}</strong>
            {details && (
              <>
                <span>
                  {report.clock} · {report.edge === 'posedge' ? '↑' : '↓'} {report.sample}
                </span>
                <span>
                  {report.samples} {t('沿', 'edges')} · {report.masked} {t('屏蔽', 'masked')}
                </span>
                <b className={'pr-' + report.status} data-testid="property-status">
                  {display[report.status]}
                </b>
              </>
            )}
          </div>
          {details ? (
            <div className="pr-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      t('规则', 'Rule'),
                      t('状态', 'Status'),
                      t('触发', 'Triggers'),
                      t('命中', 'Hits'),
                      t('失败', 'Fail'),
                      'X/Z',
                      t('待定', 'Tail'),
                      t('中止', 'Abort'),
                      t('命中率', 'Hit rate'),
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rules.map((r, i) => (
                    <tr key={r.name} onClick={() => select(i)} aria-selected={r === selected}>
                      <td>
                        <button>{r.name}</button>
                      </td>
                      <td className={'pr-' + r.status}>{display[r.status]}</td>
                      <td>{r.triggered}</td>
                      <td>{r.hits}</td>
                      <td className={r.failures ? 'pr-fail' : ''}>{r.failures}</td>
                      <td>{r.unknown}</td>
                      <td>{r.pending}</td>
                      <td>{r.aborted}</td>
                      <td>{r.triggered === r.aborted ? '—' : Number(r.coverage.toFixed(1)) + '%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pr-note" role="status">
              {stale
                ? t('源码已修改，请重新仿真。', 'Source changed. Run the simulation again.')
                : !trace
                  ? t('请运行仿真或载入 VCD。', 'Simulate or load a VCD.')
                  : dirty
                    ? t('规则已修改，请点分析。', 'Edited rules. Click Analyze.')
                    : error}
            </p>
          )}
        </section>
      </div>
      {details && (
        <Inspect key={selected.name + current} rule={selected} {...{ t, trace, report, seek, source }} />
      )}
    </div>
  )
}

function Inspect({
  rule,
  report,
  trace,
  source,
  t,
  seek,
}: {
  rule: RuleReport
  report: PropertyReport
  trace: Trace
  source: string
  t: T
  seek: (time: number) => void
}) {
  const display = labels(t)
  const [filter, show] = useState<Outcome | ''>(
    rule.failures ? 'failure' : rule.unknown ? 'unknown' : rule.pending ? 'pending' : '',
  )
  const [index, select] = useState(0)
  const events = rule.events.filter((e) => !filter || e.outcome === filter)
  const event = events[index] ?? events[0]
  const { format } = scaleInfo(report.timescale)
  const { edges, terms } = useMemo(() => {
    const spec = parseRules(trace, source, t)
    const edges = clockEdges(spec.clock, spec.edge)
    const found = spec.rules.find((r) => r.name === rule.name)!
    const terms = [
      ...new Map(
        [...spec.disable, ...found.when, ...found.then].map((term) => [term.name, term]),
      ).values(),
    ]
    return { edges, terms }
  }, [source, trace, t, rule])
  const [start, move] = useState(0)
  const cycle = event ? event.cycle - 1 + event.offset : 0
  const center = (c: number) => move(Math.max(0, Math.min(edges.length - 8, c - 3)))
  useEffect(() => {
    center(cycle)
  }, [cycle, edges])
  const counts = Object.entries(rule.latencies)
  const max = Math.max(1, ...Object.values(rule.latencies))
  const page = edges.slice(start, start + 8)
  return (
    <div className="pr-bottom">
      <section>
        <div className="pr-title">
          <strong>{rule.name}</strong>
          <span>
            {rule.mode} · +{rule.min}
            {rule.min !== rule.max ? '…' + rule.max : ''}
          </span>
          <select
            value={filter}
            aria-label={t('筛选记录', 'Filter evidence')}
            onChange={(e) => {
              show(e.target.value as Outcome | '')
              select(0)
            }}
          >
            <option value="">{t('全部', 'All')}</option>
            {(['failure', 'unknown', 'pending', 'aborted', 'hit'] as const).map((k) => (
              <option key={k} value={k}>
                {display[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="pr-scroll pr-events">
          <table>
            <thead>
              <tr>
                {[
                  t('结果', 'Result'),
                  t('触发', 'Trigger'),
                  t('判定', 'Decision'),
                  t('拍差', 'Cycles'),
                  t('信号', 'Signal'),
                  t('期望', 'Expected'),
                  t('实测', 'Actual'),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((item, i) => (
                <tr
                  key={i}
                  aria-selected={event === item}
                  onClick={() => {
                    select(i)
                    center(item.cycle - 1 + item.offset)
                  }}
                >
                  <td>
                    <button className={'pr-' + item.outcome}>{display[item.outcome]}</button>
                  </td>
                  <td>{format(item.trigger)}</td>
                  <td>{format(item.time)}</td>
                  <td>+{item.offset}</td>
                  <td>{item.signal}</td>
                  <td>{item.expected}</td>
                  <td>{item.actual}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!event && (
            <p className="pr-note">
              {!rule.triggered && !rule.unknown
                ? t('没有有效触发。请检查输入和复位。', 'No trigger. Check inputs and reset.')
                : t('当前筛选没有记录。', 'No records match.')}
            </p>
          )}
        </div>
        <div className="pr-foot">
          {t('每类保留前', 'First')} {eventLimit}{' '}
          {t('条明细，统计覆盖全部。', 'per outcome shown. Totals include all.')}
          {rule.uncertain > 0 && (
            <span>
              {t('触发或复位未知', 'Unknown trigger/reset')} {rule.uncertain}
            </span>
          )}
        </div>
      </section>
      <section>
        <div className="pr-title">
          <strong>{t('采样窗口', 'Sample window')}</strong>
          <button
            aria-label={t('前八拍', 'Previous 8')}
            disabled={start === 0}
            onClick={() => move(Math.max(0, start - 8))}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label={t('后八拍', 'Next 8')}
            disabled={start + 8 >= edges.length}
            onClick={() => move(start + 8)}
          >
            <ChevronRight />
          </button>
          {event && (
            <button className="pr-jump" data-testid="property-seek" onClick={() => seek(event.time)}>
              <ArrowUpRight />
              {t('波形', 'Wave')} {format(event.time)}
            </button>
          )}
        </div>
        <div className="pr-scroll">
          <table className="pr-samples">
            <thead>
              <tr>
                <th>{report.clock}</th>
                {page.map((time) => (
                  <th key={time}>
                    <button onClick={() => seek(time)}>{format(time)}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {terms.map((term) => (
                <tr key={term.name}>
                  <td>{term.name}</td>
                  {page.map((time) => {
                    const tick = time - (report.sample === 'before' ? 1 : 0)
                    return (
                      <td
                        key={time}
                        className={
                          event?.time === time
                            ? 'pr-decision'
                            : event?.trigger === time
                              ? 'pr-origin'
                              : ''
                        }
                      >
                        <button title={format(tick)} onClick={() => seek(tick)}>
                          {checkValue(term.sample(tick))}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pr-foot">
          {t(
            '列头跳转时钟沿，数值跳转采样时刻。',
            'Headers seek the clock edge. Values seek the sample.',
          )}
          {event && (
            <span>
              {event.reason === 'tail'
                ? t('记录结束', 'Trace ended')
                : event.reason === 'reset'
                  ? t('复位', 'Reset')
                  : event.reason === 'trigger'
                    ? t('触发条件', 'Trigger')
                    : t('应答', 'Response')}
            </span>
          )}
        </div>
        <div className="pr-bars">
          <strong>{t('命中延迟', 'Hit latency')}</strong>
          {!counts.length
            ? '—'
            : counts.map(([n, num]) => (
                <div key={n}>
                  <span>+{n}</span>
                  <i style={{ width: Math.max(2, (100 * num) / max) + '%' }} />
                  <b>{num}</b>
                </div>
              ))}
        </div>
      </section>
    </div>
  )
}
