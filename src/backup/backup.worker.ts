import { collect, type Catalog } from './catalog.ts'
import { BackupError, backupLimit, inspectBackup, makeBackup } from './format.ts'
import type { Project } from '../studio/project.ts'

export type Task = { kind: 'pack'; current: Project; selected: Catalog } | { kind: 'verify'; file: File }
self.onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    if (data.kind === 'pack') {
      const archive = await makeBackup(await collect(data.current, data.selected))
      self.postMessage({ archive }, { transfer: [archive.buffer] })
    } else {
      if (!data.file.size || data.file.size > backupLimit) throw new BackupError('size')
      const verified = await inspectBackup(new Uint8Array(await data.file.arrayBuffer()))
      self.postMessage({ verified }, { transfer: verified.snapshots.map((s) => s.bytes.buffer) })
    }
  } catch (error) {
    self.postMessage({ issue: error instanceof BackupError ? error.message : 'format' })
  }
}
