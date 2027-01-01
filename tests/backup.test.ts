import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { archive, createProject, unpack, ProjectConflict, type Project } from '../src/studio/project.ts'
import { labs } from '../src/labs/index.ts'
import { copyName, restoreCopy } from '../src/backup/catalog.ts'
import { inspectBackup, makeBackup, type Payload } from '../src/backup/format.ts'

const vcd =
  '$timescale 10ps $end\n$var wire 1 ! s $end\n$enddefinitions $end\n#0\nx!\n#14\n1!\n#30\nz!\n'
const saved = 1736160000000
function fixture() {
  const current = createProject(labs[0].design)
  current.pins = { 'led[0]': 'PIN_10' }
  current.clockSignal = 'clk'
  current.hardwarePeriod = 12.5
  current.suite = { at: 0, sample: 10, signal: 'tb.led', cases: '1,0,0x1' }
  const bytes = archive(current)
  current.files[0].text = '// 当前工程 · latest\n' + current.files[0].text
  return {
    current,
    snapshots: [{ bytes, title: '稳定版', saved }],
    baselines: [{ blob: new Blob([vcd]), name: 'Before', note: '原始信号', saved: saved + 1 }],
  }
}

const sum = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const pack = (files: Record<string, Uint8Array>) => zipSync(files, { level: 0 })
// Recalculate both hashes after changing data so the semantic checks, rather
// than a stale checksum, are responsible for each rejection.
function update(
  parts: Record<string, Uint8Array>,
  edit: (manifest: Record<string, unknown>) => void = () => {},
) {
  const manifest = JSON.parse(strFromU8(parts['manifest.json']))
  const fix = (key: string) => ({ size: parts[key].length, sha256: sum(parts[key]) })
  Object.assign(manifest.current, fix('current.zip'))
  Object.assign(manifest.snapshots[0], fix('snapshots/1.zip'))
  Object.assign(manifest.baselines[0], fix('baselines/1.vcd'))
  edit(manifest)
  const bytes = strToU8(JSON.stringify(manifest))
  return pack({ ...parts, 'manifest.json': bytes, 'manifest.sha256': strToU8(sum(bytes)) })
}

test('portable backup preserves live edits, snapshot metadata and exact VCD bytes without project IDs', async () => {
  const data = fixture()
  const file = await makeBackup(data)
  const parts = unzipSync(file)
  assert.deepEqual(Object.keys(parts).sort(), [
    'baselines/1.vcd',
    'current.zip',
    'manifest.json',
    'manifest.sha256',
    'snapshots/1.zip',
  ])
  assert.ok(!strFromU8(parts['manifest.json']).includes(data.current.id))
  const read = await inspectBackup(file)
  const { id, ...draft } = data.current
  assert.ok(id)
  assert.deepEqual(read.current, draft)
  const snap = read.snapshots[0]
  assert.equal(snap.title, '稳定版')
  assert.equal(snap.saved, saved)
  assert.equal(snap.files, draft.files.length)
  assert.doesNotMatch(unpack(snap.bytes).files[0].text, /latest/)
  const b = read.baselines[0]
  assert.deepEqual(b.metadata, {
    name: 'Before',
    note: '原始信号',
    signals: 1,
    timescale: '10ps',
    end: 30,
    size: vcd.length,
    saved: saved + 1,
  })
  assert.equal(await b.blob.text(), vcd)
  assert.equal(read.hash, sum(parts['manifest.json']))
})

test('all shipped templates round-trip with no snapshots or traces required', async () => {
  for (const { design } of labs) {
    const pending = { current: design, snapshots: [], baselines: [] }
    const backup = await inspectBackup(await makeBackup(pending))
    assert.deepEqual(backup.current, design)
    assert.deepEqual(backup.snapshots, [])
    assert.deepEqual(backup.baselines, [])
  }
})

test('explicit No SDC and a pasted BOM survive a full 20-snapshot, four-baseline catalog', async () => {
  const source = fixture()
  source.current.clockSignal = ''
  source.current.files[0].text = '\ufeff' + source.current.files[0].text
  const snapshots = Array.from({ length: 20 }, (_, i) => ({
    ...source.snapshots[0],
    title: 'Version ' + i,
    bytes: archive(source.current),
  }))
  const baselines = Array.from({ length: 4 }, (_, i) => ({
    ...source.baselines[0],
    name: 'Wave ' + i,
  }))
  const result = await inspectBackup(await makeBackup({ ...source, snapshots, baselines }))
  assert.equal(result.current.clockSignal, '')
  assert.equal(result.current.files[0].text, source.current.files[0].text)
  assert.equal(result.snapshots.length, 20)
  assert.equal(result.baselines.length, 4)
  const file = unzipSync(result.snapshots[19].bytes)[source.current.files[0].name]
  assert.deepEqual(file, strToU8(source.current.files[0].text))
})

test('reject modified data, missing entries, unknown paths, ordinary source ZIPs and truncated backups', async () => {
  const source = fixture()
  const file = await makeBackup(source)
  const parts = unzipSync(file)
  for (const key of Object.keys(parts)) {
    const damaged = parts[key].slice()
    damaged[0] ^= 1
    await assert.rejects(inspectBackup(pack({ ...parts, [key]: damaged })), /digest/)
    const missing = { ...parts }
    delete missing[key]
    await assert.rejects(inspectBackup(pack(missing)), /format/)
  }
  await assert.rejects(
    inspectBackup(pack({ ...parts, 'extra.v': strToU8('module extra; endmodule') })),
    /format/,
  )
  await assert.rejects(inspectBackup(archive(source.current)), /format/)
  await assert.rejects(inspectBackup(file.subarray(0, file.length - 1)), /format/)
  await assert.rejects(inspectBackup(new Uint8Array(0)), /size/)
  await assert.rejects(inspectBackup(zipSync(parts, { level: 6 })), /format/)
})

