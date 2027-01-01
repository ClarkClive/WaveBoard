import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Download,
  FileCode2,
  FileUp,
  GitBranch,
  LoaderCircle,
  PanelTop,
  RefreshCcw,
  ShieldCheck,
  Waves,
} from 'lucide-react'
import type { T } from '../model.ts'
import { saveFile, type Project, type Draft } from '../studio/project.ts'
import { catalog, copyName, restoreCopy, type Catalog } from './catalog.ts'
import { backupLimit, BackupError, type Issue, type Verified } from './format.ts'
import BackupWorker from './backup.worker.ts?worker'
import type { Task } from './backup.worker.ts'
import './backup.css'

type Props = { p: Project; t: T; projects: Project[]; open: (copy: Project) => void }
type Phase = Task['kind'] | 'restore'
type Result = { issue?: Issue; archive?: Uint8Array; verified?: Verified }
function explain(issue: Issue, t: T) {
  const labels: Record<Issue, string> = {
    size: t('文件为空或超出备份容量限制。', 'The file is empty or exceeds backup size limits.'),
    version: t(
      '备份或工程版本不受支持。请使用生成此文件的版本。',
      'Unsupported project or backup version. Use the version that created it.',
    ),
    format: t(
      '文件格式不符或内容不完整。普通工程 ZIP 请从工程菜单导入。',
      'Invalid or incomplete backup. Import ordinary project ZIPs from Projects.',
    ),
    digest: t(
      '完整性检查失败。请重新传输备份文件。',
      'Integrity check failed. Transfer the original file again.',
    ),
    wave: t(
      '基准波形解析失败。请检查保存的 VCD。',
      'Could not read a baseline. Check the saved VCD files.',
    ),
    draft: t(
      '源码、配置或快照无法完整还原。请检查工程文件和设置。',
      'A source file, setting or snapshot cannot be preserved. Check the project.',
    ),
    conflict: t(
      '另一窗口修改过当前工程。请先解决保存冲突。',
      'Changes in another tab conflict with this project. Resolve them first.',
    ),
    storage: t(
      '本地读写失败，请检查浏览器可用空间和存储权限。',
      'Storage failed. Check available space and site permissions.',
    ),
    timeout: t('处理超时，已停止。请缩小波形后重试。', 'Processing timed out. Try a smaller trace.'),
    changed: t(
      '本机记录有变动或无法读取。请刷新清单后再导出。',
      'Local records changed or could not be read. Refresh the list and try again.',
    ),
    cleanup: t(
      '恢复失败。未发布新工程，部分临时数据可能仍占用浏览器空间。',
      'Restore failed. No project was published, but temporary data may remain in storage.',
    ),
  }
  return labels[issue] ?? labels.format
}
const size = (n: number) =>
  n < 1024
    ? n + ' B'
    : n < 1024 * 1024
      ? (n / 1024).toFixed(1) + ' KiB'
      : (n / (1024 * 1024)).toFixed(2) + ' MiB'
