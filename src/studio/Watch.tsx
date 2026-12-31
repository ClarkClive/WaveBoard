import { useMemo, useSyncExternalStore, useState } from 'react'
import { ListPlus, X, ScanLine } from 'lucide-react'
import { formatValue, valueAt, type Trace } from '../vcd.ts'
import { initialSignals, scaleInfo, type T } from '../model.ts'

// Keep animation frames local to cursor subscribers. The editors and the
// verification engine must not re-render on every playback tick.
export function createCursor() {
  let time = 0
  const listeners = new Set<() => void>()
  return {
    read: () => time,
    listen: (callback: () => void) => {
      listeners.add(callback)
      return () => {
        listeners.delete(callback)
      }
    },
    move: (tick: number) => {
      if (time !== tick) {
        time = tick
        listeners.forEach((f) => f())
      }
    },
  }
}
function initial(id: string, trace: Trace) {
  try {
    const v = JSON.parse(localStorage.getItem('wb:watch:' + id) ?? 'null')
    if (Array.isArray(v) && v.length <= 12 && v.every((n) => typeof n === 'string')) return v as string[]
  } catch {
    /* optional */
  }
  if (trace.signals.some((s) => s.path === 'tb.m_data')) return ['tb.m_data', 'tb.m_valid', 'tb.m_ready']
  return initialSignals(trace.signals)
    .filter((n) => !/(^|\\.)(clk|rst)$/.test(n))
    .slice(0, 3)
}
export function useWatch(id: string, trace: Trace | undefined) {
  const [custom, update] = useState<string[]>()
  const defaults = useMemo(() => (trace ? initial(id, trace) : []), [id, trace])
  const watch = custom ?? defaults
  const toggle = (path: string) => {
    const next = watch.includes(path) ? watch.filter((s) => s !== path) : [path, ...watch].slice(0, 12)
    update(next)
    try {
      localStorage.setItem('wb:watch:' + id, JSON.stringify(next))
    } catch {
      /* session only */
    }
  }
  return { watch, toggle }
}
export type WatchState = ReturnType<typeof useWatch>
type Props = {
  t: T
  trace: Trace
  stale: boolean
  clock: ReturnType<typeof createCursor>
  inspect: (id: string) => void
} & WatchState
export function Watch({ trace, t, clock, stale, inspect, watch, toggle }: Props) {
  const now = useSyncExternalStore(clock.listen, clock.read)
  const signals = useMemo(() => new Map(trace.signals.map((s) => [s.id, s])), [trace])
  const { format } = scaleInfo(trace.timescale)
  return (
    <div className="d-watches" data-testid="watches">
      <div className="file-label">
        <ScanLine />
        {t('监视', 'Watch')}
        <small>{stale ? t('旧波形', 'Stale') : format(now)}</small>
        <button title={t('查找信号', 'Find signal')} onClick={() => inspect('')}>
          <ListPlus />
        </button>
      </div>
      {watch.map((id) => {
        const s = signals.get(id)
        const bits = s && valueAt(s, now)
        const hex = bits ? formatValue(bits, 'hex') : '—'
        return (
          <div key={id} className="d-watch">
            <button className="watched" onClick={() => inspect(id)} title={id + ' · ' + hex}>
              <span>{id}</span>
              <code>{hex}</code>
            </button>
            <button title={t('取消监视 ', 'Unwatch ') + id} onClick={() => toggle(id)}>
              <X />
            </button>
          </div>
        )
      })}
    </div>
  )
}
