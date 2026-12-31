import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { circuits } from '../src/challenges/circuits.ts'
import { grade } from '../src/challenges/grade.ts'
import {
  challenges,
  identifyChallenge,
  challengeProgress,
  saveCompletion,
} from '../src/challenges/index.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, unpack, runInputs, type Draft } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { parseVCD } from '../src/vcd.ts'

after(stopHDL)

// Reference edits live in tests only. The grader never compares source text to these.
type Repair = [firstMismatch: number, actual: string, expected: string, before: string, after: string]
const repairs: Record<string, Repair> = {
  carry: [60, '0x00', '0x0F', 'wire [3:0] sum', 'wire [4:0] sum'],
  edge: [25, '0x02', '0x01', 'if (key[0])', 'if (key[0] && !previous)'],
  meter: [45, '0x00', '0xFF', "phase == 3'd4", "phase == 3'd3"],
  relay: [25, '0x3C', '0x00', 'sample = sw;', 'sample <= sw;'],
  thermo: [60, '0xF0', '0x0F', 'wire [7:0] temp', 'wire signed [7:0] temp'],
  cargo: [
    45,
    '0x00',
    '0xB3',
    `else if (take) begin
      full <= 0;
    end else if (put) begin
      full <= 1;
      parcel <= sw[6:0];`,
    `else if (put) begin
      full <= 1;
      parcel <= sw[6:0];
    end else if (take) begin
      full <= 0;`,
  ],
}
const accepted = { ok: true, busy: false, stale: false }
async function simulate(p: Draft) {
  const outcome = await runHDL(runInputs(p))
  assert.equal(outcome.ok, true, outcome.log)
  assert.ok(outcome.vcd)
  const trace = parseVCD(outcome.vcd)
  const verdict = grade(p, { trace, ...accepted })
  assert.ok(verdict.status === 'graded', verdict.status)
  return { trace, verdict }
}
function fixed(id: string) {
  const sample = challenges.find((c) => c.id === id)
  assert.ok(sample)
  const design = structuredClone(sample.design)
  const file = design.files[0]
  const [, , , before, after] = repairs[id]
  file.text = file.text.replace(before, after)
  assert.notEqual(file.text, sample.design.files[0].text)
  return design
}

test('each puzzle has a unique top, a working source jump and three hints', () => {
  assert.deepEqual(
    challenges.map((c) => c.id),
    Object.keys(repairs),
  )
  assert.equal(new Set(challenges.map((c) => c.design.top)).size, challenges.length)
  challenges.forEach((c, i) => {
    const restored = unpack(archive(c.design))
    assert.equal(identifyChallenge(restored), c)
    assert.equal(identifyChallenge({ ...restored, top: 'other' }), undefined)
    const fixture = circuits[i]
    assert.ok(restored.files[0].text.includes(fixture.anchor))
    assert.equal(fixture.hints.length, 3)
    assert.ok(fixture.scenarios.every(([, rows]) => rows.length))
  })
})

for (const { id, design } of challenges) {
  test(
    id + ': authentic Icarus trace detects the specific fault, even after deleting verification checks',
    async () => {
      const p = unpack(archive(design))
      const { trace, verdict } = await simulate(p)
      assert.equal(verdict.passed, false)
      assert.ok(verdict.rows.some((r) => r.passed))
      const failed = verdict.rows.find((r) => !r.passed)
      assert.ok(failed)
      assert.deepEqual([failed.time, failed.actual, failed.expected], repairs[id].slice(0, 3))
      assert.ok(p.checks.some((check) => !checkTrace(trace, check).passed))
      p.checks = []
      assert.deepEqual(grade(p, { trace, ...accepted }), verdict)
    },
  )

  test(id + ': repaired RTL passes all scenarios and sampled checks', async () => {
    const p = fixed(id)
    const { trace, verdict } = await simulate(p)
    assert.equal(verdict.passed, true, JSON.stringify(verdict.rows))
    assert.equal(verdict.rows.length, 5)
    assert.ok(p.checks.every((check) => checkTrace(trace, check).passed))
  })
}

test('only a completed local run with the original bench and exact input waveform can pass', async () => {
  const p = fixed('carry')
  const { trace } = await simulate(p)
  const current = { trace, ...accepted }
  assert.equal(grade(p, { ...current, ok: false }).status, 'waiting') // imported VCD / failed run
  assert.equal(grade(p, { ...current, stale: true }).status, 'waiting')
  assert.equal(grade(p, { ...current, busy: true }).status, 'running')
  assert.equal(grade(p, { ...current, trace: undefined }).status, 'waiting')
  assert.equal(grade(p, { ...current, trace: { ...trace, end: trace.end - 1 } }).status, 'invalid')
  assert.equal(grade(p, { ...current, trace: { ...trace, timescale: '1ps' } }).status, 'invalid')
  assert.equal(grade({ ...p, bench: 'other' }, current).status, 'fixture')
  assert.equal(
    grade({ ...p, files: [...p.files, { name: 'extra.v', role: 'rtl', text: '' }] }, current).status,
    'fixture',
  )
  const modified = structuredClone(p)
  modified.files[1].text = modified.files[1].text.replace("8'h88", "8'h00")
  assert.equal(grade(modified, current).status, 'fixture')
  for (const id of ['tb.sw', 'tb.key', 'tb.clk']) {
    const changed = structuredClone(trace)
    const signal = changed.signals.find((s) => s.id === id)
    assert.ok(signal)
    signal.changes[0].value = 'x'.repeat(signal.width)
    assert.equal(grade(p, { ...current, trace: changed }).status, 'invalid')
  }
})

test('a one-tick glitch between correct samples fails at the actual timestamp', async () => {
  const p = fixed('carry')
  const rtl = p.files[0]
  rtl.text = rtl.text.replace(
    'assign led =',
    `reg glitch = 0;
  initial begin #63 glitch = 1; #1 glitch = 0; end
  assign led = glitch ? 8'hxx :`,
  )
  const { trace, verdict } = await simulate(p)
  assert.ok(p.checks.every((check) => checkTrace(trace, check).passed))
  assert.equal(verdict.passed, false)
  const bad = verdict.rows.find((r) => !r.passed)
  assert.equal(bad?.time, 63)
  assert.equal(bad?.actual, '0bXXXXXXXX')
})

test('local progress is idempotent and degrades gracefully without browser storage', () => {
  const fresh = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const map = new Map<string, string>()
  const bus = new EventTarget()
  let events = 0
  bus.addEventListener('wb:challenge', () => events++)
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: bus })
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => map.get(key),
        setItem: (key: string, value: string) => map.set(key, value),
      },
    })
    assert.deepEqual(challengeProgress(), [])
    assert.equal(saveCompletion('bogus'), false)
    assert.equal(saveCompletion('edge'), true)
    assert.equal(saveCompletion('edge'), true)
    assert.equal(saveCompletion('carry'), true)
    assert.deepEqual(challengeProgress(), ['carry', 'edge'])
    assert.equal(events, 2)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw Error('Disabled')
      },
    })
    assert.deepEqual(challengeProgress(), [])
    assert.equal(saveCompletion('relay'), false)
  } finally {
    if (fresh) Object.defineProperty(globalThis, 'localStorage', fresh)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    if (original) Object.defineProperty(globalThis, 'window', original)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
