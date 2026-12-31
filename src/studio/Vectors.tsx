import { useState, useEffect, useRef } from 'react'
import { Table2, Play, Square, Download, ArrowUpRight, ClipboardList } from 'lucide-react'
import type { T } from '../model.ts'
import { saveFile, type Project, type Stimulus } from './project.ts'
import type { Trace } from '../vcd.ts'
import { parseCases, eventsFor, type Snapshot, type VectorSuite } from './vectors.ts'
import Matrix from './vectors.worker.ts?worker'
import './vectors.css'

function defaults(p: Project, trace: Trace): VectorSuite {
  const signal = trace.signals.find((s) => s.id === p.bench + '.led') ?? trace.signals[0]
  const start = { at: 0, sample: Math.min(10, trace.end), signal: signal.id }
  if (p.top === 'orbit') return { ...start, cases: '01,0,0x01\n35,0,0x35\n80,0,0x80\nFF,0,0xFF' }
  if (p.top === 'alu') return { ...start, cases: 'C5,0,17\nC5,1,7\nC5,2,60\nC5,3,9' }
  return { ...start, cases: '00,0\n01,0\n55,0\nAA,0\nFF,0' }
}
type Props = {
  p: Project
  trace: Trace
  t: T
  busy: boolean
  patch: (change: Partial<Project>) => void
  replay: (list: Stimulus[], at: number) => void
  revision: string
}
export function Vectors({ p, t, trace, busy, patch, replay, revision }: Props) {
  const suite = p.suite ?? defaults(p, trace)
  const [rows, record] = useState<Snapshot[]>([])
  const [running, start] = useState(false)
  const [error, report] = useState('')
  const [failedOnly, filter] = useState(false)
  const worker = useRef<Worker | null>(null)
  const inputs = JSON.stringify(suite)
  function stop() {
    worker.current?.terminate()
    worker.current = null
    start(false)
  }
  useEffect(() => {
    stop()
    record([])
    report('')
    filter(false)
    return () => worker.current?.terminate()
  }, [inputs, revision])
  function edit(change: Partial<VectorSuite>) {
    patch({ suite: { ...suite, ...change } })
  }
  function run() {
    try {
      parseCases(suite)
      if (suite.sample > trace.end)
        throw Error(t('采样超出了当前仿真时长。', 'The sample is outside the trace.'))
      if (!p.suite) edit({})
      const task = new Matrix()
      worker.current = task
      task.onmessage = ({ data }) => {
        if (task !== worker.current) return
        if (data.row) record((old) => [...old, data.row])
        if (data.error) report(data.error)
        if (data.error || data.done) stop()
      }
      task.onerror = (e) => {
        report(e.message || 'Worker error')
        stop()
      }
      record([])
      report('')
      start(true)
      filter(false)
      task.postMessage({ project: p, suite })
    } catch (e) {
      report((e as Error).message)
      stop()
    }
  }
  const hex = (n: number, width = 1) => n.toString(16).toUpperCase().padStart(width, '0')
  const failed = rows.filter((v) => v.status === 'fail')
  const count = suite.cases.split('\n').filter((line) => line.split('#')[0].trim()).length
  return (
    <section className="panel verify vectors">
      <div className="panel-head">
        <h2>
          <Table2 />
          {t('批量测试', 'Test vectors')}
        </h2>
        <button
          disabled={running}
          onClick={() =>
            edit({ cases: Array.from({ length: 16 }, (_, i) => hex(i, 2) + ',0').join('\n') })
          }
          className="outline"
        >
          <ClipboardList />
          {t('扫描低 4 位', 'Sweep 4 bits')}
        </button>
        <button
          disabled={!rows.length}
          onClick={() =>
            saveFile(
              'vectors.json',
              JSON.stringify({ project: p.name, suite, complete: rows.length === count, rows }, null, 2),
            )
          }
        >
          <Download />
          JSON
        </button>
        {running ? (
          <button onClick={stop} className="outline">
            <Square />
            {t('停止', 'Stop')}
          </button>
        ) : (
          <button data-testid="run-vectors" onClick={run} disabled={busy} className="primary">
            <Play />
            {t('批量运行', 'Run vectors')}
          </button>
        )}
      </div>
      <div className="vectors-body">
        <fieldset disabled={running}>
          <div>
            <label>
              {t('输入 ns', 'Drive ns')}
              <input
                type="number"
                min="0"
                max={trace.end}
                value={suite.at}
                onChange={(e) => edit({ at: +e.target.value })}
              />
            </label>
            <label>
              {t('采样 ns', 'Sample ns')}
              <input
                type="number"
                min={suite.at}
                max={trace.end}
                value={suite.sample}
                onChange={(e) => edit({ sample: +e.target.value })}
              />
            </label>
            <label>
              {t('目标信号', 'Target signal')}
              <select value={suite.signal} onChange={(e) => edit({ signal: e.target.value })}>
                {!trace.signals.some((s) => s.id === suite.signal) && (
                  <option value={suite.signal}>{suite.signal} (?)</option>
                )}
                {trace.signals.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.path}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            SW (HEX), KEY (HEX), {t('期望值（可省略）', 'Expected (optional)')}
            <textarea
              spellCheck={false}
              data-testid="vector-cases"
              maxLength={16384}
              rows={5}
              value={suite.cases}
              onChange={(e) => edit({ cases: e.target.value })}
            />
          </label>
          <small>
            {t(
              '每行单独仿真，只替换输入时刻的两个事件，保留其他激励。最多 64 行。期望值默认十进制，留空只采样。',
              'Each row runs independently. Only the two inputs at the drive time change. Up to 64 rows. Expectations default to decimal. Omit for sampling only.',
            )}
          </small>
        </fieldset>
        <div className="vector-results">
          <div>
            <b>
              {rows.length} / {count}
            </b>
            <span>
              {rows.filter((v) => v.status === 'pass').length} {t('通过', 'passed')}
            </span>
            <button
              className={failed.length ? 'failed' : ''}
              aria-pressed={failedOnly}
              onClick={() => filter(!failedOnly)}
            >
              {failed.length} {t('失败', 'failed')}
            </button>
          </div>
          {error && <pre role="alert">{error}</pre>}
          <div className="table-box">
            <table>
              <thead>
                <tr>
                  {[
                    'SW',
                    'KEY',
                    t('期望', 'Expected'),
                    t('实际', 'Actual'),
                    t('结果', 'Result'),
                    '',
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(failedOnly ? failed : rows).map((v, i) => (
                  <tr key={i}>
                    <td>{hex(v.sw, 2)}</td>
                    <td>{hex(v.key)}</td>
                    <td>{v.expected || '—'}</td>
                    <td>{v.actual}</td>
                    <td className={v.status === 'fail' ? 'failed' : v.status === 'pass' ? 'passed' : ''}>
                      {v.status === 'fail'
                        ? v.reason
                        : v.status === 'pass'
                          ? 'PASS'
                          : t('采样', 'Sample')}
                    </td>
                    <td>
                      <button
                        disabled={busy || running}
                        onClick={() => replay(eventsFor(p, suite, v), suite.sample)}
                        title={t(
                          '应用这组输入并重新仿真，可撤销',
                          'Apply inputs and rerun. Undo available.',
                        )}
                      >
                        {t('复现', 'Replay')}
                        <ArrowUpRight />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && !error && (
            <p>
              {t(
                '运行后可筛选失败项，点击「复现」将输入写入当前时间线并定位到采样时刻。使用「撤销激励」即可恢复。',
                'Filter failures or replay one case at the sample time. Use Undo input to restore the timeline.',
              )}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
