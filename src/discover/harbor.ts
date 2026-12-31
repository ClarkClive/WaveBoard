import { video } from '../labs/video.ts'
import type { Draft } from '../studio/project.ts'

/** Frame 0 begins with 97 clocks of vertical sync and one of line sync. */
export const width = 96
export const height = 54
export const period = 10
export const frameTicks = (width + 1) * (height + 1) * period
export type Scene = { mode: number; frame: number; x: number; y: number }
export const initialScene: Scene = { mode: 1, frame: 1, x: 16, y: 14 }

export function readScene(url: URL): Scene {
  const raw = url.searchParams.get('scene') ?? ''
  const parts = raw.split(',').map(Number)
  if (!/^[0-3],[0-2],\d{1,2},\d{1,2}$/.test(raw) || parts[2] >= width || parts[3] >= height)
    return initialScene
  const [mode, frame, x, y] = parts
  return { mode, frame, x, y }
}
export function sceneQuery(s: Scene) {
  return [s.mode, s.frame, s.x, s.y].join(',')
}
export function pixelTime(s: Scene) {
  return 995 + s.frame * frameTicks + (s.y * (width + 1) + s.x) * period
}
export function harbor(mode: number): Draft {
  if (!Number.isInteger(mode) || mode < 0 || mode > 3) throw Error('Unknown scene')
  const p = structuredClone(video[0].design)
  p.name = 'Beacon Bay · ' + ['Dusk', 'Night', 'Sunset beam', 'Night beam'][mode]
  p.active = 'beacon.v'
  p.stimulus = [
    { time: 0, port: 'sw', value: mode & 1 },
    { time: 0, port: 'key', value: mode >> 1 },
  ]
  // Expected high LED bits are the two latched inputs. Keep the pixel count,
  // sync and known-state checks of the untouched template.
  for (let i = 0; i < 3; i++)
    p.checks[i].expected = '0x' + ((mode << 6) | i).toString(16).padStart(2, '0')
  return p
}
