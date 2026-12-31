import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FolderOpen,
  Minimize2,
  Play,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { scaleInfo, type T } from '../model.ts'
import { saveFile, type Draft, type Project } from '../studio/project.ts'
import { streamMode, streamLab, injectFault } from '../stream/index.ts'
import type { Trace } from '../vcd.ts'
import {
  checkFailure,
  streamFailure,
  reductionInputs,
  reduceProject,
  reductionZip,
  type Result,
  type Trial,
  type Failure,
} from './engine.ts'
import './reducer.css'

type Props = {
  p: Project
  t: T
  trace?: Trace
  stale: boolean
  restore: (draft: Draft) => void
  inject?: () => void
}
const format = (failure: Failure) => scaleInfo(failure.timescale).format(failure.time)
function copy(t: T) {
  return {
    status: {
      minimal: t('已验证 1-minimal', 'Verified 1-minimal'),
      unknown: t('无法证明', 'Inconclusive'),
      budget: t('预算用尽', 'Budget exhausted'),
      stopped: t('已停止', 'Stopped'),
      timeout: t('总时限已到', 'Deadline reached'),
      'no-failure': t('未复现', 'Not reproduced'),
    },
    outcome: {
      pass: t('未复现', 'Pass'),
      fail: t('复现', 'Fail'),
      unknown: t('无法判断', 'Unresolved'),
    },
    phase: {
      baseline: t('原始输入', 'Baseline'),
      empty: t('空输入', 'Empty'),
      subset: t('子集', 'Subset'),
      complement: t('补集', 'Complement'),
      single: t('单项删除', 'Delete one'),
    },
    reason: {
      same: t('同一失败', 'Same failure'),
      clean: t('目标通过', 'Check passed'),
      different: t('结果不同', 'Different failure'),
      timeout: t('超时', 'Timeout'),
      compile: t('编译错误', 'Compile error'),
      run: t('运行错误', 'Simulation error'),
      trace: t('缺少有效 VCD', 'No usable VCD'),
      invalid: t('无法检查', 'Cannot evaluate'),
      stopped: t('已停止', 'Stopped'),
      tool: t('工具异常', 'Tool error'),
    },
  }
}
function Signature({ value, t }: { value: Failure; t: T }) {
  return (
    <div className="rd-signature">
      <code>{value.signal}</code>
      <span>{value.kind}</span>
      <b>{format(value)}</b>
      {value.sample !== value.time && (
        <span>
          {t('采样', 'Sample')} {scaleInfo(value.timescale).format(value.sample)}
        </span>
      )}
      <span>{t('期望', 'Expected')}</span>
      <code>{value.expected}</code>
      <span>{t('实测', 'Observed')}</span>
      <code>{value.actual}</code>
    </div>
  )
}
export default function Reducer({ p, t, trace, stale, restore, inject }: Props) {
  const mode = useMemo(() => streamMode(p), [p])
  const spec = useMemo(() => reductionInputs(p), [p])
  const failures = useMemo(
    () =>
      trace && !stale && spec?.mode === 'stimulus'
        ? p.checks
            .flatMap((c, i) => {
              const failure = checkFailure(trace, c)
              return failure ? [{ failure, i }] : []
            })
            .sort((a, b) => a.failure.time - b.failure.time)
        : [],
    [p.checks, trace, stale, spec],
  )
  const hold = useMemo(
    () => (mode && trace && !stale ? streamFailure(trace) : undefined),
    [mode, trace, stale],
  )
  const [index, select] = useState<number>()
  const selected = failures.find((f) => f.i === index) ?? failures[0]
  const [budget, limit] = useState(64)
  const [seconds, timeout] = useState(60)
  const [result, finish] = useState<Result>()
  const [trials, record] = useState<Trial[]>([])
  const [pick, show] = useState<number>()
  const [page, turn] = useState(0)
  const [error, reportError] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | undefined>(undefined)
  const words = copy(t)
  const report = result?.report
  const inputs = spec?.inputs ?? []
  const pageSize = 80
  const visible = inputs.slice(page * pageSize, (page + 1) * pageSize)
  const target = hold ?? selected?.failure
  const recent = trials.at(-1)
  const best = report?.kept ?? [...trials].reverse().find((r) => r.outcome === 'fail')?.kept ?? inputs
  const current = pick !== undefined ? trials[pick] : undefined
  const subset = current?.kept ?? best
  const retained = new Set(subset)
  const streamed = spec?.mode === 'stream'
  const canRun = !!spec && mode !== 'clean' && !!trace && !stale && (streamed ? !!hold : !!selected)
  const valid =
    Number.isInteger(budget) &&
    budget >= 1 &&
    budget <= 256 &&
    Number.isInteger(seconds) &&
    seconds >= 1 &&
    seconds <= 300
  function reset() {
    finish(undefined)
    record([])
    show(undefined)
    reportError('')
    turn(0)
  }
  useEffect(() => {
    reset()
    select(undefined)
    setBusy(false)
    return () => {
      active.current?.abort()
      active.current = undefined
    }
  }, [p.id, p.files, p.stimulus, p.checks, p.top, p.bench, trace, stale])

  async function start() {
    if (!canRun || active.current || !valid) return
    const job = new AbortController()
    active.current = job
    reset()
    setBusy(true)
    try {
      const data = await reduceProject(p, {
        checkIndex: selected?.i,
        expectedFailure: target,
        budget,
        timeoutMs: seconds * 1000,
        signal: job.signal,
        onTrial: (trial) => {
          if (active.current === job) record((list) => [...list, trial])
        },
      })
      if (active.current === job) finish(data)
    } catch (error) {
      if (active.current === job) reportError((error as Error).message)
    } finally {
      if (active.current === job) {
        active.current = undefined
        setBusy(false)
      }
    }
  }
  const basename = p.name + '-reduced'
  function download() {
    if (!result?.draft) return
    try {
      saveFile(basename + '.zip', reductionZip(result), 'application/zip')
    } catch (error) {
      reportError((error as Error).message)
    }
  }
  const example = () => {
    const files = injectFault(streamLab.design, true)
    if (files) restore({ ...streamLab.design, files, name: 'AXI4-Stream · Hold failure' })
  }
  const progress = report
    ? words.status[report.status]
    : busy
      ? t('缩减中', 'Reducing')
      : t('等待运行', 'Ready')
  return (
    <div className="rd-work" data-testid="reducer-panel">
      <div className="rd-bar">
        <Minimize2 />
        <h2>{t('失败激励缩减', 'Failure reduction')}</h2>
        <span>ddmin · Icarus Verilog</span>
        <div className="rd-actions">
          <button
            disabled={!report}
            onClick={() =>
              report && saveFile(basename + '.json', JSON.stringify(report, null, 2), 'application/json')
            }
          >
            <Download />
            JSON
          </button>
          <button disabled={!result?.draft} onClick={download} data-testid="reduction-zip">
            <FileArchive />
            {t('工程与报告', 'Project + report')} ZIP
          </button>
          <button
            disabled={!result?.draft}
            onClick={() => result?.draft && restore(result.draft)}
            data-testid="open-reduction"
          >
            <FolderOpen />
            {t('打开副本', 'Open copy')}
          </button>
        </div>
      </div>
      <section>
        <div className="rd-controls">
          <strong>{t('失败目标', 'Failure target')}</strong>
          {streamed ? (
            <code>AXI4-Stream / M · HOLD</code>
          ) : (
            <select
              aria-label={t('选择断言', 'Select check')}
              disabled={busy || !failures.length}
              value={selected?.i ?? ''}
              onChange={(e) => {
                reset()
                select(Number(e.target.value))
              }}
            >
              {!failures.length && <option value="">{t('无可用失败', 'No failed check')}</option>}
              {failures.map(({ i, failure }) => (
                <option key={i} value={i}>
                  #{i + 1} · {failure.signal} / {failure.kind} · {format(failure)}
                </option>
              ))}
            </select>
          )}
          <label>
            {t('试验上限', 'Run limit')}
            <input
              type="number"
              min={1}
              max={256}
              value={budget || ''}
              disabled={busy}
              onChange={(e) => limit(Number(e.target.value))}
            />
          </label>
          <label>
            {t('总时限 (秒)', 'Timeout (s)')}
            <input
              type="number"
              min={1}
              max={300}
              value={seconds || ''}
              disabled={busy}
              onChange={(e) => timeout(Number(e.target.value))}
            />
          </label>
          {busy ? (
            <button className="rd-stop" onClick={() => active.current?.abort()}>
              <Square />
              {t('停止', 'Stop')}
            </button>
          ) : mode === 'clean' && inject ? (
            <button className="rd-start" onClick={inject} data-testid="reducer-inject">
              <TriangleAlert />
              {t('注入故障', 'Inject fault')}
            </button>
          ) : (
            <button
              className="rd-start"
              data-testid="reduce-run"
              disabled={!canRun || !valid}
              onClick={() => void start()}
            >
              <Play />
              {t('开始缩减', 'Reduce')}
            </button>
          )}
        </div>
        {error && (
          <p className="rd-warning" role="alert">
            {error}
          </p>
        )}
        {!valid && (
          <p className="rd-warning">
            {t('试验上限为 1–256 次，总时限为 1–300 秒。', 'Use 1–256 runs and 1–300 seconds.')}
          </p>
        )}
        {canRun && target ? (
          <Signature value={target} t={t} />
        ) : (
          <div className="rd-message">
            {!spec
              ? t(
                  '请打开包含 wb_stim.vh 的工程，或使用内置 AXI4-Stream 实验。',
                  'Use a project that includes wb_stim.vh or the built-in AXI4-Stream lab.',
                )
              : !trace || stale
                ? t('请先运行当前版本仿真。', 'Run a simulation of this revision first.')
                : mode === 'clean'
                  ? t(
                      '原始流水线无保持错误。注入故障后，可缩减 m_ready 拉低的周期。',
                      'The stock pipeline holds its output. Inject a fault to reduce the m_ready stall mask.',
                    )
                  : streamed
                    ? t('当前波形没有 HOLD 违规。', 'No HOLD violation in this trace.')
                    : t(
                        '请先制造一条失败断言。例如在环形计数器中跳到 0 ns，翻转 SW0。',
                        'Trigger a failed check first. In the ring counter, toggle SW0 at 0 ns.',
                      )}
            {(!spec || (mode === 'clean' && !inject)) && (
              <button onClick={example}>
                {t('新建故障副本', 'New faulty copy')}
                <ChevronRight />
              </button>
            )}
          </div>
        )}
        <div className="rd-strip">
          <b
            data-testid="reduction-status"
            className={report?.minimal ? 'rd-good' : report ? 'rd-warn' : ''}
          >
            {report?.minimal && <Check />}
            {progress}
          </b>
          <span>{streamed ? t('阻塞周期', 'Stalls') : t('激励事件', 'Events')}</span>
          <strong data-testid="reduction-size">
            {inputs.length}
            <ArrowRight />
            {best.length}
          </strong>
          <span>
            {t('重跑', 'Runs')} {trials.length}/{report?.budget ?? budget}
          </span>
          <span>
            {t('复现', 'Fail')} {trials.filter((t) => t.outcome === 'fail').length}
          </span>
          <span>
            {t('未复现', 'Pass')} {trials.filter((t) => t.outcome === 'pass').length}
          </span>
          <span>
            {t('未知', 'Unknown')} {trials.filter((t) => t.outcome === 'unknown').length}
          </span>
          {report && <code>{report.durationMs} ms</code>}
        </div>
      </section>
      <div className="rd-body">
        <section>
          <div className="rd-heading">
            <strong>{t('实验过程', 'Experiment log')}</strong>
            {recent && (
              <span>
                {t('最近一次', 'Last run')} #{recent.number} · {recent.durationMs} ms
              </span>
            )}
          </div>
          <div className="rd-table">
            <table>
              <thead>
                <tr>
                  {[
                    '#',
                    t('阶段', 'Phase'),
                    t('保留', 'Kept'),
                    t('判定', 'Outcome'),
                    t('原因', 'Reason'),
                    'ms',
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trials.map((trial, i) => (
                  <tr key={i} aria-selected={pick === i} onClick={() => show(i)}>
                    <td>
                      <button>#{trial.number}</button>
                    </td>
                    <td>{words.phase[trial.phase]}</td>
                    <td>{trial.kept.length}</td>
                    <td className={'rd-' + trial.outcome}>{words.outcome[trial.outcome]}</td>
                    <td>{words.reason[trial.reason]}</td>
                    <td>{trial.durationMs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!trials.length && (
              <p>
                {t(
                  '先重跑原始输入并固定首次失败，再测试空输入、子集和补集。每次都重新编译并仿真。',
                  'Reproduce the original failure first, then test the empty set, subsets and complements. Each trial compiles and simulates the design.',
                )}
              </p>
            )}
          </div>
          {current?.failure && <Signature value={current.failure} t={t} />}
          {current?.detail && <p className="rd-warning">{current.detail}</p>}
        </section>
        <section>
          <div className="rd-heading">
            <strong>
              {current
                ? '#' + current.number
                : report
                  ? t('最佳复现输入', 'Best reproducer')
                  : t('保留的输入', 'Retained inputs')}
            </strong>
            <span>
              {subset.length} / {inputs.length}
            </span>
            {inputs.length > pageSize && (
              <>
                <button
                  aria-label={t('上一页', 'Previous page')}
                  disabled={!page}
                  onClick={() => turn(page - 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {page + 1} / {Math.ceil(inputs.length / pageSize)}
                </span>
                <button
                  aria-label={t('下一页', 'Next page')}
                  disabled={(page + 1) * pageSize >= inputs.length}
                  onClick={() => turn(page + 1)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
            {current && <button onClick={() => show(undefined)}>{t('返回结果', 'Show result')}</button>}
          </div>
          <div className="rd-mask" aria-hidden="true">
            {visible.map((id) => (
              <i key={id} className={retained.has(id) ? 'on' : ''} />
            ))}
          </div>
          <div className="rd-table">
            <table>
              <thead>
                <tr>
                  <th>{streamed ? t('周期', 'Cycle') : '#'}</th>
                  <th>{streamed ? t('上升沿', 'Edge') : t('台架时间', 'TB time')}</th>
                  <th>{t('输入', 'Input')}</th>
                  <th>{t('状态', 'State')}</th>
                  <th>{t('单删试验', 'Without')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((id) => {
                  const item = p.stimulus[id]
                  const evidence = !current && report?.proof.find((item) => item.removed === id)
                  return (
                    <tr key={id} className={retained.has(id) ? 'rd-kept' : 'rd-off'}>
                      <td>{streamed ? id : id + 1}</td>
                      <td>{streamed ? 25 + 10 * id + ' ns' : '#' + item.time}</td>
                      <td>
                        {streamed
                          ? 'm_ready = 0'
                          : item.port.toUpperCase() +
                            ' = 0x' +
                            item.value
                              .toString(16)
                              .toUpperCase()
                              .padStart(item.port === 'sw' ? 2 : 1, '0')}
                      </td>
                      <td>{retained.has(id) ? t('保留', 'Keep') : t('移除', 'Drop')}</td>
                      <td>
                        {evidence ? (
                          <button onClick={() => show(evidence.trial - 1)}>
                            #{evidence.trial} · {words.outcome[evidence.outcome]}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div className="rd-foot">
        <b>{report?.minimal ? '1-minimal' : t('判定说明', 'How it works')}</b>
        <p>
          {report?.minimal
            ? t(
                '剩余每一项都做过单独删除试验，删除任意一项都无法复现同一失败。其他组合仍可能更小。',
                'Removing any single retained item was tested and lost this failure. Other combinations may be smaller.',
              )
            : report && result?.draft
              ? t(
                  '仅保留已经重跑并复现的最佳候选。未能证明每一项都不可删除。',
                  'The best reproduced candidate is available. Necessity of each item is not established.',
                )
              : t(
                  '仅在失败时间、目标、期望和实测全部相同时接受删减。编译错误、超时或缺失波形归为无法判断。',
                  'A reduction must preserve the target, time, expected and actual values. Compilation errors, timeouts or missing traces are inconclusive.',
                )}
        </p>
      </div>
    </div>
  )
}
