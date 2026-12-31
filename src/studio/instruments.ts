import { indexAfter, signalName, type Signal, type Trace } from '../vcd.ts'

// This is a VCD probe, not an HDL elaborator. Never silently choose between
// identically named nets in different instances.
export function candidates(trace: Trace, token: string) {
  const query = token.trim()
  if (!query) return []
  const exact = trace.signals.filter((s) => s.id === query || s.path === query)
  return exact.length ? exact : trace.signals.filter((s) => signalName(s) === query)
}
export function transitions(s: Signal, now: number) {
  const i = indexAfter(s.changes, now)
  const at = i > 0 && s.changes[i - 1].time === now
  return { prev: s.changes[i - (at ? 2 : 1)]?.time, next: s.changes[i]?.time }
}
export function scan(trace: Trace, q: string) {
  const query = q.trim().toLowerCase()
  const found = trace.signals.filter((s) => s.id.toLowerCase().includes(query))
  return !query
    ? found
    : found.sort(
        (a, b) =>
          Number(signalName(b).toLowerCase() === query) - Number(signalName(a).toLowerCase() === query),
      )
}
// Fixed number of bins irrespective of VCD size. Range rather than decimation
// makes short glitches visible in overview strips, including X and Z.
export function strip(s: Signal, end: number, width = 96) {
  const bins: number[] = []
  for (let x = 0; x < width; x++) {
    const first = Math.ceil((x * end) / width),
      limit = Math.ceil(((x + 1) * end) / width)
    const i = indexAfter(s.changes, first)
    const bits = s.changes[i - 1]?.value
    if ((s.changes[i]?.time ?? Infinity) < limit) bins.push(3)
    else if (!bits || /[xz]/i.test(bits)) bins.push(4)
    else if (s.width > 1) bins.push(2)
    else bins.push(Number(bits))
  }
  return bins
}
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
