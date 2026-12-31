import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { core } from '../src/labs/core.ts'
import { injectFault, streamLab } from '../src/stream/index.ts'
import { createProject, runInputs, unpack, type Draft } from '../src/studio/project.ts'
import { newCheck } from '../src/studio/verification.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { parseVCD } from '../src/vcd.ts'
import { ddmin, type Measurement } from '../src/reducer/ddmin.ts'
import {
  reduceProject,
  reductionInputs,
  candidate,
  checkFailure,
  streamFailure,
  matches,
  reductionZip,
} from '../src/reducer/engine.ts'

after(stopHDL)
const fault = () => ({ ...streamLab.design, files: injectFault(streamLab.design, true)! })
function orbit() {
  const p = structuredClone(core[0].design)
  p.stimulus[0].value = 0x34
  return p
}
async function simulate(p: Draft) {
  const result = await runHDL(runInputs(p))
  assert.equal(result.ok, true, result.log)
  assert.ok(result.vcd)
  return parseVCD(result.vcd)
}
const same: Measurement = { outcome: 'fail', reason: 'same' }
const clean: Measurement = { outcome: 'pass', reason: 'clean' }
const unknown: Measurement = { outcome: 'unknown', reason: 'trace' }

test('Icarus reduces 11 AXI stalls to cycle 4, preserves the first HOLD and replays the ZIP', async () => {
  const p = createProject(fault())
  const original = structuredClone(p)
  const history: number[] = []
  const result = await reduceProject(p, { onTrial: (t) => history.push(t.number) })
  assert.deepEqual(p, original)
  const { draft, report } = result
  assert.ok(draft)
  assert.ok(!('id' in draft))
  assert.equal(report.status, 'minimal')
  assert.equal(report.minimal, true)
  assert.equal(report.before, 11)
  assert.equal(report.after, 1)
  assert.deepEqual(report.kept, [4])
  assert.deepEqual(report.target, {
    kind: 'hold',
    signal: 'm.hold',
    time: 75,
    sample: 74,
    timescale: '1ns',
    expected: '0xA102 / 0',
    actual: '0xA103 / 0',
  })
  assert.deepEqual(history, [1, 2, 3, 4, 5])
  assert.deepEqual(report.proof, [{ removed: 4, trial: 2, outcome: 'pass' }])
  assert.equal(report.trials[1].reason, 'clean')
  assert.equal(draft.files[0].text, p.files[0].text)
  assert.match(draft.files[1].text, /^ +4: m_ready = 0;$/m)
  const bytes = reductionZip(result)
  const reportFile = JSON.parse(strFromU8(unzipSync(bytes)['reduction.json']))
  assert.deepEqual(reportFile.trials, JSON.parse(JSON.stringify(report.trials)))
  assert.deepEqual(streamFailure(await simulate(unpack(bytes))), report.target)
  assert.equal(streamFailure(await simulate(candidate(p, []))), undefined)
})

test('stock stream passes and a customized bench is never rewritten by name alone', async () => {
  const result = await reduceProject(streamLab.design)
  assert.equal(result.report.status, 'no-failure')
  assert.equal(result.draft, undefined)
  assert.throws(() => reductionZip(result), /No reproduced/)
  const copy = fault()
  copy.files[1].text += '\n// custom'
  assert.equal(reductionInputs(copy), undefined)
  assert.throws(() => candidate(copy, [4]), /Invalid/)
  assert.throws(() => candidate(fault(), [4, 4]), /Invalid/)
  assert.throws(() => candidate(fault(), [0]), /Invalid/)
})

test('orbit shrinks the original four timeline events to one and rejects a different LED failure', async () => {
  const p = orbit()
  const result = await reduceProject(p, { checkIndex: 0 })
  assert.equal(result.report.minimal, true)
  assert.deepEqual(result.report.kept, [0])
  assert.equal(result.report.target?.time, 10)
  assert.equal(result.report.target?.actual, '0x34')
  assert.equal(result.report.target?.expected, '0x35')
  assert.equal(result.report.trials[1].reason, 'different')
  assert.equal(result.report.trials[1].failure?.actual, '0x00')
  const restored = unpack(reductionZip(result))
  assert.deepEqual(restored.stimulus, [p.stimulus[0]])
  assert.deepEqual(checkFailure(await simulate(restored), p.checks[0]), result.report.target)
  const later = await reduceProject(p, { checkIndex: 1 })
  assert.equal(later.report.target?.time, 20)
  assert.equal(later.report.target?.actual, '0x68')
})

test('stable checks preserve the starting value and the exact first transition', async () => {
  const p = orbit()
  const trace = await simulate(p)
  const fail = checkFailure(trace, { kind: 'stable', signal: 'tb.led', at: 5, until: 45, expected: '' })
  assert.ok(fail)
  assert.equal(fail.time, 15)
  assert.equal(fail.expected, '0x34')
  assert.equal(fail.actual, '0x68')
  assert.equal(matches(fail, { ...fail, time: 25 }), false)
  assert.equal(matches(fail, { ...fail, expected: '0x35' }), false)
  assert.equal(matches(fail, { ...fail, timescale: '1ps' }), false)
})

