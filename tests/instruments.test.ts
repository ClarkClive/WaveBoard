import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type Signal, type Trace } from '../src/vcd.ts'
import { scan, candidates, transitions, strip } from '../src/studio/instruments.ts'

const pin: Signal = {
  name: 'data',
  id: 'tb.data',
  path: 'tb.data',
  width: 1,
  changes: [
    { time: 1, value: '0' },
    { time: 4, value: '1' },
    { time: 5, value: '0' },
    { time: 12, value: 'x' },
  ],
}
const trace: Trace = {
  times: [1, 4, 5, 12, 16],
  end: 16,
  timescale: '1ns',
  signals: [
    pin,
    { ...pin, id: 'tb.dut.data', path: 'tb.dut.data' },
    { ...pin, name: 'metadata', id: 'tb.metadata', path: 'tb.metadata' },
  ],
}
test('bare identifiers are ambiguous across scopes and full paths stay exact', () => {
  assert.equal(candidates(trace, ' data ').length, 2)
  assert.deepEqual(candidates(trace, 'tb.data'), [pin])
  assert.equal(candidates(trace, 'Data').length, 0)
  assert.equal(scan(trace, 'DATA')[0], pin)
  assert.equal(scan(trace, 'data').length, 3)
  assert.equal(candidates(trace, '').length, 0)
})
test('strictly previous and next changes never get stuck at the same timestamp', () => {
  assert.deepEqual(transitions(pin, 4), { prev: 1, next: 5 })
  assert.deepEqual(transitions(pin, 0), { prev: undefined, next: 1 })
  assert.deepEqual(transitions(pin, 7), { prev: 5, next: 12 })
  assert.deepEqual(transitions(pin, 12), { prev: 5, next: undefined })
  assert.deepEqual(transitions({ ...pin, changes: [] }, 100), { prev: undefined, next: undefined })
})
test('compact overview retains subpixel pulses and explicit unknowns in the appropriate bins', () => {
  assert.deepEqual(strip(pin, 16, 4), [3, 3, 0, 4])
  assert.deepEqual(strip({ ...pin, changes: [] }, 16, 4), [4, 4, 4, 4])
})
