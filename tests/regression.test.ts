import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { archive, createProject, runInputs, unpack, type Draft } from '../src/studio/project.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import {
  defaults,
  hasContract,
  header,
  include,
  maxSeed,
  parameters,
  sameInputs,
  seedDraft,
  validate,
} from '../src/regression/contract.ts'
import { meterDesign } from '../src/regression/example.ts'
import { keepRecent, replay } from '../src/regression/history.ts'
import { classify, compare, runCampaign, summary } from '../src/regression/engine.ts'

after(stopHDL)
const one = { ...defaults, count: 1 }
function custom(body: string): Draft {
  return {
    ...meterDesign(),
    name: 'Custom',
    active: 'sample.v',
    files: [
      {
        name: 'sample.v',
        role: 'tb',
        text:
          'module tb;\n  `include "wb_regression.vh" // seeded\n initial begin\n' +
          body +
          '\n end\nendmodule\n',
      },
    ],
  }
}
const pass = '$display("WB_PASS seed=%0d cycles=%0d", WB_SEED, WB_CYCLES);'

test('Icarus reproduces three PCM corner cases, frozen copies and a matching fixed campaign', async () => {
  const p = createProject(meterDesign())
  const bytes = archive(p)
  const original = structuredClone(p)
  const lengths: number[] = []
  const report = await runCampaign(p, defaults, {
    mode: 'original',
    progress: (r) => lengths.push(r.rows.length),
  })
  assert.deepEqual(p, original)
  assert.equal(report.status, 'complete', report.reason)
  assert.deepEqual(
    lengths,
    Array.from({ length: 17 }, (_, i) => i),
  )
  assert.equal(summary(report).pass, 13)
  assert.deepEqual(
    report.rows.filter((r) => r.status === 'fail').map((r) => [r.seed, r.cycle, r.tick]),
    [
      [5, 29, 296],
      [7, 71, 716],
      [15, 38, 386],
    ],
  )
  assert.equal(
    summary(report).first?.detail,
    'WB_FAIL seed=5 cycle=29 tick=296 sample=-128 expected=0x7f actual=0x80',
  )
  const corrected = await runCampaign(meterDesign(true), defaults, { mode: 'fixed' })
  assert.equal(summary(corrected).allPassed, true)
  assert.deepEqual(compare(corrected, report), { fixed: [5, 7, 15], regressed: [], unknown: [] })
  assert.deepEqual(compare(report, corrected)?.regressed, [5, 7, 15])
  assert.equal(compare(report, { ...corrected, status: 'cancelled' }), undefined)
  assert.equal(compare(report, { ...corrected, config: one }), undefined)
  assert.equal(compare(report, { ...corrected, mode: 'project' }), undefined)
  p.files[0].text = 'modified after run'
  const saved = { source: bytes, report }
  assert.throws(() => replay(saved, 17), /not run/)
  const copy = unpack(archive(replay(saved, 5)))
  assert.ok(!('id' in copy))
  assert.equal(copy.files[0].text, original.files[0].text)
  assert.deepEqual(parameters(copy), { first: 5, cycles: 96 })
  const result = await runHDL(runInputs(copy))
  assert.equal(result.ok, false)
  assert.match(result.log, /WB_FAIL seed=5 cycle=29 tick=296/)
  assert.ok(result.vcd)
  const trace = parseVCD(result.vcd)
  assert.equal(trace.end, 296)
  const at = (name: string) =>
    valueAt(
      trace.signals.find((s) => s.id === name)!,
      296,
    )
  assert.equal(at('tb.led'), '10000000')
  assert.equal(at('tb.expected'), '01111111')
})

test('a custom project receives an explicit data header without touching the bench or live project', async () => {
  const p = createProject(custom(pass))
  const snapshot = structuredClone(p)
  const config = { first: 27, count: 3, cycles: 17, timeoutMs: 4000 }
  const generated = seedDraft(p, config, 29)
  assert.equal(generated.files.at(-1)?.text, include(29, 17))
  assert.equal(generated.timeout, 4000)
  assert.equal(generated.files[0].text, snapshot.files[0].text)
  assert.ok(!('id' in generated))
  assert.deepEqual(p, snapshot)
  const running = runCampaign(p, config)
  p.files[0].text = ''
  config.cycles = 3
  const report = await running
  assert.equal(summary(report).allPassed, true)
  assert.deepEqual(
    report.rows.map((r) => r.detail),
    [27, 28, 29].map((seed) => 'WB_PASS seed=' + seed + ' cycles=17'),
  )
  assert.equal(sameInputs(p, snapshot), false)
  assert.equal(sameInputs(snapshot, unpack(archive(snapshot))), true)
  const crlf = seedDraft(generated, one, 1)
  crlf.files[1].text = crlf.files[1].text.replace(/\n/g, '\r\n')
  assert.deepEqual(parameters(crlf), { first: 1, cycles: 96 })
  crlf.files[1].text += '// Important custom logic'
  await assert.rejects(runCampaign(crlf, one), /conflict/)
  assert.equal(hasContract(p), false)
  await assert.rejects(runCampaign(p, one), /Missing TB/)
})

