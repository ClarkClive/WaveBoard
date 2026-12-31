import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activity,
  activityReader,
  binCount,
  dragView,
  keyAction,
  pointerTick,
} from '../src/analysis/overview.ts'
import { parseVCD, type Signal } from '../src/vcd.ts'

function row(...times: number[]): Signal {
  return {
    id: 'a',
    path: 'a',
    name: 'a',
    width: 1,
    changes: times.map((time, i) => ({ time, value: String(i % 2) })),
  }
}

test('140 bins count transitions per displayed channel, excluding initial assignments', () => {
  const a = row(0, 1, 2, 3, 278, 280, 281)
  const result = activity([a, { ...a, id: 'alias' }, row(2, 3)], 280)
  assert.equal(result.bins.length, 140)
  assert.equal(result.total, 11)
  assert.equal(result.bins[0], 2)
  assert.equal(result.bins[1], 5)
  assert.equal(result.bins.at(-1), 4)
  assert.equal(result.peak, 5)
})

test('an integer boundary belongs to the right-hand bin and the final tick is included', () => {
  const result = activity([row(0, 1, 2, 3, 4)], 4)
  assert.deepEqual(
    result.bins.flatMap((n, i) => (n ? [i] : [])),
    [35, 70, 105, 139],
  )
  assert.equal(result.total, 4)
  assert.equal(activity([row(0, 1)], 1).bins.at(-1), 1)
  assert.equal(activity([row(0)], 0).total, 0)
  assert.equal(activity([], 42).peak, 0)
})

test('non-integral bin edges and long VCD timelines are exact', () => {
  for (const end of [141, 1003, Number.MAX_SAFE_INTEGER]) {
    const times = Array.from({ length: 300 }, (_, i) => Math.floor(end * ((i + 1) / 300)))
    const unique = [...new Set(times)].filter((n) => n > 0)
    const reference = Array<number>(binCount).fill(0)
    for (const tick of unique) reference[Math.min(139, Number((BigInt(tick) * 140n) / BigInt(end)))]++
    assert.deepEqual(activity([row(0, ...unique)], end).bins, reference)
  }
})

test('VCD delta cycles coalesce, and X/Z and vector transitions count once', () => {
  const trace = parseVCD(
    '$scope module tb $end $var wire 4 ! data $end $upscope $end $enddefinitions $end #0 b0000 ! #4 b1111 ! b0000 ! #6 bxxxx ! #7 bzzzz ! #9 b0000 !',
  )
  assert.equal(activity(trace.signals, trace.end).total, 3)
})

test('rebuilding the display list reuses counts until duration or signal data changes', () => {
  const calculate = activityReader(),
    a = row(0, 10, 15)
  const first = calculate([a], 15)
  assert.equal(calculate([{ ...a }], 15), first)
  assert.equal(calculate([a], 10).total, 1)
  assert.equal(calculate([row(0, 7, 8)], 10).total, 2)
  assert.equal(calculate([], 10).total, 0)
})

test('pointer positions clamp, and either drag direction places the cursor inside the new view', () => {
  assert.equal(pointerTick(12, 20, 100, 1000), 0)
  assert.equal(pointerTick(70, 20, 100, 1000), 500)
  assert.equal(pointerTick(220, 20, 100, 1000), 1000)
  assert.equal(pointerTick(12, 12, 0, 100), 0)
  assert.deepEqual(dragView(84, 23, 100), { view: { start: 23, span: 61 }, cursor: 53 })
  assert.deepEqual(dragView(23, 84, 100), dragView(84, 23, 100))
  assert.deepEqual(dragView(-3, 123, 100), { view: { start: 0, span: 100 }, cursor: 50 })
  assert.equal(dragView(9, 9, 100), undefined)
})

test('keyboard seeking and zooming stay bounded at both trace ends', () => {
  assert.deepEqual(keyAction('ArrowLeft', 0, 20, 100), { cursor: 0 })
  assert.deepEqual(keyAction('PageUp', 98, 20, 100), { cursor: 100 })
  assert.deepEqual(keyAction('PageDown', 90, 20, 100), { cursor: 80 })
  assert.deepEqual(keyAction('+', 90, 100, 100), { cursor: 90, view: { start: 50, span: 50 } })
  assert.deepEqual(keyAction('-', 2, 25, 100), { cursor: 2, view: { start: 0, span: 50 } })
  assert.deepEqual(keyAction('0', 44, 4, 100), { cursor: 44, view: { start: 0, span: 100 } })
  assert.equal(keyAction('a', 0, 30, 100), undefined)
})
