import { test } from 'node:test'
import assert from 'node:assert/strict'
import { core } from '../src/labs/core.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import {
  archive,
  unpack,
  runInputs,
  putEvent,
  stimulusSource,
  checkFiles,
  defaults,
  MAX_PROJECT_BYTES,
  type Draft,
} from '../src/studio/project.ts'
import { checkTrace, differences, toBits, checkValue, newCheck } from '../src/studio/verification.ts'
import { parseVCD, type Trace } from '../src/vcd.ts'
import { strToU8, zipSync } from 'fflate'
import { after } from 'node:test'

after(() => stopHDL())
for (const sample of core)
  test('run, verify and round-trip ' + sample.id, async () => {
    const p = sample.design
    const packed = unpack(archive(p))
    assert.deepEqual(packed, p)
    const result = await runHDL(runInputs(p))
    assert.ok(result.ok, result.log)
    const trace = parseVCD(result.vcd!)
    for (const c of p.checks) {
      const v = checkTrace(trace, c)
      assert.ok(v.passed, JSON.stringify({ c, v }))
    }
  })
test('changing one stimulus drives a genuine signal difference', async () => {
  const p = core[0].design
  const stimuli = putEvent(p.stimulus, { time: 0, value: 0x12, port: 'sw' })
  assert.equal(stimuli.length, p.stimulus.length)
  assert.match(stimulusSource(stimuli), /8'h12/)
  const a = parseVCD((await runHDL(runInputs(p))).vcd!)
  const b = parseVCD((await runHDL(runInputs({ ...p, stimulus: stimuli }))).vcd!)
  assert.equal(differences(a, b).diff.find((d) => d.id === 'tb.led')?.time, 5)
})
test('four-state patterns are width-aware and invalid values fail', () => {
  assert.equal(toBits('-2', 4), '1110')
  assert.equal(toBits('0xA?', 8), '1010????')
  assert.throws(() => toBits('256', 8))
})

test('a full 2 MiB of source survives ZIP round-trip with a separate manifest', () => {
  const text = '电'.repeat(Math.floor(MAX_PROJECT_BYTES / 3)) + 'ab'
  assert.equal(strToU8(text).byteLength, MAX_PROJECT_BYTES)
  const project: Draft = { ...defaults, files: [{ name: 'top.v', role: 'rtl', text }] }
  assert.deepEqual(unpack(archive(project)), project)
  const files = [...project.files, { name: 'more.v', role: 'rtl' as const, text: 'x' }]
  assert.throws(() => checkFiles(files), /2 MiB/)
  assert.throws(() => archive({ ...project, files }), /2 MiB/)
  assert.throws(() => unpack(zipSync({ 'top.v': strToU8(text), 'more.v': strToU8('x') })), /2 MiB/)
})

test('ZIP preserves long timestamps and rejects overflow instead of dropping events', () => {
  const tick = 10_000_000_001
  const p: Draft = {
    ...core[0].design,
    stimulus: [{ port: 'sw', time: tick, value: 9 }],
    checks: [newCheck('tb.led', tick, '0x09')],
    suite: { at: tick, sample: tick + 5, signal: 'tb.led', cases: '09,0,0x09' },
  }
  assert.deepEqual(unpack(archive(p)), p)
  assert.throws(() => archive({ ...p, stimulus: Array(2049).fill(p.stimulus[0]) }), /2048/)
  const invalid = { checks: Array(257).fill(p.checks[0]) }
  assert.throws(
    () =>
      unpack(
        zipSync({
          'top.v': strToU8('module top;endmodule'),
          'waveboard.json': strToU8(JSON.stringify(invalid)),
        }),
      ),
    /256/,
  )
})

test('unknown and floating bits stay distinguishable in generated checks and differences', () => {
  const trace = (value: string): Trace => ({
    signals: [{ name: 'q', id: 'q', path: 'q', width: value.length, changes: [{ time: 0, value }] }],
    times: [0],
    end: 0,
    timescale: '1ns',
  })
  for (const bits of ['x', 'z', '1x', '101z0x', 'zz00', '11']) {
    const expected = checkValue(bits)
    const result = checkTrace(trace(bits), newCheck('q', 0, expected))
    assert.equal(result.passed, true)
    assert.equal(result.actual, expected)
  }
  assert.equal(toBits('0xX', 1), 'x')
  assert.equal(toBits('0x?F', 5), '?1111')
  assert.throws(() => toBits('0xFF', 5))
  assert.deepEqual(differences(trace('x001'), trace('x011')).diff, [
    { id: 'q', time: 0, before: '0bX001', after: '0bX011' },
  ])
  assert.equal(checkTrace(trace('x011'), newCheck('q', 0, checkValue('x001'))).passed, false)
})
