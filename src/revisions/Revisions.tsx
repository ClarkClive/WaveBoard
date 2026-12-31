import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  FileCode2,
  GitCompareArrows,
  History,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import type { T } from '../model.ts'
import { saveFile, unpack, type Draft, type Project } from '../studio/project.ts'
import {
  deleteSnapshot,
  listSnapshots,
  maxSnapshots,
  maxSnapshotBytes,
  maxTitle,
  readSnapshot,
  saveSnapshot,
  SnapshotError,
  type Snapshot,
} from './store.ts'
import { changes, contextRows, diffLines, maxVisibleRows, type Change } from './diff.ts'
import './revisions.css'

type Props = { p: Project; t: T; restore: (draft: Draft) => void; close: () => void }
type Loaded = { id: string; bytes: Uint8Array; draft: Draft }
const size = (bytes: number) =>
  bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + ' MiB'
    : bytes >= 1024
      ? (bytes / 1024).toFixed(1) + ' KiB'
      : bytes + ' B'
const time = (s: Snapshot) =>
  new Date(s.saved).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'medium' })

function description(error: unknown, t: T) {
  const problem = error instanceof SnapshotError ? error.problem : 'storage'
  return {
    name: t('请填写快照名称。', 'Enter a snapshot name.'),
    duplicate: t('已有同名快照，请换一个名称。', 'A snapshot already has this name. Choose another.'),
    limit: t(
      '已达到快照上限。请先导出并删除不需要的快照。',
      'Limit reached. Export and delete snapshots you no longer need.',
    ),
    missing: t('快照已被删除，请重新打开版本记录。', 'This snapshot was deleted. Reopen the history.'),
    archive: t(
      '无法打包。请检查工程配置、文件名和大小。',
      'Cannot package this project. Check settings, file names and size.',
    ),
    storage: t(
      '无法访问本地快照，请检查浏览器存储权限和可用空间。',
      'Check storage permission and available space in your browser.',
    ),
  }[problem]
}
function useSnapshot(projectId: string, id: string) {
  const [content, load] = useState<Loaded>()
  const [error, fail] = useState<{ id: string; error: unknown }>()
  useEffect(() => {
    let active = true
    load(undefined)
    fail(undefined)
    if (id)
      void readSnapshot(projectId, id)
        .then((bytes) => {
          if (!active) return
          try {
            load({ id, bytes, draft: unpack(bytes) })
          } catch {
            throw new SnapshotError('archive')
          }
        })
        .catch((error) => {
          if (active) fail({ id, error })
        })
    return () => {
      active = false
    }
  }, [projectId, id])
  return {
    value: content?.id === id ? content : undefined,
    error: error?.id === id ? error.error : undefined,
  }
}