test('ambiguous, mismatched or missing verdicts and simulator errors can never pass', async () => {
  const check = (stdout: string, exitCode = 0) =>
    classify(
      {
        compile: { exitCode: 0, stdout: '', stderr: '' },
        sim: { exitCode, stdout, stderr: '', timedOut: false },
        files: {},
      },
      1,
      one,
      10,
    )
  const ok = 'WB_PASS seed=1 cycles=96'
  assert.equal(check(ok).status, 'pass')
  for (const malformed of [
    '',
    'WB_PASS seed=2 cycles=96',
    'WB_PASS seed=1 cycles=97',
    'WB_FAIL seed=1 cycle=0',
    'WB_FAIL seed=1 cycle=97',
    ok + '\n' + ok,
    ok + '\nWB_FAIL seed=1 cycle=1',
  ]) {
    assert.equal(check(malformed).status, 'inconclusive')
  }
  assert.equal(check(ok, 1).status, 'error')
  assert.equal(check(ok + '\nERROR: mismatch').status, 'error')
  assert.equal(check('WB_FAIL seed=1 cycle=3 tick=35\nFATAL: mismatch', 1).status, 'fail')
  assert.equal(check(ok + '\n' + 'x'.repeat(65537)).status, 'error')
  const unknown = await runCampaign(custom('$finish;'), one)
  assert.equal(summary(unknown).allPassed, false)
  assert.equal(summary(unknown).other, 1)
  const broken = await runCampaign(custom('bogus syntax here;'), defaults)
  assert.equal(broken.status, 'error')
  assert.equal(broken.rows.length, 1)
  assert.equal(summary(broken).pending, 15)
})

test('abort stops future seeds, hard deadline includes load, and one hung worker halts the batch', async () => {
  const pre = new AbortController()
  pre.abort()
  const skip = await runCampaign(meterDesign(), one, { signal: pre.signal })
  assert.equal(skip.status, 'cancelled')
  assert.equal(skip.rows.length, 0)
  const controller = new AbortController()
  const partial = await runCampaign(meterDesign(), defaults, {
    signal: controller.signal,
    progress: (r) => {
      if (r.rows.length === 2) controller.abort()
    },
  })
  assert.equal(partial.status, 'cancelled')
  assert.equal(summary(partial).pending, 14)
  assert.equal(summary(partial).allPassed, false)
  const runaway = custom('forever #1;')
  const expired = await runCampaign(runaway, one, { deadlineMs: 5 })
  assert.equal(expired.status, 'deadline')
  assert.equal(expired.rows.length, 0)
  const timed = await runCampaign(runaway, { ...defaults, timeoutMs: 500 })
  assert.equal(timed.status, 'error')
  assert.equal(timed.rows.length, 1)
  assert.equal(timed.rows[0].status, 'timeout')
  assert.ok(summary(await runCampaign(custom(pass), one)).allPassed)
})

test('cancelling an active infinite simulation preserves completed rows and the Studio worker', async () => {
  const abort = new AbortController()
  const p = custom('if (WB_SEED == 2) forever #1;\n' + pass)
  let ordinary: ReturnType<typeof runHDL> | undefined
  const result = await runCampaign(p, defaults, {
    signal: abort.signal,
    progress(report) {
      if (report.rows.length === 1 && report.status === 'running') {
        ordinary = runHDL(runInputs(meterDesign()))
        setTimeout(() => abort.abort(), 80)
      }
    },
  })
  assert.equal(result.status, 'cancelled')
  assert.equal(result.rows.length, 1)
  assert.equal((await ordinary)?.ok, true)
})

test('reject oversized imported inputs and invalid or overflowing ranges before WASM execution', async () => {
  for (const bad of [
    { first: 0 },
    { count: 65 },
    { cycles: 10001 },
    { cycles: 0.3 },
    { timeoutMs: 499 },
    { timeoutMs: 10001 },
    { timeoutMs: NaN },
    { first: maxSeed, count: 2 },
  ]) {
    assert.throws(() => validate({ ...defaults, ...bad }))
  }
  validate({ ...one, first: maxSeed })
  const large = custom(pass)
  large.files.push({ name: 'data.txt', role: 'data', text: 'a'.repeat(2 * 1024 * 1024) })
  await assert.rejects(runCampaign(large, one), /2 MiB/)
  const files = custom(pass)
  for (let i = 0; i < 63; i++) files.files.push({ name: 'input' + i + '.txt', text: '', role: 'data' })
  await assert.rejects(runCampaign(files, one), /64 source/)
  const same = custom(pass)
  same.files.push({ name: header.toUpperCase(), text: '', role: 'data' })
  await assert.rejects(runCampaign(same, one), /conflict/)
  await assert.rejects(runCampaign(custom(pass), one, { deadlineMs: 120001 }), /deadline/)
})

test('history retention sorts newest first and caps both entry count and storage cost', async () => {
  const report = await runCampaign(custom(pass), one)
  const small = Array.from({ length: 14 }, (_, i) => ({
    source: new Uint8Array(8),
    report: { ...report, startedAt: i },
  }))
  const retained = keepRecent(small)
  assert.equal(retained.length, 12)
  assert.equal(retained[0].report.startedAt, 13)
  assert.equal(retained[11].report.startedAt, 2)
  const large = new Uint8Array(4 * 1024 * 1024)
  assert.equal(keepRecent(small.map((item) => ({ ...item, source: large }))).length, 3)
})
