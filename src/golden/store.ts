import { MAX_FILE_SIZE, type Trace } from '../vcd.ts'

export type GoldenCapture = { id: string; name: string; trace: Trace }
export type Current = { name: string; vcd: Blob; trace: Trace }
export type Golden = {
  id: string
  name: string
  note: string
  saved: number
  size: number
  timescale: string
  end: number
  signals: number
}

export const maxGoldens = 4
export const maxBytes = MAX_FILE_SIZE
export const nameLimit = 48
export const noteLimit = 160
type Problem = 'title' | 'note' | 'duplicate' | 'limit' | 'missing' | 'read' | 'timeout' | 'storage'
export class GoldenError extends Error {
  readonly problem: Problem
  constructor(problem: Problem) {
    super(problem)
    this.problem = problem
  }
}

export function prepareGolden(current: Current, name: string, note = ''): Golden {
  name = name.trim()
  note = note.trim()
  if (!name || name.length > nameLimit) throw new GoldenError('title')
  if (note.length > noteLimit) throw new GoldenError('note')
  if (!current.vcd.size || !current.trace.signals.length) throw new GoldenError('read')
  if (current.vcd.size > maxBytes) throw new GoldenError('limit')
  return {
    id: crypto.randomUUID(),
    name,
    note,
    saved: Date.now(),
    size: current.vcd.size,
    timescale: current.trace.timescale,
    end: current.trace.end,
    signals: current.trace.signals.length,
  }
}

export const usedBytes = (items: Golden[]) => items.reduce((n, item) => n + item.size, 0)
export function reserve(items: Golden[], next: Golden) {
  if (items.some((item) => item.name === next.name)) throw new GoldenError('duplicate')
  if (items.length >= maxGoldens || usedBytes(items) + next.size > maxBytes)
    throw new GoldenError('limit')
  return [next, ...items]
}
export function mismatch(golden: Golden, trace: Trace) {
  if (golden.timescale !== trace.timescale) return 'scale'
  if (golden.end !== trace.end) return 'end'
}

type Action =
  | { kind: 'list' }
  | { kind: 'read' | 'delete'; id: string }
  | { kind: 'save'; entry: Golden; blob: Blob }
  | { kind: 'clear' }
type Result = { items: Golden[]; blob?: Blob }

// One compact catalog per project. A listing touches only metadata. Mutations
// update the catalog and the VCD store atomically, including across open tabs.
function transaction(projectId: string, action: Action): Promise<Result> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('waveboard-golden-v1', 1)
    let blocked = false
    open.onblocked = () => {
      blocked = true
      reject(new GoldenError('storage'))
    }
    open.onupgradeneeded = () => {
      open.result.createObjectStore('catalog')
      open.result.createObjectStore('vcd')
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (blocked) {
        db.close()
        return
      }
      db.onversionchange = () => db.close()
      try {
        const readonly = action.kind === 'list' || action.kind === 'read'
        const tx = db.transaction(
          action.kind === 'list' ? ['catalog'] : ['catalog', 'vcd'],
          readonly ? 'readonly' : 'readwrite',
        )
        const catalog = tx.objectStore('catalog')
        let result: Result = { items: [] }
        let reason: unknown
        tx.oncomplete = () => {
          db.close()
          resolve(result)
        }
        tx.onabort = () => {
          db.close()
          reject(reason ?? tx.error ?? new GoldenError('storage'))
        }
        const query = catalog.get(projectId)
        query.onsuccess = () => {
          try {
            const items: Golden[] = query.result ?? []
            result = { items }
            if (action.kind === 'list') return
            const blobs = tx.objectStore('vcd')
            const key = (id: string) => [projectId, id]
            if (action.kind === 'read') {
              const entry = items.find((item) => item.id === action.id)
              if (!entry) throw new GoldenError('missing')
              const get = blobs.get(key(entry.id))
              get.onsuccess = () => {
                const blob: unknown = get.result
                if (blob instanceof Blob && blob.size === entry.size && blob.size <= maxBytes)
                  result.blob = blob
                else {
                  reason = new GoldenError('read')
                  tx.abort()
                }
              }
              return
            }
            if (action.kind === 'save') {
              result.items = reserve(items, action.entry)
              blobs.add(action.blob, key(action.entry.id))
            } else {
              result.items = action.kind === 'clear' ? [] : items.filter((item) => item.id !== action.id)
              for (const item of items) if (!result.items.includes(item)) blobs.delete(key(item.id))
            }
            if (result.items.length) catalog.put(result.items, projectId)
            else catalog.delete(projectId)
          } catch (error) {
            reason = error
            tx.abort()
          }
        }
      } catch (error) {
        db.close()
        reject(error)
      }
    }
  })
}

export async function listGoldens(projectId: string) {
  return (await transaction(projectId, { kind: 'list' })).items
}
export async function saveGolden(projectId: string, current: Current, name: string, note = '') {
  const entry = prepareGolden(current, name, note)
  // Preserve the exact bytes. A File imported by the user becomes a plain Blob.
  const blob = current.vcd.slice(0, current.vcd.size, 'text/plain')
  return (await transaction(projectId, { kind: 'save', entry, blob })).items
}
export async function loadGolden(projectId: string, id: string) {
  const result = await transaction(projectId, { kind: 'read', id })
  if (!result.blob) throw new GoldenError('missing')
  return result.blob
}
export async function removeGolden(projectId: string, id: string) {
  return (await transaction(projectId, { kind: 'delete', id })).items
}
export async function clearGoldens(projectId: string): Promise<void> {
  await transaction(projectId, { kind: 'clear' })
}

// As with ordinary saves each catalog update and its VCD are atomic.
// The backup coordinator clears this unpublished ID if staging fails.
export async function restoreGoldens(
  projectId: string,
  entries: { metadata: Omit<Golden, 'id'>; blob: Blob }[],
) {
  if ((await listGoldens(projectId)).length) throw new GoldenError('duplicate')
  let written = false
  try {
    // Prepend oldest first to preserve display order, even for tied dates.
    for (const { metadata, blob } of [...entries].reverse()) {
      if (!blob.size || blob.size !== metadata.size) throw new GoldenError('read')
      const entry = { ...metadata, id: crypto.randomUUID() }
      await transaction(projectId, { kind: 'save', entry, blob })
      written = true
    }
  } catch (error) {
    if (written) await clearGoldens(projectId)
    throw error
  }
}
