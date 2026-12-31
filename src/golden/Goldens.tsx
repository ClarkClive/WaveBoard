import { useEffect, useRef, useState } from 'react'
import { Bookmark, GitCompareArrows, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import Reader from '../reader.worker.ts?worker&inline'
import { scaleInfo, type T } from '../model.ts'
import type { Project } from '../studio/project.ts'
import type { Trace } from '../vcd.ts'
import {
  GoldenError,
  listGoldens,
  loadGolden,
  maxBytes,
  maxGoldens,
  mismatch,
  nameLimit,
  noteLimit,
  removeGolden,
  saveGolden,
  usedBytes,
  type GoldenCapture,
  type Current,
  type Golden,
} from './store.ts'
import './golden.css'

export type { GoldenCapture } from './store.ts'
type Props = {
  p: Project
  t: T
  current?: Current
  selectedId?: string
  compare: (capture: GoldenCapture | undefined) => void
}
function describe(err: unknown, t: T) {
  const reason = err instanceof GoldenError ? err.problem : 'storage'
  return {
    title: t('请输入 1–48 个字符的名称。', 'Enter a name of 1–48 characters.'),
    note: t('备注最多 160 个字符。', 'Notes can contain up to 160 characters.'),
    duplicate: t('此名称已被使用，请换一个名称。', 'A baseline already has this name.'),
    limit: t('已达到容量上限，请先删除一份基准。', 'Storage limit reached. Remove a baseline first.'),
    missing: t('基准已删除，请重新打开历史窗口。', 'This baseline was removed. Reopen history.'),
    timeout: t('读取超时，请重试。', 'Reading timed out. Try again.'),
    read: t('无法解析基准波形。', 'Could not read the saved trace.'),
    storage: t('本地存储不可用或剩余空间不足。', 'Local storage is unavailable or full.'),
  }[reason]
}
function size(bytes: number) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return bytes + ' B'
  return bytes < 1024 ** 2 ? (bytes / 1024).toFixed(1) + ' KiB' : (bytes / 1024 ** 2).toFixed(2) + ' MiB'
}
function read(blob: Blob, signal: AbortSignal) {
  return new Promise<Trace>((resolve, reject) => {
    signal.throwIfAborted()
    let worker: Worker
    try {
      worker = new Reader()
    } catch {
      reject(new GoldenError('read'))
      return
    }
    const timer = setTimeout(() => finish(undefined, 'timeout'), 30000)
    const cancel = () => finish()
    function finish(trace?: Trace, reason: 'read' | 'timeout' = 'read') {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker.terminate()
      if (trace) resolve(trace)
      else reject(new GoldenError(reason))
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }) => finish(data.trace)
    worker.onmessageerror = cancel
    worker.onerror = cancel
    try {
      worker.postMessage(blob)
    } catch {
      cancel()
    }
  })
}

