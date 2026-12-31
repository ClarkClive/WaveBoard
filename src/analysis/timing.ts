import { indexAfter, type Change, type Radix, type Signal } from '../vcd.ts'

export type EventKind = 'change' | 'rise' | 'fall' | 'unknown' | 'value'

/** Convert a search literal to exact four-state bits. Never silently wrap overflow. */
export function searchBits(text: string, width: number, radix: Radix): string | undefined {
  if (text.length > 8192 || width < 1 || width > 4096) return
  let digits = text.trim().toLowerCase().replaceAll('_', '')
  if (/^0x[0-9a-fxz]+$/.test(digits)) {
    radix = 'hex'
    digits = digits.slice(2)
  } else if (/^0b[01xz]+$/.test(digits)) {
    radix = 'bin'
    digits = digits.slice(2)
  }
  if (radix === 'dec' || radix === 'signed') {
    if (!/^-?\d+$/.test(digits)) return
    const n = BigInt(digits)
    const signed = radix === 'signed'
    const limit = 1n << BigInt(signed ? width - 1 : width)
    if (n < (signed ? -limit : 0n) || n >= limit) return
    return BigInt.asUintN(width, n).toString(2).padStart(width, '0')
  }
  let bits = digits
  if (radix === 'hex') {
    if (!/^[\da-fxz]+$/.test(digits)) return
    bits = [...digits]
      .map((d) => (d === 'x' || d === 'z' ? d.repeat(4) : parseInt(d, 16).toString(2).padStart(4, '0')))
      .join('')
  }
  if (!/^[01xz]+$/.test(bits)) return
  const pad = bits[0] === 'x' || bits[0] === 'z' ? bits[0] : '0'
  const extra = bits.length - width
  if (extra > 0 && (bits.slice(0, extra) !== pad.repeat(extra) || (pad !== '0' && bits[extra] !== pad)))
    return
  return bits.slice(-width).padStart(width, pad)
}

/** Build this index only when the signal or search condition changes. */
export function findEvents(signal: Signal, kind: EventKind, target?: string): Change[] {
  const changes = signal.changes
  if (kind === 'change') return changes
  if (kind === 'value') return target ? changes.filter((c) => c.value === target) : []
  if (kind === 'unknown') return changes.filter((c) => /[xz]/.test(c.value))
  if (signal.width !== 1) return []
  const before = kind === 'rise' ? '0' : '1'
  const after = kind === 'rise' ? '1' : '0'
  return changes.filter((c, i) => i > 0 && c.value === after && changes[i - 1].value === before)
}

export function neighbors(events: Change[], now: number) {
  const i = indexAfter(events, now)
  const exact = events[i - 1]?.time === now
  return { previous: events[i - (exact ? 2 : 1)]?.time, next: events[i]?.time }
}

/** Require an observed 0→1→0→1 cycle containing the cursor. Gaps are not low pulses. */
export function cycleAt(signal: Signal, now: number) {
  if (signal.width !== 1) return
  const events = signal.changes
  const i = indexAfter(events, now) - 1
  const start = events[i]?.value === '1' ? i : i - 1
  const rise = events[start]
  const fall = events[start + 1]
  const next = events[start + 2]
  if (
    events[start - 1]?.value !== '0' ||
    rise.value !== '1' ||
    fall?.value !== '0' ||
    next?.value !== '1'
  )
    return
  const period = next.time - rise.time
  const high = fall.time - rise.time
  return { start: rise.time, period, high, duty: Number(((high * 100) / period).toFixed(2)) }
}

const units = ['s', 'ms', 'us', 'ns', 'ps', 'fs']
const frequencies = ['Hz', 'kHz', 'MHz', 'GHz', 'THz', 'PHz']
export function frequency(period: number, timescale: string): string {
  const exponent = units.indexOf(timescale.replace(/^\d+/, ''))
  const hz = 1000 ** exponent / (period * parseInt(timescale))
  const i = Math.max(0, Math.min(frequencies.length - 1, Math.floor(Math.log10(hz) / 3)))
  return Number((hz / 1000 ** i).toPrecision(5)) + ' ' + frequencies[i]
}
