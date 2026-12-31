import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createProject, unpack } from '../src/studio/project.ts'
import { labs } from '../src/labs/index.ts'
import {
  changes,
  contextRows,
  diffLines,
  maxDiffChars,
  maxDiffLines,
  maxVisibleRows,
} from '../src/revisions/diff.ts'
import {
  checkCapacity,
  maxSnapshots,
  maxSnapshotBytes,
  maxTitle,
  prepareSnapshot,
  type Snapshot,
} from '../src/revisions/store.ts'
import { strFromU8, unzipSync } from 'fflate'

const project = () => createProject(labs[0].design)
function diff(a: string, b: string) {
  const out = diffLines(a, b)
  assert.equal(out.limited, false)
  return out
}

test('a snapshot contains the entire editable draft and does not leak the project id', () => {
  const p = project()
  p.suite = { signal: 'tb.led', at: 0, sample: 15, cases: '35,0,0x6A' }
  p.device = 'TEST'
  p.pins = { 'led[0]': 'PIN_10' }
  p.hardwarePeriod = 10.5
  p.clockSignal = 'clk'
  const { snapshot, bytes } = prepareSnapshot(p, '  时钟更新前  ')
  assert.equal(snapshot.projectId, p.id)
  assert.equal(snapshot.title, '时钟更新前')
  assert.equal(snapshot.size, bytes.length)
  assert.equal(snapshot.files, p.files.length)
  assert.ok(!('id' in JSON.parse(strFromU8(unzipSync(bytes)['waveboard.json']))))
  const original = unpack(bytes)
  assert.deepEqual(changes(original, p), [])
  p.files[0].text += '// after'
  p.checks.length = 0
  p.stimulus.length = 0
  assert.deepEqual(unpack(bytes), original)
  const copy = createProject(original)
  assert.notEqual(copy.id, p.id)
  assert.equal(copy.suite?.cases, '35,0,0x6A')
})

test('all built-in labs can be compared with their own compressed snapshots', () => {
  for (const { id, design } of labs) {
    const p = createProject(design)
    const draft = unpack(prepareSnapshot(p, id).bytes)
    assert.deepEqual(changes(draft, p), [], id)
  }
})

test('name, duplicate, archive, count and ZIP byte caps reject writes without eviction', () => {
  const p = project()
  assert.throws(() => prepareSnapshot(p, '   '), { message: 'name' })
  assert.throws(() => prepareSnapshot(p, 'n'.repeat(maxTitle + 1)), { message: 'name' })
  assert.throws(() => prepareSnapshot({ ...p, files: [] }, 'broken'), { message: 'archive' })
  const { snapshot } = prepareSnapshot(p, 'start')
  const list: Snapshot[] = Array.from({ length: maxSnapshots }, (_, i) => ({
    ...snapshot,
    id: String(i),
    title: 'v' + i,
  }))
  assert.throws(() => checkCapacity(list, snapshot), { message: 'limit' })
  assert.equal(list.length, maxSnapshots)
  assert.throws(() => checkCapacity([snapshot], snapshot), { message: 'duplicate' })
  const near = { ...list[0], size: maxSnapshotBytes - snapshot.size }
  assert.doesNotThrow(() => checkCapacity([near], snapshot))
  assert.throws(() => checkCapacity([{ ...near, size: near.size + 1 }], snapshot), { message: 'limit' })
})

test('groups distinguish text, role, order, files, inputs, checks, vector suites and settings', () => {
  const a = project()
  a.pins = { clk: 'PIN_1', 'led[0]': 'PIN_2' }
  const b = structuredClone(a)
  b.active = 'tb.v'
  b.pins = { 'led[0]': 'PIN_2', clk: 'PIN_1' }
  assert.deepEqual(changes(a, b), [])
  assert.equal(changes(a, { ...b, files: b.files.slice().reverse() })[0].type, 'settings')
  b.files[0].role = 'tb'
  b.files.splice(1, 1, { name: 'rom.hex', text: '', role: 'data' })
  b.stimulus[0].value++
  b.checks[0].expected = '0b1010'
  b.suite = { signal: 'tb.led', sample: 55, at: 5, cases: '01,0,0x01' }
  b.hardwarePeriod = 16
  b.clockSignal = 'clk'
  b.pins.clk = 'PIN_20'
  const delta = changes(a, b)
  assert.deepEqual(
    delta.map((d) => [d.name, d.status]),
    [
      ['orbit.v', 'modified'],
      ['tb.v', 'removed'],
      ['rom.hex', 'added'],
      ['stimulus', 'modified'],
      ['checks', 'modified'],
      ['suite', 'added'],
      ['settings', 'modified'],
    ],
  )
  assert.equal(delta[0].oldRole, 'rtl')
  assert.equal(delta[0].newRole, 'tb')
  assert.match(delta.at(-1)!.after, /PIN_20/)
  assert.match(delta.at(-1)!.after, /hardwarePeriod = 16/)
})

test('line edits retain independent line numbers, whitespace, blank lines and final terminators', () => {
  const result = diff('module x;\n  a\n  b\n  c\nendmodule\n', 'module x;\n\n  a\n  B\n  c\nendmodule')
  assert.deepEqual(
    result.rows.map((r) => [r.kind, r.left, r.right]),
    [
      ['same', 1, 1],
      ['add', undefined, 2],
      ['same', 2, 3],
      ['remove', 3, undefined],
      ['add', undefined, 4],
      ['same', 4, 5],
      ['remove', 5, undefined],
      ['add', undefined, 6],
    ],
  )
  assert.equal(result.added, 3)
  assert.equal(result.removed, 2)
  assert.equal(diff('abc\r\n', 'abc\n').removed, 1)
  assert.equal(diff('', '').rows.length, 0)
  assert.equal(diff('', '\n').added, 1)
})

test('repeated lines including trimmed suffixes can reconstruct either side exactly', () => {
  const samples = ['', 'x', 'x\n', 'y\n', '\n', 'a\nb\na\n', 'b\na\na\na\n', 'a\na\na\nb\n', 'x\r\n']
  for (const a of samples)
    for (const b of samples) {
      const { rows, added, removed } = diff(a, b)
      assert.equal(
        rows
          .filter((r) => r.kind !== 'add')
          .map((r) => r.text)
          .join(''),
        a,
      )
      assert.equal(
        rows
          .filter((r) => r.kind !== 'remove')
          .map((r) => r.text)
          .join(''),
        b,
      )
      const reverse = diff(b, a)
      assert.equal(added, reverse.removed)
      assert.equal(removed, reverse.added)
    }
})

test('large edits are bounded, while a small edit in an 8000-line source keeps exact counts', () => {
  assert.equal(diffLines('a'.repeat(maxDiffChars + 1), '').limited, 'size')
  assert.equal(diffLines('\n'.repeat(maxDiffLines + 1), '').limited, 'lines')
  assert.equal(diffLines('a\n'.repeat(1300), 'b\n'.repeat(1300)).limited, 'complexity')
  const prefix = 'wire clk;\n'.repeat(maxDiffLines / 2)
  const suffix = '// tail\n'.repeat(maxDiffLines / 2 - 1)
  const { rows, added, removed } = diff(prefix + 'old\n' + suffix, prefix + 'new\n' + suffix)
  assert.equal(added, 1)
  assert.equal(removed, 1)
  const preview = contextRows(rows)
  assert.equal(preview.truncated, false)
  assert.equal(preview.visible.length, 8)
  const many = contextRows(diff('', '// added\n'.repeat(500)).rows)
  assert.equal(many.truncated, true)
  assert.equal(many.visible.length, maxVisibleRows)
})
