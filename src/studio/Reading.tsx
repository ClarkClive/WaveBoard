import { useState } from 'react'
import { Moon, Sun, WrapText, RotateCcw } from 'lucide-react'
import type { T } from '../model.ts'
import { Dialog } from '../Dialogs.tsx'
import './reading.css'
const defaults = { size: 14, line: 1.72, wrap: false, paper: false }
export type Reading = typeof defaults
const key = 'wb:editor:appearance'
function read() {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      value &&
      Number.isInteger(value.size) &&
      value.size >= 12 &&
      value.size <= 22 &&
      [1.45, 1.72, 2].includes(value.line) &&
      typeof value.wrap === 'boolean' &&
      typeof value.paper === 'boolean'
    )
      return value as Reading
  } catch {
    /* fall back to defaults */
  }
  return defaults
}
export function useReading() {
  const [reading, set] = useState<Reading>(read)
  const update = (settings: Reading) => {
    set(settings)
    try {
      localStorage.setItem(key, JSON.stringify(settings))
    } catch {
      /* current session */
    }
  }
  return { reading, update }
}
export function ReadingDialog({
  reading,
  update,
  t,
  close,
}: ReturnType<typeof useReading> & { t: T; close: () => void }) {
  const apply = (values: Partial<Reading>) => update({ ...reading, ...values })
  return (
    <Dialog title={t('代码阅读偏好', 'Editor appearance')} close={close}>
      <div className="read-prefs">
        <div className="pref-row">
          {t('编辑器配色', 'Editor color')}
          <div>
            {[false, true].map((paper) => (
              <button
                aria-pressed={reading.paper === paper}
                key={String(paper)}
                data-testid={paper ? 'paper' : 'night'}
                onClick={() => apply({ paper })}
              >
                {paper ? <Sun /> : <Moon />}
                {paper ? t('纸张', 'Paper') : t('深色', 'Dark')}
              </button>
            ))}
          </div>
        </div>
        <label className="pref-row">
          {t('字号', 'Font size')}
          <input
            aria-label={t('字号', 'Font size')}
            type="range"
            min="12"
            max="22"
            value={reading.size}
            onChange={(e) => apply({ size: +e.target.value })}
          />
          <b>{reading.size} px</b>
        </label>
        <div className="pref-row">
          {t('行距', 'Line spacing')}
          <div>
            {[1.45, 1.72, 2].map((line, i) => (
              <button key={line} aria-pressed={reading.line === line} onClick={() => apply({ line })}>
                {[t('紧凑', 'Compact'), t('标准', 'Default'), t('宽松', 'Relaxed')][i]}
              </button>
            ))}
          </div>
        </div>
        <label className="pref-row">
          <WrapText />
          {t('长行自动换行', 'Wrap long lines')}
          <input
            type="checkbox"
            checked={reading.wrap}
            onChange={(e) => apply({ wrap: e.target.checked })}
          />
        </label>
        <pre
          className={reading.paper ? 'code-paper' : ''}
          style={{
            fontSize: reading.size,
            lineHeight: reading.line,
            whiteSpace: reading.wrap ? 'pre-wrap' : 'pre',
          }}
        >
          <em>always</em> @(<em>posedge</em> clk) <em>begin</em>
          {'\n  '}
          <em>if</em>
          {' (ready && valid)\n    data_out <= data_in;\n'}
          <em>end</em>
        </pre>
        <div className="pref-actions">
          <button onClick={() => update(defaults)}>
            <RotateCcw />
            {t('恢复默认', 'Reset')}
          </button>
          <button className="primary" onClick={close}>
            {t('完成', 'Done')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
