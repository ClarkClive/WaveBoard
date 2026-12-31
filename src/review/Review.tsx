import { useEffect, useRef, useState } from 'react'
import { Archive, Upload, Check, Download, Square, LoaderCircle, FolderOpen } from 'lucide-react'
import type { T } from '../model.ts'
import { saveFile, type Draft } from '../studio/project.ts'
import type { RunInfo } from './bundle.ts'
import Pack from './review.worker.ts?worker'
import './review.css'

type Inspection = {
  project: Draft
  sourceHash: string
  time: string
  count: number
  passed: number
  end: number
  unit: string
}
type Props = {
  p: Draft
  t: T
  en: boolean
  run?: { info: RunInfo; blob: Blob }
  restore: (copy: Draft) => void
}
export default function Review({ p, t, en, run, restore }: Props) {
  const worker = useRef<Worker | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [inspection, show] = useState<Inspection>()
  const [error, notify] = useState('')
  const [ready, sent] = useState(false)
  function stop() {
    worker.current?.terminate()
    worker.current = null
    setBusy(false)
  }
  useEffect(() => () => worker.current?.terminate(), [])
  function start(file?: File) {
    if (busy || (!file && !run)) return
    notify('')
    setBusy(true)
    show(undefined)
    sent(false)
    try {
      const w = new Pack()
      worker.current = w
      w.onerror = (e) => {
        notify(e.message || 'Worker error')
        stop()
      }
      w.onmessage = ({ data }) => {
        if (worker.current !== w) return
        if (data.archive) {
          saveFile('review.zip', data.archive, 'application/zip')
          sent(true)
        } else if (data.inspection) show(data.inspection)
        else notify(data.error)
        stop()
      }
      w.postMessage(file ? { kind: 'inspect', file } : { kind: 'pack', project: p, ...run, en })
    } catch (e) {
      notify(String(e))
      stop()
    }
  }
  return (
    <div className="review">
      <h3>
        <Archive />
        {t('导出当前仿真', 'Export simulation')}
      </h3>
      {run ? (
        <>
          <div className="review-summary">
            <b>{p.name}</b>
            <code>
              {p.bench} · {Math.ceil(run.blob.size / 1024)} KiB VCD
            </code>
          </div>
          <p>
            {t(
              '复现包包含全部工程文件、配置、运行日志和波形，请在分享前检查内容。附带可打印的 HTML 报告、当前波形断言结果和 SHA-256 校验清单。',
              'The ZIP includes all project files, settings, log and trace. Check the contents before sharing. Includes a printable HTML report, trace checks and SHA-256 manifest.',
            )}
          </p>
          <button
            data-testid="export-review"
            disabled={busy}
            className="primary"
            onClick={() => start()}
          >
            {ready ? <Check /> : <Download />} {t('下载复现包', 'Download bundle')}
          </button>
        </>
      ) : (
        <p>
          {t(
            '请先成功仿真当前代码。外部波形、旧版本和失败的运行不能导出复现包。',
            'Simulate this revision first. Imported, outdated, and failed runs are ineligible.',
          )}
        </p>
      )}
      <hr />
      <h3>
        <Upload />
        {t('核对收到的复现包', 'Inspect a bundle')}
      </h3>
      <p>
        {t(
          '检查文件的一致性，并对归档波形重新计算断言。此步骤不会执行源码，也无法证明作者身份。',
          'Verify file integrity and recalculate checks from the included trace. This step runs no HDL and cannot identify the author.',
        )}
      </p>
      <input
        hidden
        ref={input}
        type="file"
        accept=".zip"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) start(f)
          e.target.value = ''
        }}
      />
      <button className="outline" disabled={busy} onClick={() => input.current?.click()}>
        <FolderOpen />
        {t('选择复现包', 'Choose review ZIP')}
      </button>
      {busy && (
        <button onClick={stop}>
          <LoaderCircle className="spin" />
          <Square />
          {t('停止', 'Stop')}
        </button>
      )}
      {error && (
        <p role="alert" className="failed">
          {error}
        </p>
      )}
      {inspection && (
        <section className="review-inspect">
          <b className="passed" data-testid="review-ok">
            <Check /> {t('文件与记录一致', 'Files match the manifest')}
          </b>
          <p>
            {inspection.project.name} · {inspection.end} × {inspection.unit} ·{' '}
            {inspection.count
              ? inspection.passed + ' / ' + inspection.count
              : t('未设置断言', 'No checks')}
          </p>
          <code>
            {inspection.time}
            <br />
            project.zip · SHA-256
            <br />
            {inspection.sourceHash}
          </code>
          <button className="outline" onClick={() => restore(inspection.project)}>
            {t('新建副本，先审阅代码', 'Open copy for inspection')}
          </button>
        </section>
      )}
      <p>
        {t(
          '要独立重跑，请先审阅代码，在 WaveBoard 源码目录使用命令行。',
          'Review the code before running it again from the WaveBoard source directory.',
        )}
      </p>
      <pre>npm run wb -- replay review.zip</pre>
    </div>
  )
}
