import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import {
  levels,
  cells,
  isWiring,
  validDemo,
  preview,
  witnesses,
  output,
  type Wiring,
  type Level,
  type State,
} from '../src/learn/crossing/model.ts'
import { crossingDraft, readCrossing, verifyCrossing } from '../src/learn/crossing/circuit.ts'
import { parseVCD } from '../src/vcd.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, inputFiles, runInputs, unpack } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
after(stopHDL)

const answers: Wiring[] = [
  { 'gate-OPEN': 0, 'gate-BLOCK': 1 },
  { 'OPEN-0': 'OPEN', 'OPEN-1': 'BLOCK', 'BLOCK-0': 'OPEN', 'BLOCK-1': 'BLOCK' },
  { 'OPEN-1': 'WARN', 'WARN-0': 'OPEN', 'WARN-1': 'BLOCK' },
  { 'BLOCK-0': 'WAIT', 'BLOCK-1': 'BLOCK', 'WAIT-0': 'OPEN', 'WAIT-1': 'BLOCK' },
]

function possibilities(level: Level) {
  let entries: Wiring[] = [{}]
  for (const cell of cells(level)) {
    const options = cell.startsWith('gate-') ? [0, 1] : level.states
    entries = entries.flatMap((row) => options.map((o) => ({ ...row, [cell]: o })))
  }
  return entries
}
// This oracle deliberately enumerates every input word by length instead of
// traversing the puzzle graph. A level with n states has reachability depth ≤ n−1.
function shortest(level: Level, index: number, wiring: Wiring, words: string[]) {
  for (const word of words) {
    const attempt = preview(level, wiring, word)
    const oracle = preview(level, answers[index], word)
    if (
      attempt.some(
        (f, i) => f.state !== oracle[i].state || f.down !== oracle[i].down || f.lamp !== oracle[i].lamp,
      )
    ) {
      return word.length
    }
  }
  return 0
}

test('Crossing verifies every reachable edge with a shortest path, independently of the chosen demo', () => {
  let total = 0
  for (const [index, level] of levels.entries()) {
    const suite = witnesses(level)
    const edges = suite.map((w) => {
      const frame = preview(level, answers[index], w).at(-1)!
      return frame.from + '/' + frame.sensor
    })
    assert.deepEqual(edges.sort(), level.states.flatMap((s) => [s + '/0', s + '/1']).sort())
    const all = level.states.flatMap((_, i) =>
      Array.from({ length: 2 ** (i + 1) }, (_, k) => k.toString(2).padStart(i + 1, '0')),
    )
    const solutions: Wiring[] = []
    for (const wiring of possibilities(level)) {
      total++
      assert.ok(isWiring(level, wiring))
      const length = shortest(level, index, wiring, all)
      assert.equal(shortest(level, index, wiring, suite), length)
      if (!length) solutions.push(wiring)
    }
    assert.deepEqual(solutions, [answers[index]])
  }
  assert.equal(total, 303)
})

test('A warning can cancel. Wait and Stop have identical outputs but distinct next states', () => {
  const falseAlarm = preview(levels[2], answers[2], '01011100')
  assert.deepEqual(
    falseAlarm.map((f) => f.state),
    ['OPEN', 'WARN', 'OPEN', 'WARN', 'BLOCK', 'BLOCK', 'OPEN', 'OPEN'],
  )
  const rebound = preview(levels[3], answers[3], '110100')
  assert.deepEqual(
    rebound.map((f) => f.state),
    ['WARN', 'BLOCK', 'WAIT', 'BLOCK', 'WAIT', 'OPEN'],
  )
  assert.deepEqual(
    rebound.map((f) => f.down),
    [0, 1, 1, 1, 1, 0],
  )
  assert.deepEqual(output(answers[3], 'BLOCK'), output(answers[3], 'WAIT'))
})

