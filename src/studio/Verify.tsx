import { useMemo, useState } from 'react'
import {
  CircleCheck,
  CircleX,
  Download,
  Pin,
  PinOff,
  Plus,
  ArrowUpRight,
  Trash2,
  Diff,
  ListChecks,
  RotateCw,
  Pencil,
} from 'lucide-react'
import { checkTrace, differences, newCheck, checkValue, type Check } from './verification.ts'
import type { Project } from './project.ts'
import { saveFile } from './project.ts'
import { scaleInfo, type T } from '../model.ts'
import { valueAt, type Trace } from '../vcd.ts'
import { Dialog } from '../Dialogs.tsx'

type Props = {
  source: { name: string; external: boolean }
  p: Project
  trace: Trace
  time: number
  t: T
  onSeek: (n: number) => void
  patch: (data: Partial<Project>) => void
  stale: boolean
  rerun: () => void
  busy: boolean
}
export function Verify({ source, p, t, time, trace, onSeek, patch, stale, rerun, busy }: Props) {
  const [baseline, fix] = useState<Trace>()
  const [edit, setEdit] = useState<{ idx: number; c: Check }>()
  const checked = useMemo(() => p.checks.map((c) => checkTrace(trace, c)), [p.checks, trace])
  const { format } = scaleInfo(trace.timescale)
  const count = checked.filter((v) => v.passed).length
  const diff = useMemo(() => {
    if (!baseline) return
    try {
      return differences(baseline, trace)
    } catch (e) {
      return (e as Error).message
    }
  }, [trace, baseline])
  const kinds = {
    value: t('定点值', 'Value'),
    stable: t('保持稳定', 'Stable'),
    count: t('变化次数', 'Transitions'),
    known: t('无 X / Z', 'No X / Z'),
  }
  const reason = {
    pass: t('通过', 'Pass'),
    missing: t('缺少信号', 'Missing'),
    range: t('超出区间', 'Range'),
    mismatch: t('不匹配', 'Mismatch'),
    format: t('格式错误', 'Bad format'),
    unknown: t('存在 X/Z', 'Unknown'),
  }
  function add() {
    const s = trace.signals.find((s) => s.name === 'led') ?? trace.signals[0]
    setEdit({ idx: -1, c: newCheck(s.id, time, checkValue(valueAt(s, time))) })
  }
  const c = edit?.c
  function update(v: Partial<Check>) {
    if (edit) setEdit({ ...edit, c: { ...edit.c, ...v } })
  }
  return (
    <div className="verify-grid">
      <section className="panel verify">
        <div className="panel-head">
          <h2>
            <ListChecks />
            {t('波形断言', 'Trace checks')}
          </h2>
          <button className="outline" onClick={rerun} disabled={busy}>
            <RotateCw />
            {t('重新仿真', 'Run again')}
          </button>
          <button className="primary" onClick={add} disabled={p.checks.length >= 256}>
            <Plus />
            {t('添加检查', 'Add check')}
          </button>
        </div>
        <div className="verify-summary">
          <strong>
            {count}
            <small> / {checked.length}</small>
          </strong>
          <span>
            {t('已通过', 'passed')} · {trace.timescale} / {format(trace.end)}
          </span>
          <button
            onClick={() =>
              saveFile(
                'report.json',
                JSON.stringify(
                  {
                    project: p.name,
                    source,
                    timescale: trace.timescale,
                    stale,
                    results: p.checks.map((check, i) => ({ check, ...checked[i] })),
                  },
                  null,
                  2,
                ),
              )
            }
          >
            <Download />
            JSON
          </button>
        </div>
        <div className="verify-meter">
          {checked.map((v, i) => (
            <button
              key={i}
              onClick={() => onSeek(v.time)}
              style={{ background: v.passed ? 'var(--green)' : '#ff8888' }}
              aria-label={'#' + (i + 1)}
            />
          ))}
        </div>
        <div className="table-box">
          <table>
            <thead>
              <tr>
                {[
                  t('结果', 'Status'),
                  t('信号', 'Signal'),
                  t('时间', 'Time'),
                  t('检查', 'Check'),
                  t('期望', 'Expected'),
                  t('实际', 'Actual'),
                  '',
                ].map((s) => (
                  <th key={s}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.checks.map((check, i) => {
                const v = checked[i]
                return (
                  <tr key={i}>
                    <td>
                      <span className={v.passed ? 'passed' : 'failed'}>
                        {v.passed ? <CircleCheck /> : <CircleX />}
                        {reason[v.reason]}
                      </span>
                    </td>
                    <td>
                      <code title={check.signal}>{check.signal}</code>
                    </td>
                    <td>
                      <button
                        onClick={() => onSeek(v.time)}
                        title={t('定位到波形', 'Inspect in waveform')}
                      >
                        {format(check.at)}
                        {check.kind !== 'value' ? ' – ' + format(check.until) : ''}
                        <ArrowUpRight />
                      </button>
                    </td>
                    <td>{kinds[check.kind]}</td>
                    <td>
                      <code>{['count', 'value'].includes(check.kind) ? check.expected : '—'}</code>
                    </td>
                    <td>
                      <code>{v.actual}</code>
                    </td>
                    <td>
                      <button title={t('编辑', 'Edit')} onClick={() => setEdit({ idx: i, c: check })}>
                        <Pencil />
                      </button>
                      <button
                        title={t('移除', 'Remove')}
                        onClick={() => patch({ checks: p.checks.filter((_, k) => k !== i) })}
                      >
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!checked.length && (
          <p>
            {t(
              '在时间轴上定位，添加需要反复核对的信号值或区间条件。',
              'Choose a time and add expected signal values or interval checks.',
            )}
          </p>
        )}
      </section>
      <section className="panel verify comparison">
        <div className="panel-head">
          <h2>
            <Diff />
            {t('差异定位', 'Trace diff')}
          </h2>
          <button className="outline" onClick={() => fix(baseline ? undefined : trace)}>
            {baseline ? <PinOff /> : <Pin />}
            {baseline ? t('清除基准', 'Clear baseline') : t('固定当前波形', 'Pin baseline')}
          </button>
        </div>
        {typeof diff === 'string' ? (
          <p>{diff}</p>
        ) : diff ? (
          <div>
            <p>
              {t('对比至', 'Compared to')} {format(diff.end)} · {t('新增', 'Added')} {diff.added.length}{' '}
              · {t('移除', 'Removed')} {diff.removed.length}
            </p>
            {baseline?.end !== trace.end && (
              <p>
                {t(
                  '两次记录时长不同，仅比较共同时间内的变化。',
                  'Only the shared time range is compared.',
                )}
              </p>
            )}
            {!diff.diff.length ? (
              <p>
                {t(
                  '共同信号在对比区间内没有差异。',
                  'No differences in shared signals over this interval.',
                )}
              </p>
            ) : (
              <div className="diff-list">
                {diff.diff.slice(0, 256).map((d) => (
                  <button key={d.id} onClick={() => onSeek(d.time)}>
                    <code>{d.id}</code>
                    <span>{format(d.time)}</span>
                    <code>
                      {d.before} → {d.after}
                    </code>
                  </button>
                ))}
              </div>
            )}
            {[...diff.added.map((s) => '+ ' + s), ...diff.removed.map((s) => '− ' + s)]
              .slice(0, 128)
              .map((s) => (
                <code className="delta" key={s}>
                  {s}
                </code>
              ))}
          </div>
        ) : (
          <p>
            {t(
              '固定一份基准，再修改输入或代码并重新仿真。这里会列出每个信号首次不同的时刻。基准在当前工程会话中保留。',
              'Pin a trace and rerun after editing inputs or code. Jump to the first change in each signal. The baseline is kept for this project session.',
            )}
          </p>
        )}
      </section>
      {edit && c && (
        <Dialog title={t('波形检查', 'Trace check')} close={() => setEdit(undefined)}>
          <form
            className="settings"
            onSubmit={(e) => {
              e.preventDefault()
              patch({
                checks:
                  edit.idx < 0 ? [...p.checks, c] : p.checks.map((x, i) => (i === edit.idx ? c : x)),
              })
              setEdit(undefined)
            }}
          >
            <label>
              {t('信号', 'Signal')}
              <select value={c.signal} required onChange={(e) => update({ signal: e.target.value })}>
                {trace.signals.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.path}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('条件', 'Condition')}
              <select value={c.kind} onChange={(e) => update({ kind: e.target.value as Check['kind'] })}>
                {Object.entries(kinds).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('起点', 'Start')} (× {trace.timescale})
              <input
                type="number"
                required
                min={0}
                max={trace.end}
                value={c.at}
                onChange={(e) =>
                  update({ at: +e.target.value, until: Math.max(c.until, +e.target.value) })
                }
              />
            </label>
            {c.kind !== 'value' && (
              <label>
                {t('终点', 'End')} (× {trace.timescale})
                <input
                  type="number"
                  required
                  min={c.at}
                  max={trace.end}
                  value={c.until}
                  onChange={(e) => update({ until: +e.target.value })}
                />
              </label>
            )}
            {['value', 'count'].includes(c.kind) && (
              <label>
                {t('期望', 'Expected')}
                <input
                  required
                  maxLength={4098}
                  value={c.expected}
                  onChange={(e) => update({ expected: e.target.value })}
                />
              </label>
            )}
            <p>
              {t(
                '数值支持十进制、0x 十六进制、0b 二进制。? 匹配任意位。变化次数按 (起点, 终点] 统计。',
                'Use decimal, 0x hex, 0b binary or ? as a wildcard. Count changes in (start, end].',
              )}
            </p>
            <p>
              {reason[checkTrace(trace, c).reason]} · {checkTrace(trace, c).actual}
            </p>
            <footer>
              <button type="button" onClick={() => setEdit(undefined)}>
                {t('取消', 'Cancel')}
              </button>
              <button className="primary">{t('保存检查', 'Save check')}</button>
            </footer>
          </form>
        </Dialog>
      )}
    </div>
  )
}
