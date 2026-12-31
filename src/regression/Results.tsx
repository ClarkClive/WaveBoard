import {
  Check,
  CircleHelp,
  Clock3,
  Download,
  FileArchive,
  FolderOpen,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { T } from '../model.ts'
import { archive, saveFile, type Draft } from '../studio/project.ts'
import { compare, summary, type Campaign, type SeedResult } from './engine.ts'
import { replay, type Saved } from './history.ts'

export function labels(t: T) {
  return {
    mode: {
      original: t('PCM 示例 · 原版', 'PCM demo · original'),
      fixed: t('PCM 示例 · 修正版', 'PCM demo · fixed'),
      project: t('当前工程', 'Current project'),
    },
    status: {
      complete: t('已完成', 'Complete'),
      error: t('异常停止', 'Stopped on error'),
      deadline: t('达到总时限', 'Deadline reached'),
      cancelled: t('已取消', 'Cancelled'),
      running: t('运行中', 'Running'),
    },
    verdict: {
      pass: t('通过', 'Pass'),
      fail: t('失败', 'Fail'),
      inconclusive: t('无法判定', 'Inconclusive'),
      timeout: t('超时', 'Timeout'),
      error: t('错误', 'Error'),
    },
  }
}
const icons = { pass: Check, fail: X, inconclusive: CircleHelp, timeout: Clock3, error: TriangleAlert }
const stamp = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })

function HistoryItem({
  item,
  t,
  select,
  active,
}: {
  item: Saved
  t: T
  select: () => void
  active: boolean
}) {
  const { report: r } = item
  const { pass, fail, other } = summary(r)
  const words = labels(t)
  const label = r.status === 'complete' ? words.mode[r.mode] : words.status[r.status]
  return (
    <button
      type="button"
      className="rg-history-item"
      aria-pressed={active}
      onClick={select}
      title={r.name + ' · ' + stamp(r.startedAt)}
    >
      <span>
        <b>{label}</b>
        <code>
          {pass}/{r.config.count}
        </code>
      </span>
      <span className="rg-meter" aria-hidden="true">
        {[pass, fail, other].map((n, i) => (
          <i key={i} style={{ width: (100 * n) / r.config.count + '%' }} />
        ))}
      </span>
      <span>
        <time>{stamp(r.startedAt)}</time>
        <span>
          {r.config.cycles} {t('拍', 'cycles')}
        </span>
      </span>
    </button>
  )
}

export function History({
  items,
  t,
  id,
  select,
  disabled,
}: {
  items: Saved[]
  t: T
  id?: string
  select: (item: Saved) => void
  disabled: boolean
}) {
  return (
    <section className="rg-history" data-testid="regression-history">
      <div className="rg-line">
        <h3>{t('历史记录', 'History')}</h3>
        <span>{items.length} / 12</span>
      </div>
      {items.length > 0 ? (
        <fieldset disabled={disabled}>
          {items.map((item) => (
            <HistoryItem
              key={item.report.id}
              item={item}
              t={t}
              active={item.report.id === id}
              select={() => select(item)}
            />
          ))}
        </fieldset>
      ) : (
        <p>
          {t(
            '运行后，在这里查看每批测试的通过率。记录和源码快照保存在当前浏览器。',
            'Compare pass rates after a run. History and source snapshots stay in this browser.',
          )}
        </p>
      )}
    </section>
  )
}

type Props = {
  t: T
  item: Saved
  previous?: Campaign
  stale: boolean
  busy: boolean
  open: (draft: Draft) => void
  reuse?: () => void
}

