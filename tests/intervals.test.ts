import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overlayOf } from '../src/analysis/intervals.ts'
import type { Signal, Trace } from '../src/vcd.ts'

function signal(path: string, values: string[], id = path): Signal {
  return {
    name: path,
    width: 1,
    id,
    path,
    changes: values.flatMap((value, time) => (value ? [{ value, time }] : [])),
  }
}
function trace(...signals: Signal[]): Trace {
  return { signals, end: 10, times: [], timescale: '1ns' }
}

test('A/B overlay merges continuous divergence, respects unknowns and includes a last-tick change', () => {
  const a = signal('top.a', ['', '0', 'x', '0', '1', 'z'])
  const b = signal('top.a', ['x', '0', 'z', '1', '0', 'z'])
  b.changes.push({ time: 10, value: '0' })
  const result = overlayOf(trace(a), trace(b), [b])
  assert.deepEqual(result.matches.get(a.id)?.ranges, [
    { start: 2, stop: 5 },
    { start: 10, stop: Infinity },
  ])
  assert.deepEqual(result.edges, [2, 10])
  assert.equal(result.count, 2)
})

test('only unambiguous identical declarations are compared, and a shared edge is one jump target', () => {
  const first = ['top.one', 'top.two', 'top.bus', 'top.ambiguous'].map((id) => signal(id, ['0']))
  const second = first.map((s) => signal(s.path, ['1']))
  first[2].range = [0, 0]
  const ambiguous = signal('top.ambiguous', ['1'], 'top.ambiguous#2')
  const a = trace(...first, ambiguous),
    b = trace(...second)
  const result = overlayOf(a, b, b.signals)
  assert.deepEqual(result.skipped, ['top.bus', 'top.ambiguous'])
  assert.deepEqual(result.edges, [0])
  assert.equal(result.count, 2)
  assert.equal(overlayOf({ ...a, timescale: '10ps' }, b, b.signals).error, 'scale')
  assert.equal(overlayOf({ ...a, end: 9 }, b, b.signals).error, 'end')
})

test('no partial overlay is returned if dense alternating traces exceed the interval budget', () => {
  const a = signal('a', ['0']),
    b = signal(
      'a',
      Array.from({ length: 40002 }, (_, i) => String(i % 2)),
    )
  const result = overlayOf({ ...trace(a), end: 40002 }, { ...trace(b), end: 40002 }, [b])
  assert.equal(result.error, 'limit')
  assert.equal(result.matches.size, 0)
})