export function Goldens(props: Props) {
  return <Archive key={props.p.id} {...props} />
}
function Archive({ p, t, current, selectedId, compare }: Props) {
  const [items, setItems] = useState<Golden[]>([])
  const [name, title] = useState('')
  const [note, write] = useState('')
  const [working, setWorking] = useState<string>('list')
  const [confirm, ask] = useState<string>()
  const [problem, report] = useState('')
  const job = useRef<AbortController | null>(null)
  const latest = useRef(current?.vcd)
  latest.current = current?.vcd
  const used = usedBytes(items)
  const full = items.length >= maxGoldens || used + (current?.vcd.size ?? 0) > maxBytes
  const duplicate = items.some((item) => item.name === name.trim())
  const disabled = !!working
  const canSave = current && !disabled && !full && !duplicate && name.trim().length > 0

  useEffect(() => {
    let mounted = true
    listGoldens(p.id)
      .then(
        (records) => {
          if (mounted) setItems(records)
        },
        (err) => {
          if (mounted) report(describe(err, t))
        },
      )
      .finally(() => {
        if (mounted) setWorking('')
      })
    return () => {
      mounted = false
      job.current?.abort()
      job.current = null
    }
  }, [p.id])

  async function perform(kind: string, fn: (signal: AbortSignal) => Promise<void>) {
    if (disabled || job.current) return
    const task = new AbortController()
    job.current = task
    setWorking(kind)
    ask(undefined)
    report('')
    try {
      await fn(task.signal)
    } catch (err) {
      if (!task.signal.aborted) report(describe(err, t))
    } finally {
      if (job.current === task) {
        job.current = null
        setWorking('')
      }
    }
  }
  function save() {
    if (!current || !canSave) return
    void perform('save', async (signal) => {
      const records = await saveGolden(p.id, current, name, note)
      signal.throwIfAborted()
      setItems(records)
      title('')
      write('')
    })
  }
  function choose(item: Golden) {
    if (!current) return
    void perform(item.id, async (signal) => {
      const blob = await loadGolden(p.id, item.id)
      const trace = await read(blob, signal)
      signal.throwIfAborted()
      if (latest.current !== current.vcd) {
        report(t('当前波形已变化，请重新选择。', 'The current trace changed. Choose a baseline again.'))
        return
      }
      if (mismatch(item, trace)) throw new GoldenError('read')
      compare({ id: item.id, name: item.name, trace })
    })
  }
  function remove(item: Golden) {
    void perform('delete', async (signal) => {
      const remaining = await removeGolden(p.id, item.id)
      signal.throwIfAborted()
      setItems(remaining)
      if (selectedId === item.id || selectedId === undefined) compare(undefined)
    })
  }
  const message =
    problem ||
    (duplicate
      ? t('该名称已存在。', 'Name already in use.')
      : full
        ? t('请先删除一份基准以释放空间。', 'Remove a baseline to make room.')
        : '')
  return (
    <section className="wb-golden" data-testid="golden-panel">
      <div className="gld-heading">
        <h3>
          <Bookmark />
          {t('基准波形', 'Golden traces')}
        </h3>
        <span title={used + ' / ' + maxBytes + ' B'}>
          {items.length}/{maxGoldens} · {size(used)} / 32 MiB
        </span>
      </div>
      {current ? (
        <>
          <div className="gld-description">
            {t('保存当前波形到本机', 'Save locally')} · <b>{current.name}</b> · {size(current.vcd.size)}
          </div>
          <form
            className="gld-fields"
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <input
              type="text"
              maxLength={nameLimit}
              aria-label={t('基准名称', 'Baseline name')}
              autoComplete="off"
              placeholder={t('基准名称', 'Name')}
              disabled={disabled || full}
              value={name}
              onChange={(e) => {
                title(e.target.value)
                report('')
              }}
              data-testid="golden-name"
            />
            <input
              type="text"
              maxLength={noteLimit}
              aria-label={t('基准备注', 'Baseline note')}
              autoComplete="off"
              placeholder={t('备注（可选）', 'Optional note')}
              disabled={disabled || full}
              value={note}
              onChange={(e) => write(e.target.value)}
              data-testid="golden-note"
            />
            <button type="submit" data-testid="golden-save" disabled={!canSave}>
              <Plus />
              {t('保存', 'Save')}
            </button>
          </form>
        </>
      ) : (
        <div className="gld-description">
          {t('请先运行仿真或导入 VCD，再保存或对比。', 'Simulate or import a VCD to save or compare.')}
        </div>
      )}
      {message && (
        <div className="gld-warning" role="status">
          {message}
        </div>
      )}
      {working === 'list' && (
        <div className="gld-description" role="status">
          {t('读取目录…', 'Loading catalog…')}
        </div>
      )}
      {items.map((item) => {
        const reason = current && mismatch(item, current.trace)
        const pending = working === item.id
        const active = selectedId === item.id
        const deleting = confirm === item.id
        const stamp = new Date(item.saved).toLocaleString(undefined, {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
        return (
          <div key={item.id} className="gld-item" data-testid="golden-entry">
            <div className="gld-label">
              <strong>{item.name}</strong>
              {active && <span>{t('已选', 'Selected')}</span>}
              <div className="gld-meta">
                {stamp} · {item.signals} {t('个信号', 'signals')} ·{' '}
                {scaleInfo(item.timescale).format(item.end)} · {size(item.size)}
              </div>
              {item.note && <div className="gld-note">{item.note}</div>}
              {reason && (
                <div className="gld-warning">
                  {reason === 'scale'
                    ? t('时间精度不同', 'Timescales differ')
                    : t('采集时长不同', 'Durations differ')}
                </div>
              )}
            </div>
            <div className="gld-tools">
              {deleting ? (
                <>
                  <button
                    type="button"
                    className="gld-danger"
                    data-testid="golden-confirm"
                    onClick={() => remove(item)}
                  >
                    {t('确认删除', 'Delete now')}
                  </button>
                  <button type="button" data-testid="golden-cancel" onClick={() => ask(undefined)}>
                    {t('取消', 'Cancel')}
                  </button>
                </>
              ) : pending ? (
                <button type="button" onClick={() => job.current?.abort()}>
                  <LoaderCircle />
                  {t('取消读取', 'Cancel')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="gld-pick"
                    data-testid="golden-compare"
                    onClick={() => choose(item)}
                    disabled={disabled || !current || !!reason}
                  >
                    <GitCompareArrows />
                    {t('对比', 'Compare')}
                  </button>
                  <button
                    type="button"
                    className="gld-remove"
                    data-testid="golden-delete"
                    aria-label={t('删除基准 ', 'Delete ') + item.name}
                    disabled={disabled}
                    onClick={() => ask(item.id)}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}
