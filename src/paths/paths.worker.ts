import { analyzePaths } from './engine.ts'
import type { Sources } from '../synthesis/netlist.ts'
export type Request = { sources: Sources; top: string; zh: boolean }
self.onmessage = async ({ data: { sources, top, zh } }: MessageEvent<Request>) => {
  try {
    self.postMessage({ report: await analyzePaths(sources, top, (a, b) => (zh ? a : b)) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
