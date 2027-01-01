import type { Trace } from '../vcd.ts'
import { signature, validConfig, type TriggerConfig } from './engine.ts'
const key = (id: string) => 'wb:trigger:v1:' + id
export const maxPresets = 12
export type Preset = { title: string; settings: TriggerConfig; shape: string }
const budget = 96 * 1024
function validTitle(x: unknown): x is string {
  return typeof x === 'string' && !!x && x.length <= 48 && x.trim() === x
}
export function restore(raw: string | null): Preset[] {
  if (!raw || raw.length > budget) return []
  try {
    const json = JSON.parse(raw)
    if (!Array.isArray(json) || json.length > maxPresets) return []
    const unique = new Set<string>()
    return json.filter((item) => {
      if (
        !item ||
        !validTitle(item.title) ||
        unique.has(item.title) ||
        typeof item.shape !== 'string' ||
        !validConfig(item.settings)
      )
        return false
      unique.add(item.title)
      return true
    })
  } catch {
    return []
  }
}
export function fits(trace: Trace, item: Preset) {
  return signature(trace, item.settings) === item.shape
}
export function readPresets(id: string): Preset[] {
  try {
    return restore(localStorage.getItem(key(id)))
  } catch {
    return []
  }
}
export function clearTriggerPresets(id: string) {
  try {
    localStorage.removeItem(key(id))
  } catch {
    /* Storage disabled. */
  }
}
// A stale tab must not overwrite a newer list without warning.
export function storePresets(
  id: string,
  prior: Preset[],
  next: Preset[],
): 'ok' | 'conflict' | 'full' | 'storage' {
  const raw = JSON.stringify(next)
  if (raw.length > budget || next.length > maxPresets) return 'full'
  try {
    if (JSON.stringify(restore(localStorage.getItem(key(id)))) !== JSON.stringify(prior))
      return 'conflict'
    localStorage.setItem(key(id), raw)
    return 'ok'
  } catch {
    return 'storage'
  }
}
