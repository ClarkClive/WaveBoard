import { test } from 'node:test'
import assert from 'node:assert/strict'
import { labs } from '../src/labs/index.ts'
import { archive, unpack } from '../src/studio/project.ts'
import { eventsFor, parseCases, readSuite, runSuite } from '../src/studio/vectors.ts'
import { stopHDL } from '../src/simulator/icarus.ts'
const suite = {
  signal: 'tb.led',
  at: 0,
  sample: 10,
  cases: 'C5,0,17\nC5,1,7\nC5,2,60\nC5,3,0x09\n01,0,0\n02,0',
}
const p = { ...labs.find((l) => l.id === 'alu')!.design, suite }
test('case parser treats inputs as hex and accepts comments and wildcards', () => {
  assert.deepEqual(parseCases({ ...suite, cases: '00,0,0b110? # first\n\nFF,F' }), [
    { sw: 0, key: 0, expected: '0b110?' },
    { sw: 255, key: 15, expected: '' },
  ])
  for (const cases of ['', 'FF,10', '100,F,2', '11,0,1,2', '11,0,no', '11,0\n'.repeat(65)])
    assert.throws(() => parseCases({ ...suite, cases }))
  assert.throws(() => readSuite({ ...suite, sample: -1 }))
  assert.throws(() => parseCases({ ...suite, at: 20 }))
})
test('vector ZIP round trip and input isolation', () => {
  const q = unpack(archive(p))
  assert.deepEqual(q.suite, suite)
  const before = structuredClone(q.stimulus)
  const events = eventsFor(q, suite, parseCases(suite)[2])
  assert.equal(events.find((e) => e.port === 'key' && e.time === 0)?.value, 2)
  assert.ok(events.some((e) => e.port === 'key' && e.time === 50 && e.value === 1))
  assert.deepEqual(q.stimulus, before)
})
test('Icarus runs independent ALU vectors, flags an incorrect answer and samples an observation', async () => {
  try {
    const rows = await runSuite(p, suite)
    assert.deepEqual(
      rows.map((v) => v.status),
      ['pass', 'pass', 'pass', 'pass', 'fail', 'observed'],
    )
    assert.equal(rows[4].reason, 'mismatch')
  } finally {
    stopHDL()
  }
})
