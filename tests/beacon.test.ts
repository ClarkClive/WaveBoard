import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  levels,
  truthTable,
  validCircuit,
  beaconDraft,
  readBeacon,
  type Circuit,
} from '../src/learn/beacon/logic.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, unpack, runInputs } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'

after(stopHDL)
const solutions: Circuit[] = [
  { first: 'NOT', pair: 0 },
  { first: 'AND', pair: 0 },
  { first: 'OR', pair: 0 },
  { first: 'XOR', pair: 0 },
  { first: 'OR', last: 'AND', pair: 1 },
  { first: 'AND', last: 'OR', pair: 2 },
]

test('each puzzle starts wrong and has one solution across every offered gate and routing combination', () => {
  assert.equal(levels.length, 6)
  let count = 0
  levels.forEach((l, i) => {
    assert.equal(l.target.length, 1 << l.inputs.length)
    assert.equal(truthTable(l, l.first)[l.row].match, false)
    const candidates: Circuit[] = []
    for (const first of l.options) {
      if (l.inputs.length === 3) {
        for (const pair of [0, 1, 2])
          for (const last of l.options) candidates.push({ pair, first, last })
      } else candidates.push({ first, pair: 0 })
    }
    const passing = candidates.filter((c) => truthTable(l, c).every((row) => row.match))
    assert.deepEqual(passing, [solutions[i]], l.title[1])
    count += candidates.length
  })
  assert.equal(count, 64)
})

test('invalid gates, arity or wire choices are rejected before Verilog generation', () => {
  for (const bad of [
    null,
    {},
    { first: 'NOT', pair: 0 },
    { first: 'AND', last: 'OR', pair: 0.5 },
    { first: 'XOR', last: 'AND', pair: 3 },
    { first: 'AND', last: 'NOR', pair: 2 },
    { first: 'OR', pair: 0 },
  ]) {
    assert.equal(validCircuit(levels[4], bad), false)
    assert.throws(() => beaconDraft(levels[4], bad as Circuit), /Invalid circuit/)
  }
  assert.equal(validCircuit(levels[0], solutions[1]), false)
  assert.equal(validCircuit(levels[3], solutions[5]), false)
})

test('all six solved handoffs and all six starting circuits agree with real Icarus, timeline and check verdicts', async () => {
  for (const [i, l] of levels.entries()) {
    for (const c of [l.first, solutions[i]]) {
      const p = unpack(archive(beaconDraft(l, c)))
      const result = await runHDL(runInputs(p))
      assert.ok(result.ok && result.vcd, result.log)
      const trace = parseVCD(result.vcd)
      const expected = truthTable(l, c)
      const { actual, failed } = readBeacon(l, trace)
      assert.deepEqual(
        actual,
        expected.map((r) => String(r.output)),
      )
      assert.equal(
        failed,
        expected.findIndex((r) => !r.match),
      )
      assert.equal(failed === -1, c === solutions[i])
      assert.deepEqual(
        p.checks.map((check) => checkTrace(trace, check).passed),
        expected.map((r) => r.match),
      )
      const led = trace.signals.find((s) => s.id === 'tb.led')!
      assert.ok(led)
      p.checks.forEach((check, j) => assert.equal(valueAt(led, check.at), '0000000' + actual[j]))
    }
  }
})

test('a missing time range, missing input, repeated stimulus or X/Z can never clear a puzzle', async () => {
  const l = levels[5]
  const run = await runHDL(runInputs(beaconDraft(l, solutions[5])))
  assert.ok(run.ok && run.vcd, run.log)
  const trace = parseVCD(run.vcd)
  assert.throws(() => readBeacon(l, { ...trace, end: 76 }), /Incomplete/)
  assert.throws(
    () => readBeacon(l, { ...trace, signals: trace.signals.filter((s) => s.id !== 'tb.C') }),
    /Missing/,
  )
  const corrupted = (id: string, value: string) => ({
    ...trace,
    signals: trace.signals.map((s) => (s.id === id ? { ...s, changes: [{ time: 0, value }] } : s)),
  })
  assert.throws(() => readBeacon(l, corrupted('tb.A', '0')), /Missing/)
  for (const bit of ['x', 'z']) assert.equal(readBeacon(l, corrupted('tb.lamp', bit)).failed, 0)
})
