import { strToU8, unzipSync, zipSync } from 'fflate'
import {
  archive,
  unpack,
  generated,
  validName,
  MAX_ARCHIVE_BYTES,
  MAX_PROJECT_BYTES,
  type Draft,
} from '../studio/project.ts'
import { maxSnapshotBytes, maxSnapshots, maxTitle } from '../revisions/store.ts'
import { maxBytes, maxGoldens, nameLimit, noteLimit, type Golden } from '../golden/store.ts'
import { groupBuses, parseVCD } from '../vcd.ts'

// The outer ZIP is deliberately uncompressed. Its members can be rescued
// individually with a normal ZIP reader, without executing any program.
const version = 'waveboard/backup/1'
const configLimit = 4 * 1024 * 1024
const manifestLimit = 32 * 1024
const payloadLimit = MAX_ARCHIVE_BYTES + maxSnapshotBytes + maxBytes
export const backupLimit = payloadLimit + 128 * 1024

export type Issue =
  | 'size'
  | 'format'
  | 'version'
  | 'digest'
  | 'draft'
  | 'wave'
  | 'storage'
  | 'conflict'
  | 'timeout'
  | 'changed'
  | 'cleanup'
export class BackupError extends Error {
  constructor(issue: Issue) {
    super(issue)
    this.name = 'BackupError'
  }
}
function check(value: unknown, issue: Issue = 'format'): asserts value {
  if (!value) throw new BackupError(issue)
}
type Integrity = { size: number; sha256: string }
type Stamp = { saved: number }
type SnapshotInfo = Stamp & { title: string }
type BaselineInfo = Stamp & { name: string; note: string }
type Manifest = {
  format: typeof version
  created: number
  current: Integrity
  snapshots: (SnapshotInfo & Integrity)[]
  baselines: (BaselineInfo & Integrity)[]
}
export type Payload = {
  current: Draft
  snapshots: (SnapshotInfo & { bytes: Uint8Array })[]
  baselines: (BaselineInfo & { blob: Blob })[]
}
export type Verified = {
  created: number
  hash: string
  current: Draft
  snapshots: (SnapshotInfo & { bytes: Uint8Array; files: number })[]
  baselines: { metadata: Omit<Golden, 'id'>; blob: Blob }[]
}
const revision = (i: number) => `snapshots/${i + 1}.zip`
const baseline = (i: number) => `baselines/${i + 1}.vcd`
const paths = new Map<string, number>([
  ['manifest.json', manifestLimit],
  ['manifest.sha256', 64],
  ['current.zip', MAX_ARCHIVE_BYTES],
])
for (let i = 0; i < maxSnapshots; i++) paths.set(revision(i), MAX_ARCHIVE_BYTES)
for (let i = 0; i < maxGoldens; i++) paths.set(baseline(i), maxBytes)

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
async function digest(data: Uint8Array) {
  const buffer =
    data.buffer instanceof ArrayBuffer &&
    data.byteOffset === 0 &&
    data.byteLength === data.buffer.byteLength
      ? data.buffer
      : Uint8Array.from(data).buffer
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
const same = (a: unknown, b: unknown, depth = 0): boolean => {
  if (a === b) return true
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    depth > 6 ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false
  const entries = Object.entries(a)
  return (
    entries.length === Object.keys(b).length &&
    entries.every(
      ([k, v]) => Object.hasOwn(b, k) && same(v, (b as Record<string, unknown>)[k], depth + 1),
    )
  )
}
const int = (n: number, max: number) => Number.isSafeInteger(n) && n > 0 && n <= max
const time = (n: number) => int(n, 8640000000000000)
const label = (s: string, max: number) =>
  typeof s === 'string' && s.length > 0 && s.length <= max && s.trim() === s
function fields(value: unknown, keys: string[]) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
  )
}
function validate(m: Manifest) {
  check(m?.format === version, 'version')
  fields(m, ['format', 'created', 'current', 'snapshots', 'baselines'])
  check(time(m.created))
  check(Array.isArray(m.snapshots) && Array.isArray(m.baselines))
  check(m.snapshots.length <= maxSnapshots && m.baselines.length <= maxGoldens, 'size')
  const record = (r: Integrity, max: number, ...extra: string[]) => {
    fields(r, ['size', 'sha256', ...extra])
    check(int(r.size, max), 'size')
    check(typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.sha256))
  }
  record(m.current, MAX_ARCHIVE_BYTES)
  const titles = new Set<string>(),
    names = new Set<string>()
  let zipBytes = 0,
    vcdBytes = 0
  for (const s of m.snapshots) {
    record(s, MAX_ARCHIVE_BYTES, 'saved', 'title')
    check(time(s.saved) && label(s.title, maxTitle) && !titles.has(s.title))
    titles.add(s.title)
    check((zipBytes += s.size) <= maxSnapshotBytes, 'size')
  }
  for (const b of m.baselines) {
    record(b, maxBytes, 'saved', 'name', 'note')
    check(time(b.saved) && label(b.name, nameLimit) && !names.has(b.name))
    check(typeof b.note === 'string' && b.note.length <= noteLimit && b.note === b.note.trim())
    names.add(b.name)
    check((vcdBytes += b.size) <= maxBytes, 'size')
  }
}

