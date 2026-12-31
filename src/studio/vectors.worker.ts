import { runSuite, type VectorSuite } from './vectors.ts'
import type { Draft } from './project.ts'
import { stopHDL } from '../simulator/icarus.ts'
self.onmessage = async ({ data }: MessageEvent<{ project: Draft; suite: VectorSuite }>) => {
  try {
    await runSuite(data.project, data.suite, (row) => self.postMessage({ row }))
    self.postMessage({ done: true })
  } catch (error) {
    self.postMessage({ error: String(error instanceof Error ? error.message : error) })
  } finally {
    stopHDL()
  }
}
