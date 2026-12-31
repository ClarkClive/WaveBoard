import { valueAt, type Signal, type Trace } from '../vcd.ts'
import { maximumNote, minimumNote, steps } from './pattern.ts'

export type Trigger = { time: number; gates: number; note: number; led: number }
export type Bar = { triggers: Trigger[]; end: number }
export type Decode =
  { ok: true; bar: Bar } | { ok: false; issue: 'pins' | 'strobe' | 'order' | 'data' | 'pitch' }

function sample(signal: Signal, time: number) {
  const bits = valueAt(signal, time)
  return /^[01]+$/.test(bits) ? parseInt(bits, 2) : NaN
}

// The whole loop, including its final interval, comes from the simulation.
// Sample at a tick after all its VCD updates (including nonblocking writes).
export function decodeBar(trace: Trace, scope = 'tb'): Decode {
  const pin = (name: string, width: number) =>
    trace.signals.find((s) => s.path === scope + '.' + name && s.width === width)
  const strobe = pin('strobe', 1)
  const step = pin('step', 4)
  const gates = pin('gates', 6)
  const note = pin('note', 8)
  const led = pin('led', 8)
  if (!strobe || !step || !gates || !note || !led) return { ok: false, issue: 'pins' }
  const triggers: Trigger[] = []
  let previous: string | undefined
  for (const { time, value } of strobe.changes) {
    if (previous === '0' && value === '1') {
      if (time > trace.end || (triggers.length && time <= triggers.at(-1)!.time))
        return { ok: false, issue: 'strobe' }
      if (sample(step, time) !== triggers.length % steps) return { ok: false, issue: 'order' }
      const trigger = {
        time,
        gates: sample(gates, time),
        note: sample(note, time),
        led: sample(led, time),
      }
      if (Object.values(trigger).some((n) => !Number.isFinite(n))) return { ok: false, issue: 'data' }
      if (trigger.note < minimumNote || trigger.note > maximumNote) return { ok: false, issue: 'pitch' }
      if (triggers.length === steps) return { ok: true, bar: { triggers, end: time } }
      triggers.push(trigger)
    } else if (triggers.length && value !== '0' && value !== '1') return { ok: false, issue: 'strobe' }
    previous = value
  }
  return { ok: false, issue: 'strobe' }
}

export function phaseAt(bar: Bar, i: number) {
  const start = bar.triggers[0].time
  return (bar.triggers[i].time - start) / (bar.end - start)
}

export function stepAtPhase(bar: Bar, phase: number) {
  for (let i = bar.triggers.length - 1; i > 0; i--) {
    if (phase >= phaseAt(bar, i)) return i
  }
  return 0
}
