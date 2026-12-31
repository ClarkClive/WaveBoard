import { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircuitBoard,
  Clock3,
  Cpu,
  Download,
  FileArchive,
  FileCode2,
  FileUp,
  ListFilter,
  Search,
  X,
} from 'lucide-react'
import { Dialog } from '../Dialogs.tsx'
import type { T } from '../model.ts'
import { saveFile, type Project } from '../studio/project.ts'
import {
  checkPins,
  hardwareZip,
  importLimit,
  mergeAssignments,
  pinCSV,
  portsFor,
  previewQuartus,
  readAssignments,
} from './constraints.ts'
import './hardware.css'

type Props = { p: Project; patch: (patch: Partial<Project>) => void; t: T }
type Imported = ReturnType<typeof readAssignments> & { name: string }
const pageSize = 96

export default function Hardware({ p, patch, t }: Props) {
  const def = useMemo(() => portsFor(p), [p.files, p.top])
  const pinState = useMemo(() => (def ? checkPins(def, p.pins) : undefined), [def, p.pins])
  const { rows, pinMap, invalid, missing } = pinState ?? {
    rows: [],
    pinMap: {} as Record<string, string>,
    invalid: new Set<string>(),
    missing: 0,
  }
  const inputs = def?.ports.filter((port) => port.direction === 'input' && !port.range) ?? []
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState<string>()
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [preview, setPreview] = useState('qsf')
  const [approval, setApproval] = useState('')
  const [imp, setImp] = useState<Imported>()
  const [replace, setReplace] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const table = useRef<HTMLDivElement>(null)
  const merge = imp ? mergeAssignments(p.pins, imp.entries, replace) : undefined
  const mergeErrors = merge && def ? checkPins(def, merge.pins).invalid : new Set<string>()
  const settings = JSON.stringify([p.top, p.device, p.clockSignal, p.hardwarePeriod, pinMap])
  const approved = approval === settings
  const allowed = new Set(rows.map((r) => r.signal))
  const obsolete = Object.keys(p.pins).filter((signal) => !allowed.has(signal) && p.pins[signal].trim())
  const result = useMemo(() => {
    try {
      return { data: previewQuartus(p, t) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [p, t])
  const q = result.data
  const filename = p.top + '.' + preview
  const text = q?.constraints[filename]
  const counts = rows.length - missing - invalid.size
  const statusText = def
    ? t('已分配', 'Assigned') + ' ' + counts + ' / ' + rows.length
    : t('端口待确认', 'Check ports')
  const term = search.toLowerCase().trim()
  const filtered = rows.filter(
    ({ signal, direction }) =>
      signal === editing ||
      ((filter === 'all' ||
        filter === direction ||
        (filter === 'missing' && !pinMap[signal]) ||
        (filter === 'invalid' && invalid.has(signal))) &&
        (signal.toLowerCase().includes(term) || pinMap[signal].toLowerCase().includes(term))),
  )
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const index = Math.min(page, last)
  const shown = filtered.slice(index * pageSize, (index + 1) * pageSize)
  function changePage(value: number) {
    setPage(value)
    table.current?.scrollTo(0, 0)
  }
  function update(data: Partial<Project>) {
    setStatus('')
    setError('')
    setApproval('')
    patch(data)
  }
  function assign(signal: string, value: string) {
    const pins: Record<string, string> = Object.assign(Object.create(null), p.pins)
    if (value.trim()) pins[signal] = value.trim().toUpperCase()
    else delete pins[signal]
    update({ pins })
  }
  function download() {
    try {
      const archive = hardwareZip(p, approved, t)
      saveFile(p.top + (q?.draft ? '-draft' : '') + '-quartus.zip', archive, 'application/zip')
    } catch (e) {
      setError(String(e))
    }
  }
  async function read(file: File) {
    setStatus('')
    setError('')
    setReplace(false)
    try {
      if (file.size > importLimit) throw Error(t('文件超过 1 MiB。', 'File exceeds 1 MiB.'))
      if (!/\.(qsf|csv)$/i.test(file.name))
        throw Error(t('请选择 .qsf 或 .csv 文件。', 'Select a .qsf or .csv file.'))
      const imported = readAssignments(
        await file.text(),
        /\.qsf$/i.test(file.name) ? 'qsf' : 'csv',
        allowed,
        t,
      )
      setImp({ ...imported, name: file.name })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  function apply() {
    if (!merge) return
    update({ pins: merge.pins })
    setStatus(t('已合并引脚位置', 'Pin locations merged') + ' · ' + merge.changes.length)
    setImp(undefined)
    changePage(0)
    setFilter('all')
    setSearch('')
  }
  const currentSignal = p.clockSignal ?? ''
  const noSignal = currentSignal && !inputs.some((v) => v.name === currentSignal)
  return (
    <section className="hw-panel">
      <div className="hw-head">
        <h2>
          <Cpu />
          {t('硬件约束', 'Hardware constraints')}
        </h2>
        <code>{p.top}</code>
        <span>{statusText}</span>
        <button
          className="outline"
          disabled={!def}
          onClick={() => saveFile(p.top + '-pins.csv', pinCSV(rows, pinMap), 'text/csv;charset=utf-8')}
        >
          <Download />
          CSV
        </button>
        <button className="outline" disabled={!def} onClick={() => fileInput.current?.click()}>
          <FileUp />
          {t('导入引脚', 'Import pins')}
        </button>
        <input
          ref={fileInput}
          type="file"
          data-testid="pins-import"
          accept=".qsf,.csv"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
      </div>
      <div className="hw-form">
        <label>
          <span>
            <CircuitBoard />
            {t('FPGA 型号', 'FPGA device')}
          </span>
          <input
            aria-label={t('FPGA 型号', 'FPGA device')}
            data-testid="fpga-device"
            spellCheck={false}
            placeholder={t('按芯片丝印或手册填写', 'Part number from your board manual')}
            maxLength={64}
            value={p.device}
            onChange={(e) => update({ device: e.target.value.trim().toUpperCase() })}
          />
        </label>
        <label>
          <span>
            <Clock3 />
            {t('主时钟输入', 'Clock input')}
          </span>
          <select
            data-testid="hardware-clock"
            disabled={!def}
            value={def ? currentSignal : ''}
            onChange={(e) => update({ clockSignal: e.target.value })}
          >
            <option value="">{t('不生成 SDC', 'No SDC')}</option>
            {noSignal && (
              <option disabled value={currentSignal}>
                {currentSignal} · {t('已失效', 'Missing')}
              </option>
            )}
            {inputs.map((port) => (
              <option key={port.name} value={port.name}>
                {port.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('周期', 'Period')} · ns</span>
          <input
            type="number"
            min=".001"
            max="1000000000"
            step="any"
            placeholder="ns"
            data-testid="hardware-period"
            disabled={!def || !currentSignal}
            value={p.hardwarePeriod ?? ''}
            onChange={(e) =>
              update({ hardwarePeriod: e.target.value === '' ? undefined : Number(e.target.value) })
            }
          />
        </label>
        <div className="hw-frequency">
          {t('时钟频率', 'Frequency')}
          <strong>
            {def && currentSignal && p.hardwarePeriod && p.hardwarePeriod > 0
              ? Number((1000 / p.hardwarePeriod).toPrecision(6)) + ' MHz'
              : '—'}
          </strong>
        </div>
      </div>
      {(status || error) && (
        <div className={'hw-message ' + (error ? 'is-error' : '')} role="status">
          {error || status}
          <button
            type="button"
            title={t('关闭', 'Close')}
            onClick={() => {
              setError('')
              setStatus('')
            }}
          >
            <X />
          </button>
        </div>
      )}
      <div className="hw-grid">
        <div className="hw-pins">
          <div className="hw-tools">
            <label>
              <Search />
              <input
                aria-label={t('搜索信号或引脚', 'Find signal or pin')}
                placeholder={t('搜索信号或引脚', 'Find signal or pin')}
                value={search}
                onChange={(e) => {
                  changePage(0)
                  setSearch(e.target.value)
                }}
              />
            </label>
            <ListFilter />
            <select
              aria-label={t('筛选端口', 'Filter pins')}
              value={filter}
              onChange={(e) => {
                changePage(0)
                setFilter(e.target.value)
              }}
            >
              <option value="all">
                {t('全部', 'All')} · {rows.length}
              </option>
              <option value="missing">
                {t('未分配', 'Unassigned')} · {missing}
              </option>
              <option value="invalid">
                {t('冲突或格式错误', 'Conflicts or invalid')} · {invalid.size}
              </option>
              <option value="input">{t('输入', 'Inputs')}</option>
              <option value="output">{t('输出', 'Outputs')}</option>
              <option value="inout">{t('双向', 'Bidirectional')}</option>
            </select>
          </div>
          {def ? (
            <div className="hw-scroll" ref={table}>
              <table>
                <thead>
                  <tr>
                    <th>{t('顶层信号', 'Signal')}</th>
                    <th>{t('方向', 'Direction')}</th>
                    <th>{t('引脚位置', 'Pin location')}</th>
                    <th>{t('状态', 'State')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(({ signal, direction }) => {
                    const bad = invalid.has(signal)
                    const inp = pinMap[signal]
                    return (
                      <tr key={signal} className={bad ? 'hw-invalid' : ''}>
                        <td>
                          <code>{signal}</code>
                        </td>
                        <td>
                          <span className={'hw-dir ' + direction}>
                            {direction === 'input' ? 'IN' : direction === 'output' ? 'OUT' : 'I/O'}
                          </span>
                        </td>
                        <td>
                          <input
                            type="text"
                            aria-label={signal}
                            aria-invalid={bad}
                            spellCheck={false}
                            value={inp}
                            placeholder="PIN_…"
                            maxLength={28}
                            onFocus={() => setEditing(signal)}
                            onBlur={() => setEditing(undefined)}
                            onChange={(e) => assign(signal, e.target.value)}
                          />
                        </td>
                        <td>
                          {bad ? (
                            <AlertTriangle aria-label={t('冲突或格式错误', 'Conflict or invalid')} />
                          ) : inp ? (
                            <Check aria-label={t('已填', 'Assigned')} />
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {!shown.length && (
                <div className="hw-empty">{t('没有符合条件的信号。', 'No matching signals.')}</div>
              )}
            </div>
          ) : (
            <div className="hw-empty">
              <AlertTriangle />
              <strong>{t('未能完整识别顶层端口', 'Top-level ports unavailable')}</strong>
              <p>
                {t(
                  '请检查顶层名称和 RTL 文件。支持 ANSI 端口声明、固定数字位宽和最多 4,096 个引脚。草稿不包含引脚和时钟约束。',
                  'Check your top name and RTL files. Use ANSI ports and literal widths, up to 4,096 pins. A draft omits pin and clock constraints.',
                )}
              </p>
            </div>
          )}
          <div className="hw-legend">
            {last > 0 && (
              <div>
                <button
                  disabled={!index}
                  onClick={() => changePage(index - 1)}
                  title={t('上一页', 'Previous')}
                >
                  <ChevronLeft />
                </button>
                {index + 1} / {last + 1}
                <button
                  disabled={index === last}
                  onClick={() => changePage(index + 1)}
                  title={t('下一页', 'Next')}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            {invalid.size ? (
              <span className="hw-caution">
                {t('请检查重复位置和引脚格式。', 'Check duplicate and malformed pins.')}
              </span>
            ) : (
              <span>{t('可填写 A3、PIN_A3 或数字引脚号。', 'Use A3, PIN_A3 or a pin number.')}</span>
            )}
            {!!obsolete.length && (
              <span title={obsolete.join(', ')}>
                {t('已忽略旧映射', 'Unused entries')} · {obsolete.length}
              </span>
            )}
          </div>
        </div>
        <div className="hw-export">
          <div className="hw-files">
            <FileCode2 />
            {['qsf', 'sdc', 'qpf'].map((ext) => (
              <button
                key={ext}
                type="button"
                aria-pressed={preview === ext}
                onClick={() => setPreview(ext)}
              >
                {ext.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="hw-preview">
            {text ? (
              <pre data-testid="constraints-preview">{text}</pre>
            ) : (
              <p>
                {result.error ||
                  t(
                    '请选择主时钟信号并填写周期，生成时钟约束。',
                    'Select an input and enter its period to create clock constraints.',
                  )}
              </p>
            )}
          </div>
          <div className="hw-footer">
            <p>
              {t(
                '只检查引脚格式和重复位置。请在 Quartus 中按原理图核对器件、引脚、I/O 标准和时序约束。',
                'Checks cover pin syntax and duplicates. Verify the device, locations, I/O standards and timing in Quartus against your board schematic.',
              )}
            </p>
            {q?.draft && (
              <label className="hw-confirm">
                <input
                  type="checkbox"
                  data-testid="allow-hardware-draft"
                  checked={approved}
                  onChange={(e) => setApproval(e.target.checked ? settings : '')}
                />
                {def
                  ? t(
                      '仍有 ' + missing + ' 个引脚未分配，按草稿导出。',
                      'Export a draft with ' + missing + ' unassigned pins.',
                    )
                  : t(
                      '仅导出工程草稿，不写入引脚和时钟约束。',
                      'Export a draft without pin or clock assignments.',
                    )}
              </label>
            )}
            <button
              type="button"
              className="primary"
              data-testid="quartus-export"
              onClick={download}
              disabled={!q || (q.draft && !approved)}
            >
              <FileArchive />
              {t('导出 Quartus 工程', 'Export Quartus project')} · ZIP
            </button>
          </div>
        </div>
      </div>
      {imp && merge && (
        <Dialog title={t('预览引脚映射', 'Review pin locations')} close={() => setImp(undefined)}>
          <p>{imp.name}</p>
          <p>
            {t(
              '只导入位置约束，忽略器件和其他 Tcl 命令。CSV 使用 Signal,Location 两列或带标题的引脚表。',
              'Only literal pin assignments are imported. Device settings and Tcl commands are ignored. Use Signal,Location CSV or named columns.',
            )}
          </p>
          <p>
            {t('匹配', 'Matched')} {imp.entries.size} · {t('未知端口', 'Unknown')} {imp.unknown} ·{' '}
            {t('已跳过', 'Skipped')} {imp.skipped}
          </p>
          {!!imp.conflicts.length && (
            <p className="hw-caution">
              {t('同名信号指定多个位置，未导入', 'Conflicting entries excluded')} ·{' '}
              {imp.conflicts.slice(0, 10).join(', ')}
            </p>
          )}
          <label className="hw-confirm">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            {t('覆盖已有的位置', 'Replace existing locations')}{' '}
            {merge.existing ? '(' + merge.existing + ')' : ''}
          </label>
          <div className="hw-changes">
            {merge.changes.map(({ signal, before, after }) => (
              <div key={signal} className={mergeErrors.has(signal) ? 'hw-caution' : ''}>
                <code>{signal}</code>
                <code>{before || '—'}</code>
                <ArrowRight size={14} />
                <code>PIN_{after}</code>
              </div>
            ))}
            {!merge.changes.length && <p>{t('没有可合并的变更。', 'No changes to apply.')}</p>}
          </div>
          {!!mergeErrors.size && (
            <p className="hw-caution">
              {t('合并后需修正的位置', 'Resolve after merging')} · {mergeErrors.size}
            </p>
          )}
          <footer>
            <button onClick={() => setImp(undefined)}>{t('取消', 'Cancel')}</button>
            <button
              className="primary"
              data-testid="merge-pins"
              disabled={!merge.changes.length}
              onClick={apply}
            >
              {t('合并', 'Merge')} · {merge.changes.length}
            </button>
          </footer>
        </Dialog>
      )}
    </section>
  )
}