// Ordinary ZIP import accepts arbitrary HDL folders and fills in missing
// settings. Backups promise fidelity. Require the actual v2 schema and reject
// any field the ordinary reader would silently normalize or drop.
function design(bytes: Uint8Array) {
  try {
    check(int(bytes.length, MAX_ARCHIVE_BYTES), 'size')
    let total = 0
    const seen = new Map<string, number>()
    const files = unzipSync(bytes, {
      filter: (e) => {
        check(!seen.has(e.name) && seen.size < 66)
        check(e.compression === 8 || (e.compression === 0 && e.size === e.originalSize))
        check(Number.isSafeInteger(e.originalSize) && e.originalSize >= 0)
        if (e.name === 'waveboard.json') check(e.originalSize <= configLimit)
        else if (e.name === generated) check(e.originalSize <= 256 * 1024)
        else
          check(
            validName(e.name) &&
              !e.name.startsWith('__MACOSX/') &&
              (total += e.originalSize) <= MAX_PROJECT_BYTES,
          )
        seen.set(e.name, e.originalSize)
        return true
      },
    })
    check(seen.has('waveboard.json') && [...seen].every(([k, n]) => files[k].length === n))
    const data = JSON.parse(decoder.decode(files['waveboard.json']))
    check(data?.version === 2, 'version')
    const project = unpack(bytes)
    // "No SDC" in Hardware is represented by an explicit empty selection.
    // Standard ZIP import treats it as absent, but a backup keeps the setting.
    if (data.clockSignal === '') project.clockSignal = ''
    const { files: sources, ...settings } = project
    for (const e of project.stimulus) fields(e, ['time', 'port', 'value'])
    for (const c of project.checks) fields(c, ['signal', 'kind', 'at', 'until', 'expected'])
    const roles = Object.fromEntries(sources.map((f) => [f.name, f.role]))
    check(same(data, { ...settings, version: 2, roles }))
    // A pasted UTF-8 BOM on the first editor line belongs to the draft.
    // The regular ZIP reader strips it. Restore it before rechecking limits.
    for (const f of sources) {
      const text = decoder.decode(files[f.name])
      check(f.text === text || (text.startsWith('\ufeff') && f.text === text.slice(1)))
      f.text = text
    }
    // Store only a freshly serialized project, never foreign ZIP headers,
    // attributes, paths or generated content.
    const clean = archive(project)
    const checked = unzipSync(clean)
    check(Object.keys(checked).length === seen.size)
    if (seen.has(generated))
      check(decoder.decode(files[generated]) === decoder.decode(checked[generated]))
    return { project, bytes: clean }
  } catch (error) {
    if (error instanceof BackupError && error.message === 'version') throw error
    throw new BackupError('draft')
  }
}
function measure(bytes: Uint8Array) {
  try {
    const trace = parseVCD(new TextDecoder().decode(bytes))
    check(trace.signals.length, 'wave')
    return {
      end: trace.end,
      timescale: trace.timescale,
      signals: trace.signals.length + groupBuses(trace.signals).length,
    }
  } catch {
    throw new BackupError('wave')
  }
}