function inputs(row: SeedResult) {
  return Array.from(row.detail.matchAll(/\b(sample|expected|actual|accepted|corners)=([^\s]+)/g))
}
export function Results({ t, item, previous, stale, busy, open, reuse }: Props) {
  const { report: r } = item
  const { first, pass, fail, other, pending } = summary(r)
  const [pick, setPick] = useState<number>()
  const [error, setError] = useState('')
  const delta = previous && compare(r, previous)
  const current =
    r.rows.find((row) => row.seed === pick) ??
    first ??
    r.rows.find((row) => row.status !== 'pass') ??
    r.rows.find((row) => row.seed === delta?.fixed[0]) ??
    r.rows[0]
  const words = labels(t)
  const running = r.status === 'running'
  const config = r.config
  const baseline = delta && previous?.rows.find((row) => row.seed === current?.seed)
  const disallow = busy || running
  const Legend = {
    sample: t('输入', 'Input'),
    expected: t('期望', 'Expected'),
    actual: t('实测', 'Actual'),
    accepted: t('采样', 'Accepted'),
    corners: t('饱和次数', 'Clips'),
  }
  function copy(seed: number, zip = false) {
    try {
      const draft = replay(item, seed)
      if (zip) saveFile(draft.name + '.zip', archive(draft), 'application/zip')
      else open(draft)
    } catch (e) {
      setError(String(e))
    }
  }
  return (
    <section className="rg-results" data-testid="regression-results">
      <div className="rg-result-head">
        <div className="rg-line">
          <h3>{r.mode === 'project' ? r.name : words.mode[r.mode]}</h3>
          <span className={'rg-state ' + r.status} data-testid="regression-status" role="status">
            {words.status[r.status]} · {r.rows.length}/{config.count}
          </span>
          {!running && (
            <button
              type="button"
              className="rg-link"
              onClick={() =>
                saveFile(
                  'regression-' + r.startedAt + '.json',
                  JSON.stringify(r, null, 2),
                  'application/json',
                )
              }
            >
              <Download /> JSON
            </button>
          )}
        </div>
        <p>
          Seed {config.first}–{config.first + config.count - 1} · {config.cycles} {t('拍', 'cycles')} ·{' '}
          {config.timeoutMs} ms / {t('例', 'seed')} · {stamp(r.startedAt)} ·{' '}
          {(r.elapsedMs / 1000).toFixed(2)} s
        </p>
        {stale && (
          <div className="rg-line rg-alert">
            {t(
              '当前源码或参数已改变。下方为运行时快照。',
              'Source or settings changed. Results use the saved snapshot.',
            )}
            {reuse && (
              <button className="rg-link" disabled={disallow} onClick={reuse}>
                {t('沿用此批参数', 'Reuse settings')}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="rg-breakdown">
        <strong>
          {Math.round((10000 * pass) / config.count) / 100}
          <small>%</small>
        </strong>
        <div>
          <span>{t('通过率 · 按计划总数', 'Pass rate · all planned seeds')}</span>
          <div className="rg-line">
            <b className="rg-pass">
              {pass} {words.verdict.pass}
            </b>
            <b className="rg-fail">
              {fail} {words.verdict.fail}
            </b>
            {!!other && (
              <b className="rg-other">
                {other} {t('未决或异常', 'Unresolved')}
              </b>
            )}
            {!!pending && (
              <span>
                {pending} {t('未完成', 'Unfinished')}
              </span>
            )}
          </div>
        </div>
        {first && (
          <button
            disabled={disallow}
            className="rg-replay"
            data-testid="regression-replay"
            type="button"
            onClick={() => copy(first.seed)}
          >
            <FolderOpen />
            {t('复现首个失败', 'Replay first failure')} · {first.seed}
          </button>
        )}
      </div>
      {delta && previous && (
        <div className="rg-delta" data-testid="regression-delta">
          {t('对比', 'vs.')} {stamp(previous.startedAt)}
          <b className="rg-pass">
            {t('转通过', 'Now passing')} {delta.fixed.length}
          </b>
          <b className="rg-fail">
            {t('新失败', 'New failures')} {delta.regressed.length}
          </b>
          {!!delta.unknown.length && (
            <span>
              {t('不可比', 'Unresolved')} {delta.unknown.length}
            </span>
          )}
        </div>
      )}
      {r.reason && current?.detail !== r.reason && (
        <div className="rg-alert" role="alert">
          {r.reason}
        </div>
      )}
      <div
        className={'rg-seeds' + (config.first + config.count <= 1000 ? ' rg-compact' : '')}
        role="group"
        aria-label={t('逐种子结果', 'Seed verdicts')}
      >
        {Array.from({ length: config.count }, (_, i) => {
          const row = r.rows[i]
          const seed = config.first + i
          if (!row)
            return (
              <button key={seed} type="button" disabled>
                {' '}
                {seed}
              </button>
            )
          const Icon = icons[row.status]
          return (
            <button
              type="button"
              key={seed}
              data-testid={'regression-row-' + seed}
              aria-pressed={current?.seed === seed}
              className={'rg-cell ' + row.status}
              title={row.detail}
              aria-label={'Seed ' + seed + ' · ' + words.verdict[row.status]}
              onClick={() => setPick(seed)}
            >
              <Icon />
              {seed}
            </button>
          )
        })}
      </div>
      {current && (
        <div className="rg-detail" data-testid="regression-detail">
          <div className="rg-line">
            <strong>Seed {current.seed}</strong>
            <b
              className={
                'rg-' +
                (current.status === 'fail' || current.status === 'pass' ? current.status : 'other')
              }
            >
              {words.verdict[current.status]}
            </b>
            {current.cycle !== undefined && (
              <span>
                {t('周期', 'Cycle')} {current.cycle}
              </span>
            )}
            {current.tick !== undefined && (
              <span>
                {current.tick} {r.mode === 'project' ? 'ticks' : 'ns'}
              </span>
            )}
            <span>{current.durationMs} ms</span>
          </div>
          {baseline && (
            <div className="rg-line">
              <span>
                {t('上一次', 'Previous')} · {words.verdict[baseline.status]}
                {baseline.cycle !== undefined && ' · ' + t('周期 ', 'Cycle ') + baseline.cycle}
                {baseline.status !== current.status && (
                  <>
                    {' '}
                    · <code>{baseline.detail}</code>
                  </>
                )}
              </span>
            </div>
          )}
          <div className="rg-line">
            {inputs(current).map((match, i) => (
              <span key={i}>
                {Legend[match[1] as keyof typeof Legend]} <code>{match[2]}</code>
              </span>
            ))}
          </div>
          <pre>{current.detail}</pre>
          <div className="rg-line">
            <button type="button" disabled={disallow} onClick={() => copy(current.seed)}>
              <FolderOpen />
              {t('打开工程副本', 'Open a copy')}
            </button>
            <button
              type="button"
              disabled={running}
              data-testid="regression-zip"
              onClick={() => copy(current.seed, true)}
            >
              <FileArchive />
              {t('工程 ZIP', 'Project ZIP')}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="rg-alert" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
