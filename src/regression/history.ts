import { unpack, type Draft } from '../studio/project.ts'
import { seedDraft } from './contract.ts'
import type { Campaign } from './engine.ts'

export type Saved = { report: Campaign; source: Uint8Array }
export function keepRecent(records: Saved[]) {
  const sorted = records.slice().sort((a, b) => b.report.startedAt - a.report.startedAt)
  let bytes = 0
  const utf8 = new TextEncoder()
  return sorted.slice(0, 12).filter((r) => {
    bytes += r.source.byteLength + utf8.encode(JSON.stringify(r.report)).byteLength
    return bytes <= 16 * 1024 * 1024
  })
}

export function replay(saved: Saved, seed: number): Draft {
  const { report, source } = saved
  if (!report.rows.some((row) => row.seed === seed)) throw Error('Seed has not run')
  const draft = seedDraft(unpack(source), report.config, seed)
  draft.name = draft.name.slice(0, 48) + ' · Seed ' + seed
  if (report.mode !== 'project') draft.duration = report.config.cycles * 10 + 6
  return draft
}

// Read, merge and prune within the same transaction, including across tabs.
function transaction(projectId: string, action: 'read' | 'clear' | Saved) {
  return new Promise<Saved[]>((resolve, reject) => {
    const request = indexedDB.open('waveboard-regression-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('campaigns')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('campaigns', action === 'read' ? 'readonly' : 'readwrite')
      const store = tx.objectStore('campaigns')
      let rows: Saved[] = []
      tx.oncomplete = () => {
        db.close()
        resolve(rows)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error ?? Error('Regression history unavailable'))
      }
      if (action === 'clear') {
        store.delete(projectId)
        return
      }
      const read = store.get(projectId)
      read.onsuccess = () => {
        rows = read.result ?? []
        if (action === 'read') return
        rows = keepRecent([action, ...rows.filter((row) => row.report.id !== action.report.id)])
        store.put(rows, projectId)
      }
    }
  })
}
export const listCampaigns = (projectId: string) => transaction(projectId, 'read')
export const saveCampaign = (projectId: string, record: Saved) => transaction(projectId, record)
export async function clearCampaigns(projectId: string): Promise<void> {
  await transaction(projectId, 'clear')
}