export async function makeBackup(data: Payload): Promise<Uint8Array> {
  const parts: Record<string, Uint8Array> = {}
  const add = async (path: string, value: Uint8Array): Promise<Integrity> => {
    parts[path] = value
    return { size: value.length, sha256: await digest(value) }
  }
  let current: Uint8Array
  try {
    current = archive(data.current)
    const draft = { ...data.current }
    if ('id' in draft) delete draft.id
    check(same(JSON.parse(JSON.stringify(draft)), design(current).project), 'draft')
  } catch {
    throw new BackupError('draft')
  }
  const m: Manifest = {
    format: version,
    created: Date.now(),
    current: await add('current.zip', current),
    snapshots: [],
    baselines: [],
  }
  check(data.snapshots.length <= maxSnapshots && data.baselines.length <= maxGoldens, 'size')
  let total = 0
  for (const [i, { title, saved, bytes }] of data.snapshots.entries()) {
    check((total += bytes.length) <= maxSnapshotBytes, 'size')
    design(bytes)
    m.snapshots.push({ title, saved, ...(await add(revision(i), bytes)) })
  }
  total = 0
  for (const [i, { name, note, saved, blob }] of data.baselines.entries()) {
    check((total += blob.size) <= maxBytes, 'size')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    measure(bytes)
    m.baselines.push({ name, note, saved, ...(await add(baseline(i), bytes)) })
  }
  validate(m)
  const manifest = strToU8(JSON.stringify(m, null, 2))
  check(manifest.length <= manifestLimit, 'size')
  const packed = zipSync(
    { ...parts, 'manifest.json': manifest, 'manifest.sha256': strToU8(await digest(manifest)) },
    { level: 0 },
  )
  check(packed.length <= backupLimit, 'size')
  return packed
}

export async function inspectBackup(data: Uint8Array): Promise<Verified> {
  check(int(data.length, backupLimit), 'size')
  let parts: Record<string, Uint8Array>
  const seen = new Set<string>()
  try {
    let total = 0
    parts = unzipSync(data, {
      filter: (e) => {
        const cap = paths.get(e.name)
        check(cap && !seen.has(e.name) && e.compression === 0 && e.size === e.originalSize)
        check(int(e.size, cap) && (total += e.size) <= backupLimit, 'size')
        seen.add(e.name)
        return true
      },
    })
  } catch (e) {
    throw e instanceof BackupError ? e : new BackupError('format')
  }
  check(seen.has('manifest.json') && seen.has('manifest.sha256'))
  const hash = await digest(parts['manifest.json'])
  check(
    parts['manifest.sha256'].length === 64 &&
      parts['manifest.sha256'].every((b, i) => b === hash.charCodeAt(i)),
    'digest',
  )
  let m: Manifest
  try {
    m = JSON.parse(decoder.decode(parts['manifest.json']))
  } catch {
    throw new BackupError('format')
  }
  validate(m)
  check(seen.size === 3 + m.snapshots.length + m.baselines.length)
  async function read(path: string, record: Integrity) {
    const bytes = parts[path]
    check(bytes && bytes.length === record.size && (await digest(bytes)) === record.sha256, 'digest')
    return bytes
  }
  const current = design(await read('current.zip', m.current)).project
  const out: Verified = { created: m.created, hash, current, snapshots: [], baselines: [] }
  let stored = 0
  for (const [i, s] of m.snapshots.entries()) {
    const { project, bytes } = design(await read(revision(i), s))
    check((stored += bytes.length) <= maxSnapshotBytes, 'size')
    out.snapshots.push({ title: s.title, saved: s.saved, files: project.files.length, bytes })
  }
  for (const [i, b] of m.baselines.entries()) {
    const bytes = await read(baseline(i), b)
    const metadata = { name: b.name, note: b.note, size: b.size, saved: b.saved, ...measure(bytes) }
    out.baselines.push({ metadata, blob: new Blob([Uint8Array.from(bytes)], { type: 'text/plain' }) })
  }
  return out
}
