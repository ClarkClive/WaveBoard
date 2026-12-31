import type { Radix, Trace } from '../vcd.ts'

export const formats: Radix[] = ['hex', 'bin', 'dec', 'signed']
export type WaveSettings = {
  radix: Radix
  overrides: Map<string, Radix>
  mark?: number
  active?: string
}

/** Project views persist only small display preferences, never recorded values. */
export function readSettings(key: string | undefined, trace: Trace): WaveSettings {
  const settings: WaveSettings = { radix: 'hex', overrides: new Map() }
  if (!key) return settings
  try {
    const saved = JSON.parse(localStorage.getItem('wb:waves:' + key) ?? 'null')
    if (!saved || saved.version !== 1) return settings
    if (formats.includes(saved.radix)) settings.radix = saved.radix
    if (
      saved.scale === trace.timescale &&
      Number.isSafeInteger(saved.mark) &&
      saved.mark >= 0 &&
      saved.mark <= trace.end
    ) {
      settings.mark = saved.mark
    }
    const widths = new Map(trace.signals.map((s) => [s.id, s.width]))
    if (widths.has(saved.active)) settings.active = saved.active
    if (Array.isArray(saved.overrides)) {
      for (const item of saved.overrides) {
        if (!Array.isArray(item)) continue
        const [id, width, radix] = item
        if (widths.has(id) && widths.get(id) === width && formats.includes(radix))
          settings.overrides.set(id, radix)
      }
    }
  } catch {
    /* Storage may be unavailable for file:// and private tabs. */
  }
  return settings
}

export function writeSettings(key: string, trace: Trace, settings: WaveSettings) {
  try {
    const widths = new Map(trace.signals.map((s) => [s.id, s.width]))
    localStorage.setItem(
      'wb:waves:' + key,
      JSON.stringify({
        ...settings,
        version: 1,
        scale: trace.timescale,
        overrides: [...settings.overrides].map(([id, radix]) => [id, widths.get(id), radix]),
      }),
    )
  } catch {
    /* Continue with the current in-memory settings. */
  }
}
