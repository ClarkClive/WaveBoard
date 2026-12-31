import { useEffect, useId, useMemo, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Bug,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleMinus,
  FileCode2,
  Lightbulb,
  Play,
  RotateCcw,
  ScanLine,
  X,
} from 'lucide-react'
import type { T } from '../model.ts'
import type { Project, Sample } from '../studio/project.ts'
import { circuits } from './circuits.ts'
import { type Attempt, grade } from './grade.ts'
import { challengeProgress, challenges, identifyChallenge, saveCompletion } from './index.ts'
import './challenge.css'

type Props = Attempt & {
  p: Project
  t: T
  go: (file: string, line: number) => void
  seek: (time: number) => void
  open: (id: string) => void
  run: () => void
}

export default function Challenge(props: Props) {
  const sample = identifyChallenge(props.p)
  return sample ? <Panel {...props} key={props.p.id + ':' + sample.id} sample={sample} /> : null
}

function Panel({
  sample,
  p,
  t,
  trace,
  busy,
  ok,
  stale,
  go,
  seek,
  open,
  run,
}: Props & { sample: Sample }) {
  const index = challenges.indexOf(sample)
  const circuit = circuits[index]
  const [expanded, expand] = useState(false)
  const [hint, showHint] = useState(0)
  const [saved, report] = useState<boolean>()
  const [done, progress] = useState(challengeProgress)
  const region = useId()
  const result = useMemo(() => grade(p, { trace, busy, ok, stale }), [p, trace, busy, ok, stale])
  const rows = result.status === 'graded' ? result.rows : undefined
  const passed = result.status === 'graded' && result.passed
  const firstFailure = rows?.find((r) => !r.passed)
  const count = rows?.filter((r) => r.passed).length
  const next = [...challenges.slice(index + 1), ...challenges.slice(0, index)].find(
    (c) => !done.includes(c.id),
  )
  useEffect(() => {
    if (!passed) return
    report(saveCompletion(sample.id))
    progress(challengeProgress())
  }, [passed, sample.id])

  const name = sample.design.active
  const rtl = p.files.find((f) => f.name === name)
  const locate = () => {
    if (!rtl) return
    const lines = rtl.text.split('\n')
    const line = lines.findIndex((s) => s.includes(circuit.anchor))
    const fallback = sample.design.files[0].text.split('\n').findIndex((s) => s.includes(circuit.anchor))
    go(name, Math.min(lines.length, (line === -1 ? fallback : line) + 1))
  }
  const again = t('新建原题副本', 'Fresh copy')
  const first = t('首个偏差', 'First mismatch')
  const status =
    result.status === 'fixture'
      ? t('请恢复原测试文件', 'Restore fixture')
      : result.status === 'invalid'
        ? t('波形不完整或输入异常', 'Check trace and inputs')
        : result.status === 'running'
          ? t('运行中', 'Running')
          : result.status === 'waiting'
            ? t('待仿真', 'Run to check')
            : (passed ? t('已修复', 'Fixed') : t('已通过', 'Passed')) +
              ' ' +
              count +
              '/' +
              circuit.scenarios.length
  const message =
    result.status === 'fixture'
      ? t(
          '只修改 ' +
            name +
            '。请保持测试顶层 tb、原始 tb.v 和两个文件的名称与角色不变。可新建原题副本，保留当前改动。',
          'Edit only ' +
            name +
            '. Keep the tb top, original tb.v, file names and roles. Start a fresh copy to keep this attempt.',
        )
      : result.status === 'invalid'
        ? t(
            '请检查时标、时钟、输入与 LED 端口，确保仿真按原题时长结束。',
            'Check the timescale, clock, inputs and LED port. Run the entire fixture.',
          )
        : result.status === 'waiting'
          ? t(
              '请在当前工程运行仿真。外部 VCD 和旧版本波形仅供对照。',
              'Simulate this revision. Imported VCDs and outdated traces are for reference only.',
            )
          : passed
            ? saved === false
              ? t(
                  '全部通过。浏览器未能保存进度，请导出工程。',
                  'All checks passed. Progress could not be saved. Export your project.',
                )
              : !next
                ? t('六道题全部修复，做得好！', 'All six circuits repaired. Nice work!')
                : t('全部通过，已在本机记录。', 'All checks passed. Saved on this device.')
            : t(
                '只需改 RTL。每组显示首次偏差，已通过的组显示起始读数。',
                'Edit the RTL only. Each row shows its first mismatch or its first passing sample.',
              )
  const Icon = passed ? BadgeCheck : Bug
  return (
    <section
      className={'challenge' + (passed ? ' fixed' : '')}
      aria-label={t('电路排错', 'Debug challenge')}
    >
      <div className="ch-head">
        <button
          className="ch-toggler"
          aria-controls={region}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <span className="ch-symbol">
            <Icon />
          </span>
          <span className="ch-index">
            {t('排错', 'DEBUG')} {String(index + 1).padStart(2, '0')}
          </span>
          <strong>{t(...sample.title)}</strong>
          <ChevronDown className="ch-arrow" />
        </button>
        <div className="ch-score" role="status">
          <div className="ch-segments" aria-hidden="true">
            {circuit.scenarios.map((_, i) => (
              <i key={i} className={!rows ? '' : rows[i].passed ? 'good' : 'bad'} />
            ))}
          </div>
          <span>{status}</span>
        </div>
        {firstFailure && (
          <button className="ch-first" onClick={() => seek(firstFailure.time)}>
            <ScanLine />
            <span>{first}</span>
            {firstFailure.time} ns
          </button>
        )}
        <div className="ch-tools">
          {passed && next ? (
            <button className="ch-next" disabled={busy} onClick={() => open(next.id)}>
              {t('下一题', 'Next')} <ArrowRight />
            </button>
          ) : (
            <button
              aria-pressed={!!hint && expanded}
              className="ch-hint"
              onClick={() => {
                expand(true)
                showHint(!expanded ? hint || 1 : hint ? 0 : 1)
              }}
            >
              <Lightbulb />
              {t('提示', 'Hint')}
            </button>
          )}
          {result.status === 'fixture' ? (
            <button className="outline" disabled={busy} onClick={() => open(sample.id)}>
              <RotateCcw />
              {again}
            </button>
          ) : (
            <button className="outline" disabled={busy} onClick={run}>
              <Play />
              {t('运行判题', 'Run checks')}
            </button>
          )}
        </div>
      </div>
      <div id={region} hidden={!expanded} className="ch-details">
        <div className="ch-brief">
          <strong>{t(...sample.description)}</strong>
          <p>{message}</p>
          {hint > 0 && (
            <div className="ch-clue">
              <div>
                <Lightbulb />
                {t('提示', 'Hint')} {hint}/{circuit.hints.length}
                <button
                  disabled={hint === 1}
                  onClick={() => showHint(hint - 1)}
                  aria-label={t('上一条提示', 'Previous hint')}
                >
                  <ChevronLeft />
                </button>
                <button
                  disabled={hint === circuit.hints.length}
                  onClick={() => showHint(hint + 1)}
                  aria-label={t('下一条提示', 'Next hint')}
                >
                  <ChevronRight />
                </button>
                <button aria-label={t('关闭提示', 'Close hint')} onClick={() => showHint(0)}>
                  <X />
                </button>
              </div>
              <span aria-live="polite">{t(...circuit.hints[hint - 1])}</span>
            </div>
          )}
          <div className="ch-links">
            <button disabled={!rtl} onClick={locate}>
              <FileCode2 />
              {t('定位源码', 'Find RTL')}
            </button>
            <button
              disabled={busy}
              onClick={() => open(sample.id)}
              title={t('保留当前工程，另开原始挑战', 'Keep your project and start a new copy')}
            >
              <RotateCcw />
              {again}
            </button>
            <span>
              {t('已修复', 'Solved')} {done.length}/{challenges.length}
            </span>
          </div>
        </div>
        <div className="ch-tests">
          <div className="ch-row">
            <span>{t('检查场景', 'Scenario')}</span>
            <span>{t('期望 LED', 'Expected')}</span>
            <span>{t('实际 LED', 'Actual')}</span>
            <span>{t('跳转波形', 'Waveform')}</span>
          </div>
          {circuit.scenarios.map(([label], i) => {
            const row = rows?.[i]
            const Mark = !row ? CircleMinus : row.passed ? Check : X
            return (
              <button
                key={i}
                className={'ch-row ' + (!row ? '' : row.passed ? 'ch-ok' : 'ch-miss')}
                disabled={!row}
                onClick={() => row && seek(row.time)}
                aria-label={
                  row
                    ? t(...label) +
                      ' · ' +
                      (row.passed ? t('通过', 'Pass') : t('未通过', 'Fail')) +
                      ' · ' +
                      t('期望', 'Expected') +
                      ' ' +
                      row.expected +
                      ' · ' +
                      t('实际', 'Actual') +
                      ' ' +
                      row.actual +
                      ' · ' +
                      row.time +
                      ' ns'
                    : undefined
                }
              >
                <span>
                  <Mark />
                  {t(...label)}
                </span>
                <code>{row?.expected ?? '—'}</code>
                <code>{row?.actual ?? '—'}</code>
                <span>
                  {row ? row.time + ' ns' : '—'}
                  <ScanLine />
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
