import { useState } from 'react'
import { ListPlus, Trash2, Play, SlidersHorizontal, Undo2, PlugZap } from 'lucide-react'
import { Dialog } from '../Dialogs.tsx'
import { putEvent, stimulusSource, type Stimulus, type Project, usesStimulus } from './project.ts'
import type { T } from '../model.ts'
export function toggleStimulus(events: Stimulus[], port: Stimulus['port'], bit: number, now: number) {
  const old =
    events.filter((e) => e.port === port && e.time <= now).sort((a, b) => b.time - a.time)[0]?.value ?? 0
  return putEvent(events, { port, time: now, value: old ^ (1 << bit) })
}
export function BoardStrip({
  p,
  t,
  now,
  interactive,
  edit,
  inspect,
  undo,
}: {
  p: Project
  t: T
  now: number
  interactive: boolean
  edit: () => void
  inspect: () => void
  undo?: () => void
}) {
  const active = usesStimulus(p) && interactive
  return (
    <div className="board-strip">
      <div className="strip-buttons">
        <span>
          <PlugZap />
          {active ? t('交互激励', 'Stimulus') : t('只读回放', 'Read only')}
        </span>
        {active && (
          <button
            onClick={undo}
            disabled={!undo}
            title={t('撤销激励', 'Undo input')}
            aria-label={t('撤销激励', 'Undo input')}
          >
            <Undo2 />
          </button>
        )}
        {active && (
          <button onClick={edit} title={t('编辑时间线', 'Edit timeline')}>
            <ListPlus />
            {t('时间线', 'Timeline')} · {p.stimulus.length}
          </button>
        )}
        <button onClick={inspect}>
          <SlidersHorizontal />
          {t('映射', 'Mapping')}
        </button>
      </div>
      {active && (
        <div
          className="stim-track"
          title={t(
            '点击开发板开关或按键，自动重新仿真。',
            'Click switches or buttons on the board to resimulate.',
          )}
        >
          {(['sw', 'key'] as const).map((port) => {
            const events = p.stimulus
              .filter((e) => e.port === port && e.time <= p.duration)
              .sort((a, b) => a.time - b.time)
            return (
              <div key={port}>
                <small>{port.toUpperCase()}</small>
                <div className={'track-lane ' + port} onClick={edit}>
                  {events.slice(0, 128).map((e, i) => {
                    const width = (((events[i + 1]?.time ?? p.duration) - e.time) / p.duration) * 100
                    return (
                      <code
                        key={i}
                        title={e.time + ' ns · 0x' + e.value.toString(16)}
                        style={{ left: (100 * e.time) / p.duration + '%', width: width + '%' }}
                      >
                        {width > 8
                          ? e.value
                              .toString(16)
                              .toUpperCase()
                              .padStart(port === 'sw' ? 2 : 1, '0')
                          : ''}
                      </code>
                    )
                  })}
                  <i style={{ left: Math.min(100, (100 * now) / p.duration) + '%' }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
export function StimulusEditor({
  p,
  t,
  at,
  close,
  apply,
}: {
  p: Project
  t: T
  at: number
  close: () => void
  apply: (e: Stimulus[]) => void
}) {
  const [list, setList] = useState(p.stimulus)
  const [port, setPort] = useState<Stimulus['port']>('sw')
  const [time, setTime] = useState(Math.min(p.duration, at))
  const [value, setValue] = useState('00')
  const [error, setError] = useState('')
  return (
    <Dialog title={t('输入激励时间线', 'Stimulus timeline')} close={close}>
      <p>
        {t(
          '设置开关或按键的整个总线值。相同时间、相同端口只保留最后一次输入。',
          'Set an entire input bus. At a given timestamp, the last entry for each port wins.',
        )}
      </p>
      <form
        className="stim-add"
        onSubmit={(e) => {
          e.preventDefault()
          if (!/^(0x)?[0-9a-f]{1,2}$/i.test(value) || parseInt(value, 16) > (port === 'sw' ? 255 : 15)) {
            setError(t('SW 范围 00–FF，KEY 范围 0–F。', 'SW 00–FF, KEY 0–F.'))
            return
          }
          if (list.length >= 2048) {
            setError('2048 events max')
            return
          }
          setList(putEvent(list, { port, time, value: parseInt(value, 16) }))
          setError('')
        }}
      >
        <label>
          {t('时间 (ns)', 'Time (ns)')}
          <input
            type="number"
            required
            min={0}
            max={p.duration}
            value={time}
            onChange={(e) => setTime(+e.target.value)}
          />
        </label>
        <label>
          {t('端口', 'Port')}
          <select value={port} onChange={(e) => setPort(e.target.value as Stimulus['port'])}>
            <option value="sw">SW</option>
            <option value="key">KEY</option>
          </select>
        </label>
        <label>
          HEX
          <input required maxLength={4} value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <button className="outline">
          <ListPlus />
          {t('写入', 'Set')}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="event-list">
        {list.map((e, i) => (
          <div key={i}>
            <button
              onClick={() => {
                setTime(e.time)
                setPort(e.port)
                setValue(e.value.toString(16))
              }}
            >
              <code>{e.time} ns</code>
              <b>{e.port.toUpperCase()}</b>
              <code>{e.value.toString(2).padStart(e.port === 'sw' ? 8 : 4, '0')}</code>
              <code>0x{e.value.toString(16).toUpperCase()}</code>
            </button>
            <button onClick={() => setList(list.filter((x) => x !== e))} title={t('移除', 'Remove')}>
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <details>
        <summary>wb_stim.vh</summary>
        <pre>{stimulusSource(list)}</pre>
      </details>
      <footer>
        <button onClick={close}>{t('取消', 'Cancel')}</button>
        <button className="primary" onClick={() => apply(list)}>
          <Play />
          {t('应用并仿真', 'Apply and run')}
        </button>
      </footer>
    </Dialog>
  )
}