test('Crossing rejects malformed timelines, extra cells and unsupported destination states', () => {
  const l = levels[1]
  for (const bad of [
    null,
    '',
    {},
    [],
    { ...l.initial, 'WARN-1': 'OPEN' },
    { ...l.initial, 'OPEN-1': 'WARN' },
    { ...l.initial, 'BLOCK-0': 'OPEN; endmodule' },
  ]) {
    assert.equal(isWiring(l, bad), false)
    assert.throws(() => crossingDraft(l, bad as Wiring, l.demo))
  }
  for (const demo of ['', '1', l.demo + '0', '0011xz', '00 ;//']) {
    assert.equal(validDemo(l, demo), false)
    assert.throws(() => crossingDraft(l, l.initial, demo))
  }
})

for (const [i, level] of levels.entries()) {
  test(`Firefly Crossing ${i + 1} verifies the full graph in Icarus and reruns the exported project`, async () => {
    // The demo is all-clear, hiding the starting mistake. Witnesses still expose it.
    const empty = '0'.repeat(level.demo.length)
    assert.ok(preview(level, level.initial, empty).every((f) => f.state === 'OPEN'))
    const failed = await verifyCrossing(level, level.initial, empty)
    assert.equal(failed.first?.inputs, ['1', '1', '1', '110'][i])
    assert.equal(failed.first?.cell, ['gate-BLOCK', 'OPEN-1', 'OPEN-1', 'BLOCK-0'][i])
    const ok = await verifyCrossing(level, answers[i], level.demo)
    assert.equal(ok.first, undefined)
    const saved = unpack(archive(ok.draft))
    assert.deepEqual(runInputs(saved), runInputs(ok.draft))
    const result = await runHDL(runInputs(saved))
    assert.ok(result.ok && result.vcd, result.log)
    const trace = parseVCD(result.vcd)
    assert.equal(trace.end, saved.duration)
    assert.equal(trace.end, saved.checks.length * 10)
    for (const check of saved.checks) assert.ok(checkTrace(trace, check).passed)
    const rtl = inputFiles(saved, true)
    assert.deepEqual(Object.keys(rtl), ['crossing.v'])
    const { result: netlist } = await synthesize(rtl, saved.top, (_, en) => en)
    assert.equal(netlist.root, 'crossing')
    assert.ok(netlist.modules.every((m) => m.cells > 0))
  })
}
test('An unvisited wrong branch has a four-beat counterexample even if every gate movement on the custom trip is right', async () => {
  const level = levels[3]
  const wrong = { ...answers[3], 'WAIT-1': 'WAIT' as State }
  const { first } = await verifyCrossing(level, wrong, '11110000')
  assert.equal(first?.inputs, '1101')
  assert.equal(first?.actual, 'WAIT')
  assert.equal(first?.expected, 'BLOCK')
  assert.equal(first?.cell, 'WAIT-1')
  assert.equal(first?.gateOnly, false)
})

test('A truncated run, an unexpected pulse, unknown input, or a changed pin cannot be accepted', async () => {
  const level = levels[3],
    w = answers[3]
  const result = await runHDL(runInputs(crossingDraft(level, w, level.demo)))
  assert.ok(result.ok && result.vcd)
  const trace = parseVCD(result.vcd)
  const check = () => readCrossing(level, w, level.demo, trace)
  assert.equal(check(), undefined)
  trace.end--
  assert.throws(check, /duration/)
  trace.end++
  for (const id of ['clk', 'sensor', 'gate_down', 'state', 'lamp', 'led', 'rst']) {
    const pin = trace.signals.find((s) => s.id === 'tb.' + id)!
    const original = pin.changes
    pin.changes = [...original, { time: 17, value: 'x'.repeat(pin.width) }].sort(
      (x, y) => x.time - y.time,
    )
    assert.throws(check, /17 ns/)
    pin.changes = original
  }
  trace.signals = trace.signals.filter((s) => s.id !== 'tb.gate_down')
  assert.throws(check, /gate_down/)
})

test('Cancelling a pending crossing does not start a fresh Icarus job', async () => {
  const job = new AbortController()
  job.abort()
  await assert.rejects(verifyCrossing(levels[0], answers[0], levels[0].demo, job.signal), {
    name: 'AbortError',
  })
})
