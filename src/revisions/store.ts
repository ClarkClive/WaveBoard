import { archive, type Project } from '../studio/project.ts'

export const maxSnapshots = 20
export const maxSnapshotBytes = 16 * 1024 * 1024
export const maxTitle = 64
export type Snapshot = {
  projectId: string
  id: string
  title: string
  saved: number
  size: number
  files: number
}

export type Problem = 'name' | 'duplicate' | 'limit' | 'missing' | 'archive' | 'storage'
export class SnapshotError extends Error {
  readonly problem: Problem
  constructor(problem: Problem) {
    super(problem)
    this.problem = problem
  }
}

// Only the compressed project ZIP is stored. No VCD, project id or browser history
// is embedded in a downloaded archive.
export function prepareSnapshot(project: Project, title: string) {
  const { id: projectId, ...draft } = project
  const name = title.trim()
  if (!name || name.length > maxTitle) throw new SnapshotError('name')
  let bytes: Uint8Array
  try {
    bytes = archive(draft)
  } catch {
    throw new SnapshotError('archive')
  }
  const snapshot: Snapshot = {
    projectId,
    id: crypto.randomUUID(),
    title: name,
    saved: Date.now(),
    size: bytes.byteLength,
    files: draft.files.length,
  }
  return { snapshot, bytes }
}

export function checkCapacity(current: Snapshot[], next: Snapshot) {
  if (current.some((s) => s.title === next.title)) throw new SnapshotError('duplicate')
  if (
    current.length >= maxSnapshots ||
    current.reduce((total, item) => total + item.size, next.size) > maxSnapshotBytes
  )
    throw new SnapshotError('limit')
}

// The catalog and ZIP share a transaction, so two tabs cannot race the limit.
// Listing metadata never fetches the ZIPs. Every connection closes after one operation.
function transaction<T>(
  mode: IDBTransactionMode,
  start: (
    catalog: IDBObjectStore,
    files: IDBObjectStore,
    done: (value: T) => void,
    fail: (err: SnapshotError) => void,
  ) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open('waveboard-revisions-v1', 1)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new SnapshotError('storage'))
    }
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('catalog', { keyPath: ['projectId', 'id'] }).createIndex(
        'project',
        'projectId',
      )
      db.createObjectStore('files')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) {
        db.close()
        return
      }
      db.onversionchange = () => db.close()
      let result: T, failure: unknown
      try {
        const tx = db.transaction(['catalog', 'files'], mode)
        tx.oncomplete = () => {
          db.close()
          resolve(result)
        }
        tx.onabort = () => {
          db.close()
          reject(failure ?? tx.error ?? new SnapshotError('storage'))
        }
        start(
          tx.objectStore('catalog'),
          tx.objectStore('files'),
          (value) => {
            result = value
          },
          (err) => {
            failure = err
            tx.abort()
          },
        )
      } catch (error) {
        db.close()
        reject(error)
      }
    }
  })
}

export function listSnapshots(projectId: string): Promise<Snapshot[]> {
  return transaction('readonly', (catalog, _files, done) => {
    const query = catalog.index('project').getAll(projectId)
    query.onsuccess = () => done(query.result.sort((a: Snapshot, b: Snapshot) => b.saved - a.saved))
  })
}

export async function saveSnapshot(project: Project, title: string): Promise<Snapshot> {
  const { snapshot, bytes } = prepareSnapshot(project, title)
  return transaction('readwrite', (catalog, files, done, fail) => {
    const query = catalog.index('project').getAll(snapshot.projectId)
    query.onsuccess = () => {
      try {
        checkCapacity(query.result, snapshot)
        catalog.add(snapshot)
        files.add(bytes, [snapshot.projectId, snapshot.id])
        done(snapshot)
      } catch (error) {
        fail(error instanceof SnapshotError ? error : new SnapshotError('storage'))
      }
    }
  })
}

export function readSnapshot(projectId: string, id: string): Promise<Uint8Array> {
  return transaction('readonly', (_catalog, files, done, fail) => {
    const req = files.get([projectId, id])
    req.onsuccess = () => {
      if (req.result instanceof Uint8Array) done(req.result)
      else fail(new SnapshotError('missing'))
    }
  })
}

export function deleteSnapshot(projectId: string, id: string): Promise<void> {
  return transaction('readwrite', (catalog, files, done) => {
    catalog.delete([projectId, id])
    files.delete([projectId, id])
    done()
  })
}

export function clearSnapshots(projectId: string): Promise<void> {
  return transaction('readwrite', (catalog, files, done) => {
    const req = catalog.index('project').getAllKeys(projectId)
    req.onsuccess = () => {
      for (const key of req.result) {
        catalog.delete(key)
        files.delete(key)
      }
      done()
    }
  })
}

// The caller has validated and re-encoded all records. A restore never
// appends to a live catalog. Stage all snapshots under a new project ID.
export function restoreSnapshots(
  projectId: string,
  entries: { title: string; saved: number; bytes: Uint8Array; files: number }[],
) {
  return transaction<void>('readwrite', (catalog, files, done, fail) => {
    const query = catalog.index('project').count(projectId)
    query.onsuccess = () => {
      if (query.result) return fail(new SnapshotError('duplicate'))
      const seen: Snapshot[] = []
      try {
        for (const { title, saved, bytes, files: count } of entries) {
          if (!title.trim() || title.length > maxTitle) throw new SnapshotError('name')
          const record: Snapshot = {
            projectId,
            id: crypto.randomUUID(),
            title: title.trim(),
            saved,
            files: count,
            size: bytes.byteLength,
          }
          checkCapacity(seen, record)
          seen.push(record)
          catalog.add(record)
          files.add(bytes, [projectId, record.id])
        }
        done()
      } catch (e) {
        fail(e instanceof SnapshotError ? e : new SnapshotError('storage'))
      }
    }
  })
}