function Contents({
  t,
  current,
  snapshots,
  baselines,
}: {
  t: T
  current: Draft
  snapshots: { title: string; saved: number; size: number }[]
  baselines: {
    name: string
    note: string
    size: number
    end: number
    timescale: string
    signals: number
    saved: number
  }[]
}) {
  const when = (n: number) =>
    new Date(n).toLocaleString(t('zh-CN', 'en-GB'), { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div className="bk-contents">
      <div className="bk-project">
        <PanelTop />
        <div>
          <b>{current.name}</b>
          <code>
            {current.top} · {current.bench}
          </code>
        </div>
      </div>
      <details>
        <summary>
          <FileCode2 />
          {t('工程文件', 'Project files')}
          <b>{current.files.length}</b>
          <ChevronDown />
        </summary>
        <ul>
          {current.files.map((f) => (
            <li key={f.name}>
              <code>{f.name}</code>
              <small>{f.role.toUpperCase()}</small>
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>
          <GitBranch />
          {t('版本快照', 'Snapshots')}
          <b>{snapshots.length}</b>
          <ChevronDown />
        </summary>
        <ul>
          {snapshots.map((s) => (
            <li key={s.title}>
              <div>
                {s.title}
                <small>{when(s.saved)}</small>
              </div>
              <small>{size(s.size)}</small>
            </li>
          ))}
          {!snapshots.length && (
            <li>{t('可在「… → 版本快照」中保存。', 'Save from More actions → Snapshots.')}</li>
          )}
        </ul>
      </details>
      <details>
        <summary>
          <Waves />
          {t('基准波形', 'Waveform baselines')}
          <b>{baselines.length}</b>
          <ChevronDown />
        </summary>
        <ul>
          {baselines.map((b) => (
            <li key={b.name}>
              <div>
                {b.name}
                <small>
                  {when(b.saved)} · {b.signals} {t('信号', 'signals')} · {b.end} × {b.timescale}
                </small>
                {b.note && <small>{b.note}</small>}
              </div>
              <small>{size(b.size)}</small>
            </li>
          ))}
          {!baselines.length && (
            <li>{t('可在设计页「历史与基准」中保存。', 'Save from Traces in Design.')}</li>
          )}
        </ul>
      </details>
    </div>
  )
}

function run(task: Task, signal: AbortSignal): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new BackupWorker()
    const cancel = () => finish({ issue: 'timeout' })
    const timer = setTimeout(cancel, 60000)
    function finish(result: Result) {
      signal.removeEventListener('abort', cancel)
      clearTimeout(timer)
      worker.terminate()
      if (result.issue) reject(new BackupError(result.issue))
      else resolve(result)
    }
    worker.onmessage = ({ data }) => finish(data)
    worker.onerror = worker.onmessageerror = () => finish({ issue: 'format' })
    signal.addEventListener('abort', cancel, { once: true })
    try {
      worker.postMessage(task)
    } catch {
      finish({ issue: 'format' })
    }
  })
}
export function Backup({ p, projects, t, open }: Props) {
  const [restore, mode] = useState(false)
  const [issue, fail] = useState<Issue>()
  const [selected, show] = useState<Catalog>()
  const [verified, inspect] = useState<Verified>()
  const [phase, start] = useState<Phase>()
  const [refresh, reload] = useState(0)
  const [download, done] = useState('')
  const job = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [drag, highlight] = useState(false)
  const name = verified ? copyName(verified.current.name, t('恢复', 'Restored'), projects) : ''
  useEffect(() => {
    if (restore) return
    let live = true
    show(undefined)
    catalog(p.id).then(
      (entries) => {
        if (live) show(entries)
      },
      () => {
        if (live) fail('storage')
      },
    )
    return () => {
      live = false
    }
  }, [p.id, refresh, restore])
  useEffect(() => () => job.current?.abort(), [])
  function stop() {
    job.current?.abort()
    job.current = null
    start(undefined)
  }
  function reset() {
    fail(undefined)
    inspect(undefined)
    done('')
  }
  async function process(task: Task | { kind: 'restore'; data: Verified }) {
    if (job.current) return
    const controller = new AbortController()
    const { signal } = controller
    job.current = controller
    fail(undefined)
    done('')
    if (task.kind !== 'restore') inspect(undefined)
    start(task.kind)
    try {
      if (task.kind === 'restore') {
        const copy = await restoreCopy(p, task.data, name, signal)
        if (!signal.aborted) open(copy)
      } else {
        const result = await run(task, signal)
        if (signal.aborted) return
        if (result.archive) {
          saveFile(p.name + '.wbbackup', result.archive, 'application/octet-stream')
          done(size(result.archive.length))
        } else if (result.verified) inspect(result.verified)
      }
    } catch (e) {
      if (!signal.aborted) fail(e instanceof BackupError ? (e.message as Issue) : 'storage')
    } finally {
      if (job.current === controller) stop()
    }
  }
  function choose(file: File) {
    if (phase) return
    reset()
    if (!file.size || file.size > backupLimit) return fail('size')
    void process({ kind: 'verify', file })
  }
  const waiting =
    phase === 'pack'
      ? t('核对本机记录并打包…', 'Checking and packing local records…')
      : phase === 'verify'
        ? t('正在核对文件与基准波形…', 'Checking files and waveforms…')
        : t('正在保存独立副本…', 'Saving a separate copy…')
  return (
    <div className="wb-backup" data-testid="backup-panel">
      <div className="bk-switch">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            disabled={!!phase}
            aria-pressed={value === restore}
            data-testid={value ? 'backup-import' : 'backup-export'}
            onClick={() => {
              if (value !== restore) {
                reset()
                mode(value)
              }
            }}
          >
            {value ? <FileUp /> : <Archive />}
            {value ? t('恢复备份', 'Restore backup') : t('备份当前工程', 'Back up project')}
          </button>
        ))}
      </div>
      {restore ? (
        <section>
          <input
            ref={input}
            type="file"
            accept=".wbbackup,.zip"
            hidden
            data-testid="backup-file"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) choose(file)
            }}
          />
          {verified ? (
            <div data-testid="backup-preview">
              <div className="bk-ready">
                <ShieldCheck />
                {t('完整性检查通过', 'Integrity verified')}{' '}
                <button disabled={!!phase} onClick={() => input.current?.click()}>
                  {t('重新选择', 'Choose another')}
                </button>
              </div>
              <Contents
                t={t}
                current={verified.current}
                snapshots={verified.snapshots.map((s) => ({ ...s, size: s.bytes.length }))}
                baselines={verified.baselines.map((b) => b.metadata)}
              />
              <details className="bk-hash">
                <summary>
                  SHA-256 · {new Date(verified.created).toLocaleString(t('zh-CN', 'en-GB'))}
                  <ChevronDown />
                </summary>
                <code>{verified.hash}</code>
              </details>
              <p>
                {t(
                  '校验仅检查文件一致性，无法确认作者身份。打开后请先审阅代码。',
                  'Checksums verify integrity only. Review the sources before running them.',
                )}
              </p>
              <div className="bk-name">
                <ArrowRight />
                {name}
              </div>
              <button
                className="primary"
                data-testid="backup-restore"
                disabled={!!phase}
                onClick={() => void process({ kind: 'restore', data: verified })}
              >
                {t('恢复并打开副本', 'Restore and open copy')}
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className={'bk-picker' + (drag ? ' over' : '')}
                onClick={() => input.current?.click()}
                disabled={!!phase}
                onDragOver={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  highlight(true)
                }}
                onDragLeave={() => highlight(false)}
                onDrop={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  highlight(false)
                  if (e.dataTransfer.files.length === 1) choose(e.dataTransfer.files[0])
                  else fail('format')
                }}
              >
                <FileUp />
                <b>{t('选择备份文件', 'Choose backup file')}</b>
                <small>{t('也可以将 .wbbackup 拖到这里', 'Or drop a .wbbackup file here')}</small>
              </button>
              <p>
                {t(
                  '先检查清单和文件内容。确认后新建独立工程，原工程会保留，恢复时不运行代码。',
                  'Preview and verify the contents first. Confirmation creates a separate project and preserves the original. No code runs during restore.',
                )}
              </p>
            </>
          )}
        </section>
      ) : (
        <section>
          {selected ? (
            <Contents current={p} t={t} {...selected} />
          ) : (
            !issue && <div role="status">{t('正在读取本机记录…', 'Loading local records…')}</div>
          )}
          <p>
            {t(
              '备份包含当前编辑内容和以上记录。临时波形、回归历史和个人偏好不会迁移。',
              'The backup includes current edits and the records above. Session traces, regression history and personal settings stay here.',
            )}
          </p>
          <div className="bk-action">
            <button
              data-testid="backup-download"
              className="primary"
              disabled={!!phase || !selected}
              onClick={() => selected && void process({ kind: 'pack', current: p, selected })}
            >
              <Download />
              {t('下载备份', 'Download backup')}
            </button>
            <button
              disabled={!!phase}
              onClick={() => {
                reset()
                reload(refresh + 1)
              }}
            >
              <RefreshCcw />
              {t('刷新清单', 'Refresh list')}
            </button>
          </div>
          {download && (
            <div className="bk-ready" role="status">
              <CheckCircle2 />
              {t('已生成备份', 'Backup created')} · {download}
            </div>
          )}
        </section>
      )}
      {phase && (
        <div role="status" className="bk-progress">
          <LoaderCircle className="spin" />
          {waiting}
          {phase !== 'restore' && <button onClick={stop}>{t('取消', 'Cancel')}</button>}
        </div>
      )}
      {issue && (
        <div role="alert">
          <AlertCircle />
          {explain(issue, t)}
        </div>
      )}
      <div className="bk-foot">
        {t(
          '仅在本机处理。备份未加密，请妥善保管。',
          'Processed locally. Store this unencrypted backup privately.',
        )}
      </div>
    </div>
  )
}
