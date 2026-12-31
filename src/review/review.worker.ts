import { inspectBundle, makeBundle, bundleMax, type RunInfo } from './bundle.ts'
import type { Draft } from '../studio/project.ts'
type Task =
  | { kind: 'inspect'; file: File }
  | { kind: 'pack'; project: Draft; blob: Blob; info: RunInfo; en: boolean }
self.onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    if (data.kind === 'pack') {
      const archive = await makeBundle(
        data.project,
        new Uint8Array(await data.blob.arrayBuffer()),
        data.info,
        data.en,
      )
      self.postMessage({ archive })
    } else {
      if (data.file.size > bundleMax) throw Error('Review ZIP exceeds 44 MiB')
      const { project, sourceHash, info, checks, trace } = await inspectBundle(
        new Uint8Array(await data.file.arrayBuffer()),
      )
      self.postMessage({
        inspection: {
          project,
          sourceHash,
          time: info.time,
          count: checks.length,
          passed: checks.filter((c) => c.passed).length,
          end: trace.end,
          unit: trace.timescale,
        },
      })
    }
  } catch (e) {
    self.postMessage({ error: String(e instanceof Error ? e.message : e) })
  }
}
