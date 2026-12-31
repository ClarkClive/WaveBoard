import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import {
  evaluateProperties as evaluate,
  streamRules,
  fifoRules,
  eventLimit,
} from '../src/properties/engine.ts'
import { advanced } from '../src/labs/advanced.ts'
import { streamLab, injectFault } from '../src/stream/index.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { runInputs, type Draft } from '../src/studio/project.ts'
import { parseVCD, type Trace, type Signal } from '../src/vcd.ts'

after(stopHDL)
async function simulate(draft: Draft) {
  const result = await runHDL(runInputs(draft))
  assert.equal(result.ok, true, result.log)
  assert.ok(result.vcd)
  return parseVCD(result.vcd)
}

function example(req: string, ack: string, rst = '0'.repeat(req.length)): Trace {
  const sig = (id: string, levels: string, tick = 10): Signal => ({
    id,
    path: id,
    name: id,
    width: 1,
    changes: [...levels].map((value, i) => ({ time: i * tick, value })),
  })
  return {
    timescale: '1ns',
    end: req.length * 10 - 1,
    times: [],
    signals: [sig('clk', '01'.repeat(req.length), 5), sig('req', req), sig('ack', ack), sig('rst', rst)],
  }
}
function run(trace: Trace, rule = '1 expect ack=1') {
  return evaluate(trace, 'clock clk posedge before\ndisable rst=1\nR: if req=1 -> ' + rule).rules[0]
}

test('AXI4-Stream backpressure: actual Icarus trace, both interfaces, all 6 invariants', async () => {
  const trace = await simulate(streamLab.design)
  const report = evaluate(trace, streamRules)
  assert.equal(report.passed, true)
  assert.equal(report.samples, 46)
  assert.equal(report.masked, 2)
  assert.deepEqual(
    report.rules.map((r) => r.hits),
    [11, 11, 11, 10, 10, 10],
  )
  assert.ok(report.rules.every((r) => r.coverage === 100))
  const out = JSON.stringify({ version: 1, source: streamRules, report: { passed: false } })
  assert.deepEqual(evaluate(trace, out), report)
})

test('an injected overwrite fails M DATA on four exact edges and leaves the source clean', async () => {
  const p = streamLab.design,
    files = injectFault(p, true)
  assert.ok(files)
  const report = evaluate(await simulate({ ...p, files }), streamRules)
  assert.equal(report.status, 'fail')
  const failing = report.rules.filter((r) => r.failures)
  assert.equal(failing.length, 1)
  assert.equal(failing[0].name, 'M · DATA')
  const errors = failing[0].events.filter((e) => e.outcome === 'failure')
  assert.deepEqual(
    errors.map((e) => e.time),
    [75, 175, 245, 345],
  )
  assert.equal(errors[0].trigger, 65)
  assert.equal(errors[0].expected, '0xA102')
  assert.equal(errors[0].actual, '0xA103')
})

test('FIFO backpressure includes overlapping requests, bus bit selects and a latency histogram', async () => {
  const report = evaluate(await simulate(advanced.find((s) => s.id === 'fifo')!.design), fifoRules)
  assert.equal(report.status, 'pass')
  assert.deepEqual(
    report.rules.map((r) => r.hits),
    [6, 6, 3, 8],
  )
  assert.deepEqual(report.rules[2].latencies, { 1: 2, 2: 1 })
})

test('rising and falling edges use resolved pre-edge or post-edge values, not the initial clock level', () => {
  const tr = example('100', '000')
  tr.signals[2].changes = [
    { time: 0, value: '0' },
    { time: 5, value: '1' },
  ]
  const check = (edge: string) => evaluate(tr, 'clock clk ' + edge + '\nR: if req=1 -> 0 expect ack=1')
  assert.equal(check('posedge before').status, 'fail')
  assert.equal(check('posedge after').status, 'pass')
  assert.equal(check('negedge before').rules[0].events[0].time, 10)
  assert.equal(check('negedge after').status, 'uncovered')
  assert.equal(check('negedge after').samples, 2)
})

test('an early hit settles expect, while hold and stable check every included cycle', () => {
  const trace = example('1000', '1101')
  assert.equal(run(trace, '1..3 expect ack=1').hits, 1)
  for (const text of ['1..3 hold ack=1', '1..3 stable ack']) {
    const r = run(trace, text)
    assert.equal(r.events[0].time, 25)
    assert.equal(r.failures, 1)
  }
  assert.equal(run(trace, '3 stable ack').hits, 1)
  assert.equal(run(trace, '1..3 known ack').hits, 1)
})

test('X and Z remain unknown, false dominates conjunction, late success resolves uncertain expect', () => {
  const trace = example('100', '0x1')
  assert.equal(run(trace, '1..2 expect ack=1').hits, 1)
  assert.equal(run(trace, '1..2 hold ack=1').status, 'unknown')
  assert.equal(run(trace, '1 known ack').unknown, 1)
  assert.equal(run(example('100', '0z0'), '1..2 expect ack=1').status, 'unknown')
  assert.equal(run(example('100', '0x0'), '1..2 hold ack=1').status, 'fail')
  assert.equal(run(example('x00', '010')).uncertain, 1)
  assert.equal(run(example('100', 'z00'), '1 stable ack').status, 'unknown')
  assert.equal(
    evaluate(example('x00', '000'), 'clock clk posedge before\nR: if req=1 & ack=1 -> 1 expect ack=1')
      .status,
    'uncovered',
  )
})

test('reset cancels outstanding obligations before the window opens and never grants a pass', () => {
  const reset = run(example('1100', '0000', '0100'), '3 expect ack=1')
  assert.equal(reset.triggered, 1)
  assert.equal(reset.aborted, 1)
  assert.equal(reset.status, 'uncovered')
  assert.equal(reset.coverage, 0)
  assert.equal(run(example('100', '000', '0x0')).status, 'unknown')
  assert.equal(run(example('000', '000')).status, 'uncovered')
  assert.equal(run(example('001', '000')).status, 'pending')
})

test('a truncated window cannot report failure, but a witnessed hold violation is final', () => {
  const trace = example('010', '000')
  assert.equal(run(trace, '1..5 expect ack=1').pending, 1)
  assert.equal(run(trace, '1..5 hold ack=1').failures, 1)
  const mixed = run(example('101', '010'))
  assert.equal(mixed.coverage, 50)
  assert.equal(mixed.status, 'pending')
})

test('capped evidence preserves late failures with exact aggregate counts', () => {
  const n = eventLimit * 2
  const r = run(example('1'.repeat(n), '1'.repeat(n - 1) + '0'), '0 expect ack=1')
  assert.equal(r.hits, n - 1)
  assert.equal(r.failures, 1)
  assert.equal(r.events.length, eventLimit + 1)
  assert.equal(r.events.at(-1)?.time, n * 10 - 5)
})

test('reject invalid syntax, bad ranges, missing nets, unknown clocks and excessive work', () => {
  const tr = example('000', '000')
  for (const text of [
    '1..0 expect ack=1',
    '4097 stable req',
    '1 expect ack=2',
    '1 expect ack[2]=1',
    '1 expect absent=0',
    '-1 hold ack=0',
    '1..2 expect ack=X',
  ]) {
    assert.throws(() => run(tr, text))
  }
  assert.throws(() => evaluate(tr, 'clock clk posedge before'))
  assert.throws(() => evaluate(tr, '{"version":2}'))
  tr.signals[0].changes[1].value = 'x'
  assert.throws(() => run(tr), /Clock contains/)
  assert.throws(() => run(example('1'.repeat(4000), '0'.repeat(4000)), '4096 expect ack=1'), /budget/)
})