test('never trust a self-consistent hash as proof of a valid project, VCD or manifest schema', async () => {
  const parts = unzipSync(await makeBackup(fixture()))
  await assert.rejects(
    inspectBackup(
      update(parts, (m) => {
        m.format = 'waveboard/backup/2'
      }),
    ),
    /version/,
  )
  await assert.rejects(
    inspectBackup(
      update(parts, (m) => {
        m.id = 'local-id'
      }),
    ),
    /format/,
  )
  await assert.rejects(
    inspectBackup(
      update(parts, (m) => {
        m.created = -1
      }),
    ),
    /format/,
  )
  await assert.rejects(
    inspectBackup(
      update(parts, (m) => {
        m.baselines = Array(5).fill({})
      }),
    ),
    /size/,
  )
  await assert.rejects(
    inspectBackup(update({ ...parts, 'baselines/1.vcd': strToU8('invalid') })),
    /wave/,
  )
  const snapshot = unzipSync(parts['snapshots/1.zip'])
  const manifest = JSON.parse(strFromU8(snapshot['waveboard.json']))
  const modified = (settings: object) =>
    update({
      ...parts,
      'snapshots/1.zip': pack({
        ...snapshot,
        'waveboard.json': strToU8(JSON.stringify({ ...manifest, ...settings })),
      }),
    })
  await assert.rejects(inspectBackup(modified({ version: 3 })), /version/)
  await assert.rejects(inspectBackup(modified({ timeout: 120000 })), /draft/)
  await assert.rejects(inspectBackup(modified({ id: 'unexpected' })), /draft/)
  await assert.rejects(
    inspectBackup(
      update({ ...parts, 'snapshots/1.zip': pack({ ...snapshot, 'other.json': strToU8('{}') }) }),
    ),
    /draft/,
  )
})

test('do not serialize unrepresentable drafts, duplicate records, oversized labels or over-cap catalogs', async () => {
  const valid = fixture()
  const reject = (patch: Partial<Payload>, error: RegExp) =>
    assert.rejects(makeBackup({ ...valid, ...patch }), error)
  await reject({ current: { ...valid.current, active: 'missing.v' } }, /draft/)
  await reject({ snapshots: Array(2).fill(valid.snapshots[0]) }, /format/)
  await reject({ snapshots: [{ ...valid.snapshots[0], title: 'a'.repeat(65) }] }, /format/)
  await reject({ snapshots: Array(21).fill(valid.snapshots[0]) }, /size/)
  await reject({ baselines: Array(2).fill(valid.baselines[0]) }, /format/)
  await reject({ baselines: [{ ...valid.baselines[0], note: 'a'.repeat(161) }] }, /format/)
  await reject({ baselines: Array(5).fill(valid.baselines[0]) }, /size/)
})

function mock(current: Project, fail = '', abort?: AbortController) {
  const log: string[] = []
  const projects = [current]
  return {
    log,
    projects,
    db: {
      existing: async () => undefined,
      save: async (p: Project) => {
        log.push(p === current ? 'save' : 'publish')
        if (p === current && fail === 'conflict') throw new ProjectConflict()
        if (p !== current && fail === 'publish') throw Error()
        if (p !== current) projects.push(p)
      },
      snapshots: async (id: string) => {
        assert.notEqual(id, current.id)
        log.push('snapshots')
        abort?.abort()
      },
      baselines: async (id: string) => {
        assert.notEqual(id, current.id)
        log.push('baselines')
        if (fail === 'baselines') throw Error()
      },
      discardSnapshots: async (id: string) => {
        assert.notEqual(id, current.id)
        log.push('discard snapshots')
      },
      discardBaselines: async (id: string) => {
        assert.notEqual(id, current.id)
        log.push('discard baselines')
      },
    },
  }
}

test('restoring a backup twice creates fresh IDs and names without overwriting the original draft', async () => {
  const { current } = fixture()
  const backup = await inspectBackup(await makeBackup(fixture()))
  const { db, projects, log } = mock(current)
  for (let i = 0; i < 2; i++) {
    const name = copyName(backup.current.name, '恢复', projects)
    await restoreCopy(current, backup, name, new AbortController().signal, db)
  }
  assert.deepEqual(log.slice(0, 4), ['save', 'snapshots', 'baselines', 'publish'])
  assert.equal(new Set(projects.map((p) => p.id)).size, 3)
  assert.equal(new Set(projects.map((p) => p.name)).size, 3)
  assert.ok(projects[2].name.endsWith('(2)'))
  assert.equal(current, projects[0])
  assert.ok(copyName('长'.repeat(72), '恢复', projects).length <= 72)
})

test('conflicts, cancellation, quota failure and partial staging cannot publish half a project', async () => {
  const { current } = fixture()
  const backup = await inspectBackup(await makeBackup(fixture()))
  for (const [failure, expected] of Object.entries({
    conflict: ['save'],
    cancel: ['save', 'snapshots', 'discard snapshots'],
    baselines: ['save', 'snapshots', 'baselines', 'discard snapshots'],
    publish: ['save', 'snapshots', 'baselines', 'publish', 'discard snapshots', 'discard baselines'],
  })) {
    const abort = new AbortController()
    const { db, projects, log } = mock(current, failure, failure === 'cancel' ? abort : undefined)
    await assert.rejects(
      restoreCopy(current, backup, 'copy', abort.signal, db),
      failure === 'conflict' ? /conflict/ : /storage/,
    )
    assert.deepEqual(log, expected)
    assert.deepEqual(projects, [current])
  }
})
