import { listGoldens, loadGolden, restoreGoldens, clearGoldens } from '../golden/store.ts'
import { listSnapshots, readSnapshot, restoreSnapshots, clearSnapshots } from '../revisions/store.ts'
import {
  createProject,
  saveProject,
  storedProject,
  ProjectConflict,
  type Project,
} from '../studio/project.ts'
import { BackupError, type Payload, type Verified } from './format.ts'

export async function catalog(id: string) {
  const [snapshots, baselines] = await Promise.all([listSnapshots(id), listGoldens(id)])
  return { snapshots, baselines }
}
export type Catalog = Awaited<ReturnType<typeof catalog>>
export async function collect(current: Project, selected: Catalog): Promise<Payload> {
  const snapshots: Payload['snapshots'] = [],
    baselines: Payload['baselines'] = []
  try {
    for (const s of selected.snapshots) {
      const bytes = await readSnapshot(current.id, s.id)
      if (bytes.length !== s.size) throw new BackupError('changed')
      snapshots.push({ title: s.title, saved: s.saved, bytes })
    }
    for (const b of selected.baselines) {
      const blob = await loadGolden(current.id, b.id)
      if (blob.size !== b.size) throw new BackupError('changed')
      baselines.push({ name: b.name, note: b.note, saved: b.saved, blob })
    }
    // Both catalogs are immutable by ID. Catch deletions or additions in
    // another window during the download, rather than exporting a partial set.
    if (JSON.stringify(await catalog(current.id)) !== JSON.stringify(selected))
      throw new BackupError('changed')
    return { current, snapshots, baselines }
  } catch {
    throw new BackupError('changed')
  }
}

const persistence = {
  save: saveProject,
  existing: storedProject,
  snapshots: restoreSnapshots,
  baselines: restoreGoldens,
  discardSnapshots: clearSnapshots,
  discardBaselines: clearGoldens,
}

export function copyName(name: string, suffix: string, projects: Pick<Project, 'name'>[]) {
  const names = new Set(projects.map((p) => p.name))
  for (let n = 1; ; n++) {
    const end = ' · ' + suffix + (n === 1 ? '' : ' (' + n + ')')
    // Leave room for a suffix without splitting a surrogate pair.
    const head = (name.trim() || 'WaveBoard').slice(0, 72 - end.length).replace(/[\uD800-\uDBFF]$/, '')
    if (!names.has(head + end)) return head + end
  }
}

// IndexedDB cannot transact across WaveBoard's three databases. Commit
// the two private catalogs first, then publish the project in the final
// transaction. Before publication the new ID is invisible to project lists.
export async function restoreCopy(
  current: Project,
  source: Verified,
  name: string,
  signal: AbortSignal,
  db = persistence,
) {
  const target = createProject({ ...source.current, name })
  let snapshots = false,
    baselines = false
  try {
    signal.throwIfAborted()
    if (target.id === current.id || (await db.existing(target.id))) throw new BackupError('storage')
    await db.save(current)
    signal.throwIfAborted()
    if (source.snapshots.length) {
      await db.snapshots(target.id, source.snapshots)
      snapshots = true
    }
    signal.throwIfAborted()
    if (source.baselines.length) {
      await db.baselines(target.id, source.baselines)
      baselines = true
    }
    signal.throwIfAborted()
    await db.save(target)
    return target
  } catch (error) {
    const rollback = await Promise.allSettled([
      snapshots && db.discardSnapshots(target.id),
      baselines && db.discardBaselines(target.id),
    ])
    if (rollback.some((task) => task.status === 'rejected')) throw new BackupError('cleanup')
    if (error instanceof ProjectConflict) throw new BackupError('conflict')
    throw new BackupError('storage')
  }
}
