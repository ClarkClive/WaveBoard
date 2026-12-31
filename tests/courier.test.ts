import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import {
  levels,
  simulate,
  matches,
  toggle,
  validSchedule,
  type Schedule,
} from '../src/learn/courier/model.ts'
import { checkRecording, courierDraft, verifyCourier } from '../src/learn/courier/circuit.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, inputFiles, runInputs, unpack } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { parseVCD } from '../src/vcd.ts'

after(stopHDL)

// Independent solutions include a late D change on every beat of level 2
// and a hold coinciding with reset in level 6.
const answers: Partial<Schedule>[] = [
  { data: '101101' },
  { data: '011010', late: '100101' },
  { data: '1011010' },
  { enable: '11011011' },
  { reset: '00010000' },
  { data: '10100101', enable: '11100111' },
]
const solutions = levels.map((level, i) => ({ ...level.initial, ...answers[i] }))

for (const [i, level] of levels.entries()) {
  test(
    'Courier ' + (i + 1) + ' verifies only a matching route and exports a reproducible project',
    async () => {
      const plan = solutions[i]
      assert.ok(validSchedule(level, plan))
      const original = await verifyCourier(level, level.initial)
      assert.equal(original.solved, false)
      assert.notEqual(original.wrong, -1)
      const result = await verifyCourier(level, plan)
      assert.ok(result.solved)
      assert.equal(result.hits, level.target.length)
      assert.deepEqual(result.frames, simulate(level, plan))
      assert.equal(result.frames.map((frame) => frame.output).join(''), level.target)
      const draft = unpack(archive(result.draft))
      assert.deepEqual(runInputs(draft), runInputs(result.draft))
      const run = await runHDL(runInputs(draft))
      assert.ok(run.ok && run.vcd, run.log)
      const trace = parseVCD(run.vcd)
      assert.equal(trace.end, draft.duration)
      assert.equal(draft.checks.length, 2 * level.target.length + Number(!!level.final))
      for (const check of draft.checks) {
        const verdict = checkTrace(trace, check)
        assert.ok(verdict.passed, JSON.stringify({ check, verdict }))
      }
    },
  )
}

test('D changes after a rising edge cannot change the captured Q', async () => {
  const level = levels[1]
  const plan = solutions[1]
  const altered = await verifyCourier(level, { ...plan, late: plan.data })
  assert.ok(altered.solved)
  assert.deepEqual(
    altered.frames.map((f) => f.edge),
    [15, 25, 35, 45, 55, 65],
  )
  assert.ok(altered.frames.every((f) => f.data === f.late && f.data === f.output))
  assert.equal((await verifyCourier(level, toggle(level, plan, 'data', 0))).wrong, 0)
})

test('Shift, hold and reset all use simultaneous updates. The last scan alone is insufficient', async () => {
  const level = levels[5]
  const plan = solutions[5]
  const frames = simulate(level, plan)
  assert.deepEqual(
    frames.map((f) => f.after),
    ['100', '010', '101', '101', '000', '100', '010', '101'],
  )
  assert.equal(frames[4].enable, false)
  assert.equal(frames[4].reset, true)
  const short = toggle(level, plan, 'data', 7)
  const verdict = matches(level, simulate(level, short))
  assert.deepEqual(verdict, { wrong: -1, hits: 8, final: false, solved: false })
  assert.equal((await verifyCourier(level, short)).solved, false)
})

test('Reject invalid or tampered schedules and keep fixed controls immutable', () => {
  const level = levels[3],
    plan = level.initial
  for (const bad of [
    null,
    [],
    {},
    { ...plan, reset: '10000000' },
    { ...plan, enable: '1x010010' },
    { ...plan, data: '00' },
  ]) {
    assert.equal(validSchedule(level, bad), false)
  }
  assert.equal(toggle(level, plan, 'data', 0), plan)
  assert.equal(toggle(level, plan, 'enable', 8), plan)
  assert.deepEqual(toggle(level, toggle(level, plan, 'enable', 4), 'enable', 4), plan)
  assert.throws(() => courierDraft(level, { ...plan, reset: 'forged' }), /Invalid/)
})

test('Circuit cross-check fails closed on missing pins, altered RTL and malformed traces', async () => {
  const level = levels[2],
    plan = solutions[2]
  const draft = courierDraft(level, plan)
  const result = await runHDL(runInputs(draft))
  assert.ok(result.ok && result.vcd, result.log)
  const trace = parseVCD(result.vcd)
  const verify = () => checkRecording(level, plan, trace)
  assert.ok(verify().solved)
  assert.throws(() => checkRecording(level, plan, { ...trace, timescale: '1ps' }), /timescale/)
  assert.throws(() => checkRecording(level, plan, { ...trace, end: 10 }), /duration/)
  assert.throws(
    () =>
      checkRecording(level, plan, {
        ...trace,
        signals: trace.signals.filter((s) => s.id !== 'tb.digits'),
      }),
    /digits/,
  )
  const clk = trace.signals.find((s) => s.id === 'tb.clk')!
  const edges = clk.changes
  clk.changes = [...edges, { time: 17, value: '0' }, { time: 18, value: '1' }].sort(
    (a, b) => a.time - b.time,
  )
  assert.throws(verify, /clk @ 17 ns/)
  clk.changes = edges
  trace.signals = trace.signals.filter((s) => s.id !== 'tb.q2')
  assert.throws(verify, /q2/)
  draft.files[0].text = draft.files[0].text.replace('q2 <= q1;', 'q2 <= d;')
  const broken = await runHDL(runInputs(draft))
  assert.ok(broken.ok && broken.vcd, broken.log)
  const bad = parseVCD(broken.vcd)
  assert.throws(() => checkRecording(level, plan, bad), /15 ns/)
  assert.ok(draft.checks.some((check) => !checkTrace(bad, check).passed))
})

test('All three generated register widths synthesize in Yosys without the bench', async () => {
  for (const i of [0, 2, 5]) {
    const draft = courierDraft(levels[i], solutions[i])
    const files = inputFiles(draft, true)
    assert.deepEqual(Object.keys(files), ['courier.v'])
    const { result } = await synthesize(files, draft.top, (_, en) => en)
    assert.equal(result.root, 'courier')
    assert.ok(result.modules.every((m) => m.cells > 0))
  }
})