test('a freshly simulated baseline cannot silently replace the failure chosen from the editor', async () => {
  const p = orbit()
  const observed = checkFailure(await simulate(p), p.checks[0])
  assert.ok(observed)
  p.stimulus[0].value = 0x36
  const result = await reduceProject(p, { checkIndex: 0, expectedFailure: observed })
  assert.equal(result.report.status, 'no-failure')
  assert.equal(result.report.trials[0].reason, 'different')
  assert.equal(result.report.trials[0].failure?.actual, '0x36')
  assert.equal(result.draft, undefined)
})

test('tool errors, invalid checks and missing signals are unresolved instead of useful failures', async () => {
  const p = orbit()
  p.checks = [newCheck('tb.missing', 0, '1')]
  const bad = await reduceProject(p, { checkIndex: 0 })
  assert.equal(bad.report.status, 'unknown')
  assert.equal(bad.report.trials[0].reason, 'invalid')
  assert.equal(bad.draft, undefined)
  p.files[0].text = 'invalid Verilog'
  const broken = await reduceProject(p)
  assert.equal(broken.report.trials[0].reason, 'compile')
  assert.equal(broken.report.minimal, false)
  await assert.rejects(reduceProject(p, { checkIndex: 99 }), /index/)
})

test('a budget-limited run exposes only the best actually reproduced input', async () => {
  const result = await reduceProject(fault(), { budget: 3 })
  assert.ok(result.draft)
  assert.equal(result.report.minimal, false)
  assert.equal(result.report.status, 'budget')
  assert.equal(result.report.trials.length, 3)
  assert.equal(result.report.after, 5)
  assert.deepEqual(streamFailure(await simulate(unpack(reductionZip(result)))), result.report.target)
})

test('the reducer uses a dedicated worker and honors cancellation without stopping an ordinary run', async () => {
  const controller = new AbortController()
  const [reduced, trace] = await Promise.all([
    reduceProject(fault(), { signal: controller.signal, onTrial: () => controller.abort() }),
    simulate(core[0].design),
  ])
  assert.equal(reduced.report.status, 'stopped')
  assert.equal(reduced.report.minimal, false)
  assert.equal(reduced.report.trials.length, 1)
  assert.equal(trace.end, 320)
})

test('ddmin verifies each retained item and reuses prior trials', async () => {
  const required = [1, 4, 7]
  const seen = new Set<string>()
  const result = await ddmin([0, 1, 2, 3, 4, 5, 6, 7], async (ids) => {
    seen.add(ids.join(','))
    return required.every((id) => ids.includes(id)) ? same : clean
  })
  assert.equal(result.minimal, true)
  assert.equal(result.trials.length, seen.size)
  assert.deepEqual(result.kept, required)
  for (const proof of result.proof) {
    assert.equal(proof.outcome, 'pass')
    assert.deepEqual(
      result.trials[proof.trial - 1].kept,
      required.filter((n) => n !== proof.removed),
    )
  }
  const empty = await ddmin([0, 1], async () => same)
  assert.deepEqual(empty.kept, [])
  assert.equal(empty.minimal, true)
})

test('1-minimal does not imply a globally smallest subset for non-monotonic failures', async () => {
  const oracle = async (ids: readonly number[]) =>
    [1, 4, 7].every((id) => ids.includes(id)) && ids.length !== 6 ? same : clean
  const result = await ddmin([0, 1, 2, 3, 4, 5, 6, 7], oracle)
  assert.equal(result.minimal, true)
  assert.equal(result.after, 7)
  assert.equal(result.proof.length, 7)
  assert.equal(await oracle([1, 4, 7]), same)
})

test('an inconclusive one-deletion prevents certification even if no smaller repro was found', async () => {
  const result = await ddmin([1, 2], async (ids) =>
    ids.length === 2 ? same : ids[0] === 1 ? unknown : clean,
  )
  assert.equal(result.minimal, false)
  assert.equal(result.status, 'unknown')
  assert.ok(result.proof.some((t) => t.outcome === 'unknown'))
})

test('ddmin bounds work and exits promptly on timeout, cancellation and pre-aborted jobs', async () => {
  const never = () => new Promise<Measurement>(() => {})
  const timed = await ddmin([1], never, { timeoutMs: 10 })
  assert.equal(timed.status, 'timeout')
  assert.equal(timed.trials[0].outcome, 'unknown')
  const controller = new AbortController()
  const job = ddmin([1], never, { signal: controller.signal })
  controller.abort()
  assert.equal((await job).status, 'stopped')
  const stopped = await ddmin([1], never, { signal: controller.signal })
  assert.equal(stopped.trials.length, 0)
  await assert.rejects(ddmin([1], never, { budget: 0 }), /Budget/)
  await assert.rejects(ddmin([1], never, { timeoutMs: 0 }), /Timeout/)
  await assert.rejects(ddmin([1, 1], never), /unique/)
})