export default function Revisions({ p, t, restore, close }: Props) {
  const [all, setAll] = useState<Snapshot[]>([])
  const [name, rename] = useState('')
  const [selected, select] = useState('')
  const [target, compare] = useState('')
  const [busy, work] = useState(true)
  const [error, report] = useState<unknown>()
  const [confirm, ask] = useState(false)
  const active = all.find((s) => s.id === selected)
  const left = useSnapshot(p.id, selected)
  const right = useSnapshot(p.id, target)
  const actual = target ? right.value?.draft : p
  const problem = error || left.error || right.error
  const used = all.reduce((n, s) => n + s.size, 0)
  useEffect(() => {
    let live = true
    void listSnapshots(p.id)
      .then(
        (list) => {
          if (!live) return
          setAll(list)
          select(list[0]?.id ?? '')
        },
        (e) => {
          if (live) report(e)
        },
      )
      .finally(() => {
        if (live) work(false)
      })
    return () => {
      live = false
    }
  }, [p.id])

  function choose(id: string) {
    select(id)
    if (target === id) compare('')
    report(undefined)
    ask(false)
  }
  async function save() {
    if (busy || !name.trim()) return
    work(true)
    report(undefined)
    try {
      const entry = await saveSnapshot(p, name)
      setAll([entry, ...all])
      choose(entry.id)
      compare('')
      rename('')
    } catch (e) {
      report(e)
    } finally {
      work(false)
    }
  }
  async function remove() {
    if (!active || busy) return
    work(true)
    try {
      await deleteSnapshot(p.id, active.id)
      const rest = all.filter((s) => s.id !== active.id)
      setAll(rest)
      choose(rest[0]?.id ?? '')
    } catch (e) {
      report(e)
    } finally {
      work(false)
    }
  }
  const archive = left.value

  return (
    <div className="revisions">
      <form
        className="rv-save"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label htmlFor="rv-title">
          <Archive />
          {t('保存当前工程', 'Capture project')}
        </label>
        <input
          id="rv-title"
          aria-label={t('快照名称', 'Snapshot name')}
          value={name}
          maxLength={maxTitle}
          placeholder={t('例如，调整分频前', 'e.g. Before changing the divider')}
          onChange={(e) => {
            rename(e.target.value)
            report(undefined)
          }}
        />
        <button className="primary" disabled={busy || !name.trim()}>
          <Plus />
          {t('保存快照', 'Save snapshot')}
        </button>
      </form>
      <div className="rv-usage">
        <span>
          {t('仅存本机 · 每个工程', 'On this device · Per project')} {all.length}/{maxSnapshots} ·{' '}
          {size(used)} / {maxSnapshotBytes / 1048576} MiB
        </span>
        <span>
          {t('64 个文件 · 源码 2 MiB · 单份 ZIP 4 MiB', '64 files · 2 MiB source · 4 MiB per ZIP')}
        </span>
      </div>
      {!!problem && (
        <div role="alert" className="rv-error">
          <AlertTriangle />
          {description(problem, t)}
        </div>
      )}
      {all.length === 0 ? (
        <div className="rv-empty">
          <History />
          <strong>{busy ? t('读取中…', 'Loading…') : t('还没有快照', 'No snapshots yet')}</strong>
          <p>
            {t(
              '保存一份带名称的版本。改完代码后回来，逐行对照或恢复到新工程。',
              'Save a named version, then return after editing to compare lines or restore a new project.',
            )}
          </p>
        </div>
      ) : (
        <div className="rv-grid">
          <div className="rv-side">
            <strong>
              <History />
              {t('选择基准', 'Baseline')}
            </strong>
            <div className="rv-list">
              {all.map((s) => (
                <button
                  key={s.id}
                  aria-pressed={s.id === selected}
                  onClick={() => choose(s.id)}
                  disabled={busy}
                >
                  <b>{s.title}</b>
                  <small>{time(s)}</small>
                  <small>
                    {s.files} {t('个文件', 'files')} · {size(s.size)}
                  </small>
                  {s.id === selected && <ChevronRight />}
                </button>
              ))}
            </div>
          </div>
          <div className="rv-main">
            <div className="rv-target">
              <GitCompareArrows />
              <b title={active?.title}>{active?.title}</b>
              <ArrowRight />
              <select
                value={target}
                aria-label={t('比较目标', 'Compare with')}
                disabled={busy}
                onChange={(e) => {
                  compare(e.target.value)
                  ask(false)
                }}
              >
                <option value="">{t('当前编辑', 'Current edits')}</option>
                {all
                  .filter((s) => s.id !== selected)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
              </select>
            </div>
            {archive && actual ? (
              <Comparison key={selected + target} a={archive.draft} b={actual} t={t} />
            ) : (
              <div className="rv-empty">
                {problem
                  ? t('比较不可用', 'Comparison unavailable')
                  : t('正在读取快照…', 'Loading snapshot…')}
              </div>
            )}
          </div>
        </div>
      )}
      <footer>
        {active &&
          (confirm ? (
            <div
              className="rv-confirm"
              role="group"
              aria-label={t('确认删除快照', 'Confirm snapshot deletion')}
            >
              <strong>
                {t('永久删除快照「', 'Delete snapshot “')}
                {active.title}
                {t('」？', '” permanently?')}
              </strong>
              <button disabled={busy} onClick={() => ask(false)}>
                {t('取消', 'Cancel')}
              </button>
              <button className="danger outline" disabled={busy} onClick={() => void remove()}>
                {t('确认删除', 'Delete permanently')}
              </button>
            </div>
          ) : (
            <>
              <small className="rv-selected" title={active.title}>
                {t('所选基准', 'Selected baseline')} · {active.title}
              </small>
              <button className="rv-delete danger" disabled={busy} onClick={() => ask(true)}>
                <Trash2 />
                {t('删除快照', 'Delete snapshot')}
              </button>
              <button
                className="outline"
                disabled={busy || !archive}
                onClick={() =>
                  archive && saveFile(active.title + '.zip', archive.bytes, 'application/zip')
                }
              >
                <Download />
                {t('下载 ZIP', 'Download ZIP')}
              </button>
              <button
                className="primary"
                disabled={busy || !archive}
                onClick={() => archive && restore(archive.draft)}
              >
                <RotateCcw />
                {t('恢复为新工程', 'Restore as new project')}
              </button>
            </>
          ))}
        {!active && (
          <button className="outline" onClick={close}>
            {t('关闭', 'Close')}
          </button>
        )}
      </footer>
    </div>
  )
}

function Comparison({ a, b, t }: { a: Draft; b: Draft; t: T }) {
  const list = useMemo(() => changes(a, b), [a, b])
  const [index, select] = useState(0)
  const selected = list[index] ?? list[0]
  const names = {
    stimulus: t('激励', 'Inputs'),
    checks: t('断言', 'Checks'),
    suite: t('测试向量', 'Vectors'),
    settings: t('配置', 'Settings'),
  }
  const status = {
    added: t('已新增', 'Added'),
    modified: t('已修改', 'Modified'),
    removed: t('已删除', 'Removed'),
  }
  const changed = list.filter((item) => item.type === 'file')
  return (
    <>
      <div className="rv-overview">
        <span>
          {changed.length} {t('个文件变动', 'changed files')}
        </span>
        {(Object.keys(names) as Array<keyof typeof names>).map((k) => {
          const i = list.findIndex((c) => c.type === k)
          return i === -1 ? (
            <span key={k}>
              <Check />
              {names[k]}
            </span>
          ) : (
            <button key={k} onClick={() => select(i)}>
              {names[k]} {t('有变', 'changed')}
            </button>
          )
        })}
      </div>
      {selected ? (
        <div className="rv-comparison">
          <div className="rv-tabs">
            {list.map((c, i) => (
              <button
                key={i}
                aria-pressed={c === selected}
                title={status[c.status]}
                onClick={() => select(i)}
              >
                {c.type === 'file' ? (
                  <>
                    <FileCode2 />
                    {c.name}
                  </>
                ) : (
                  names[c.type]
                )}
              </button>
            ))}
          </div>
          <Delta key={index} change={selected} t={t} />
        </div>
      ) : (
        <div className="rv-empty">
          <Check />
          <strong>{t('两个版本一致', 'Versions match')}</strong>
          <p>
            {t(
              '源码、文件角色、激励、断言、测试向量与配置均相同。',
              'Files, roles, inputs, checks, vectors and settings are identical.',
            )}
          </p>
        </div>
      )}
    </>
  )
}

function Delta({ change, t }: { change: Change; t: T }) {
  const diff = useMemo(() => diffLines(change.before, change.after), [change])
  const output = useMemo(() => !diff.limited && contextRows(diff.rows), [diff])
  const { oldRole, newRole } = change
  const status = {
    added: t('新增', 'Added'),
    modified: t('变更', 'Changed'),
    removed: t('删除', 'Removed'),
  }
  return (
    <>
      <div className="rv-stats">
        <span>
          {status[change.status]} {oldRole?.toUpperCase()}{' '}
          {oldRole !== newRole && oldRole && newRole ? '→ ' : ''}
          {oldRole !== newRole && newRole?.toUpperCase()}
        </span>
        {!diff.limited && (
          <>
            <code>+{diff.added}</code>
            <code>−{diff.removed}</code>
          </>
        )}
        <small>{t('左栏为基准行号，右栏为目标行号', 'Line numbers · baseline / target')}</small>
      </div>
      {diff.limited ? (
        <p className="rv-note">
          {t(
            '文件过大或变化范围过广。请下载 ZIP 后在本地比较。',
            'This file or edit is too large to preview. Download the ZIPs to compare locally.',
          )}
        </p>
      ) : !diff.added && !diff.removed ? (
        <p className="rv-note">
          {change.status === 'modified'
            ? t('文件内容相同，仅角色改变。', 'Only the file role changed.')
            : t('空文件。', 'Empty file.')}
        </p>
      ) : (
        output && (
          <>
            <div className="rv-diff" tabIndex={0} aria-label={t('逐行差异', 'Line diff')}>
              {output.visible.map((row, i) => {
                if (row.kind === 'gap')
                  return (
                    <div key={i} className="rv-gap">
                      ··· {row.count} {t('行未改动', 'unchanged lines')}
                    </div>
                  )
                const text = row.text.replace(/\r?\n$/, '')
                return (
                  <div key={i} className={'rv-line ' + row.kind}>
                    <small>{row.left}</small>
                    <small>{row.right}</small>
                    <i>{row.kind === 'add' ? '+' : row.kind === 'remove' ? '−' : ' '}</i>
                    <code>
                      {text}
                      {row.text.endsWith('\r\n') ? (
                        <em>CRLF</em>
                      ) : !row.text.endsWith('\n') ? (
                        <em>{t('无换行', 'No newline')}</em>
                      ) : null}
                    </code>
                  </div>
                )
              })}
            </div>
            {output.truncated && (
              <p className="rv-note">
                {t('预览仅显示前 ', 'Preview limited to ')}
                {maxVisibleRows}
                {t(' 行，统计包含全部改动。', ' rows. Counts include all changes.')}
              </p>
            )}
          </>
        )
      )}
    </>
  )
}
