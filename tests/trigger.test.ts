import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { parseVCD, type Trace, type Signal } from '../src/vcd.ts'
import {
  blockedChange,
  nextAfterTimeout,
  scan,
  starter,
  signature,
  span,
  term,
  validConfig,
  jsonReport,
  type TriggerConfig,
  type Term,
} from '../src/trigger/engine.ts'
import { readPresets, restore, fits, clearTriggerPresets, storePresets } from '../src/trigger/presets.ts'
import { injectFault, streamLab } from '../src/stream/index.ts'
import { runInputs } from '../src/studio/project.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
after(stopHDL)
function signal(id: string, values: string[], start = 0, delta = 10): Signal {
  return {
    id,
    name: id,
    path: id,
    width: values[0].length,
    changes: values.map((value, i) => ({ value, time: start + i * delta })),
  }
}
function design(a: string, b: string, start = 0): Trace {
  assert.equal(a.length, b.length)
  return {
    signals: [
      signal('clk', [...'01'.repeat(a.length)], 0, 5),
      signal('a', [...a], start),
      signal('b', [...b], start),
    ],
    timescale: '10ps',
    end: a.length * 10,
    times: [],
  }
}
function run(a: string, b: string, q: Partial<TriggerConfig> = {}) {
  const trace = design(a, b)
  return scan(trace, { ...starter(trace), a: [term('a')], b: [term('b')], ...q })
}
test('AXI clocked captures identify four releases and one timeout on the actual Icarus output', async () => {
  const sim = await runHDL(runInputs(streamLab.design))
  assert.ok(sim.ok && sim.vcd, sim.log)
  const trace = parseVCD(sim.vcd)
  const q = starter(trace),
    r = scan(trace, q)
  assert.equal(q.watch, 'tb.m_data')
  assert.equal(r.edges.length, 46)
  assert.deepEqual(r.counts, { hit: 4, timeout: 1, unknown: 0, pending: 0 })
  const report = jsonReport(trace, q, r)
  assert.deepEqual(
    report.captures.map(({ arm, stop }) => [arm, stop]),
    [
      [65, 95],
      [115, 125],
      [165, 185],
      [235, 265],
      [335, 345],
    ],
  )
  assert.deepEqual(nextAfterTimeout(r, q, r.captures[3]), { distance: 4, edge: 275 })
  assert.equal(report.firstUnknownASample, 4)
  assert.equal(report.captures[0].sampleA, 64)
  assert.equal(report.captures[0].sampleStop, 94)
  assert.deepEqual(span(trace, r, r.captures[0], q.hold), { start: 34, end: 125, time: 95 })
  assert.deepEqual(
    r.rows.map((s) => s.id),
    ['tb.clk', 'tb.m_valid', 'tb.m_ready', 'tb.m_data'],
  )
  assert.equal(scan(trace, { ...q, window: 4 }).counts.hit, 5)
  assert.equal(scan(trace, { ...q, b: [] }).counts.hit, 11)
  assert.equal(scan(trace, blockedChange(trace)!).counts.hit, 0)
})
test('the blocked change preset locates the exact four corruptions in the faulty AXI trace', async () => {
  const { design } = streamLab
  const result = await runHDL(runInputs({ ...design, files: injectFault(design, true)! }))
  assert.ok(result.ok && result.vcd, result.log)
  const trace = parseVCD(result.vcd)
  const query = blockedChange(trace)!
  const r = scan(trace, query)
  assert.deepEqual(
    jsonReport(trace, query, r)
      .captures.filter((c) => c.kind === 'hit')
      .map((c) => c.sampleStop),
    [74, 174, 244, 344],
  )
  const noData = { ...trace, signals: trace.signals.filter((s) => s.id !== 'tb.m_data') }
  assert.equal(blockedChange(noData), undefined)
})
test('windows are non-overlapping, exclude A, include the deadline and keep incomplete tails', () => {
  const r = run('11111111', '10011000')
  assert.deepEqual(r.captures, [
    { arm: 0, stop: 3, kind: 'hit' },
    { arm: 4, stop: 7, kind: 'timeout' },
  ])
  assert.deepEqual(run('010', '100').captures, [{ arm: 1, stop: 2, kind: 'pending' }])
  assert.deepEqual(run('01', '11').captures, [{ arm: 1, stop: 1, kind: 'pending' }])
  assert.deepEqual(run('1111111', '0100011', { holdoff: 2 }).captures, [
    { arm: 0, stop: 1, kind: 'hit' },
    { arm: 4, stop: 5, kind: 'hit' },
  ])
})
test('consecutive qualification, holdoff, interrupted streaks and tail count are independent', () => {
  const r = run('11x1111101', '0000000000', { b: [], hold: 3, holdoff: 1 })
  assert.equal(r.unknownA, 1)
  assert.deepEqual(r.captures, [{ arm: 5, stop: 5, kind: 'hit' }])
  assert.equal(r.partialA, 1)
  assert.equal(run('1111111', '0000000', { b: [], hold: 2, holdoff: 1 }).counts.hit, 2)
})
test('uncertain B cannot prove a timeout, a later definite hit is retained with an earlier unknown marker', () => {
  const r = run('1000100010', '0x000z010z')
  assert.deepEqual(r.captures, [
    { arm: 0, stop: 3, kind: 'unknown', firstUnknown: 1 },
    { arm: 4, stop: 7, kind: 'hit', firstUnknown: 5 },
    { arm: 8, stop: 9, kind: 'pending', firstUnknown: 9 },
  ])
})
test('unknown, explicit X/Z, masked and signed comparisons on buses respect competing false terms', () => {
  const trace = design('111011', '000000')
  trace.signals.push(signal('bus', ['x1z1', '10z1', '1111', 'x111', 'x011', '0101']))
  function result(value: string, op: Term['op'] = 'eq', and = false) {
    const r = scan(trace, {
      ...starter(trace),
      a: [{ signal: 'bus', value, op }, ...(and ? [term('a')] : [])],
    })
    return [r.captures.map((c) => c.arm), r.unknownA]
  }
  assert.deepEqual(result('0b?1?1'), [[0, 2, 3, 5], 0])
  assert.deepEqual(result('0bx1z1'), [[0], 0])
  assert.deepEqual(result('0xf'), [[2], 2])
  assert.deepEqual(result('-1'), [[2], 2])
  assert.deepEqual(result('15', 'ne'), [[1, 4, 5], 2])
  assert.deepEqual(result('15', 'eq', true), [[2], 1])
  assert.deepEqual(result('', 'unknown'), [[0, 1, 3, 4], 0])
  assert.deepEqual(result('', 'change'), [[], 5])
  assert.throws(() => result('0x10'), /4-bit/)
  assert.throws(() => result('', 'rise'), /1-bit/)
})
test('edge comparisons use adjacent sample values including X/Z, never implicit first-sample transitions', () => {
  const r = (op: Term['op']) =>
    run('0110x1z0', '00000000', { a: [{ signal: 'a', op, value: '' }], b: [] })
  assert.deepEqual(
    r('rise').captures.map((c) => c.arm),
    [1],
  )
  assert.deepEqual(
    r('fall').captures.map((c) => c.arm),
    [3],
  )
  assert.equal(r('change').unknownA, 4)
  assert.equal(r('change').counts.hit, 2)
})
test('phase resolves same-tick updates, edge polarity changes sampling ticks, report preserves original timescale', () => {
  const trace = design('0101', '0000', 5)
  const q = { ...starter(trace), a: [term('a')] }
  assert.deepEqual(
    scan(trace, q).captures.map((c) => c.arm),
    [2],
  )
  assert.equal(scan(trace, q).unknownA, 1)
  const post = { ...q, phase: 'after' } as const
  const r = scan(trace, post)
  assert.deepEqual(
    r.captures.map((c) => c.arm),
    [1, 3],
  )
  const json = jsonReport(trace, post, r)
  assert.equal(json.timescale, '10ps')
  assert.equal(json.captures[0].sampleA, 15)
  assert.deepEqual(scan(trace, { ...q, edge: 'negedge' }).edges, [10, 20, 30])
  assert.deepEqual(span(trace, r, r.captures[1], 1), { start: 4, end: 40, time: 35 })
})
test('invalid clocks, absent signals, malformed settings and excessive work fail closed', () => {
  const trace = design('1000', '1111'),
    q = starter(trace)
  assert.equal(validConfig(q), true)
  for (const bad of [
    { a: [] },
    { a: [term('a'), term('b'), term('a'), term('b')] },
    { window: -1 },
    { hold: 0 },
    { holdoff: 4097 },
    { edge: 'fall' },
    { phase: 'bogus' },
    { clock: {} },
    { b: [null] },
    { a: [{ ...term('a'), op: 'eval' }] },
  ])
    assert.equal(validConfig({ ...q, ...bad }), false)
  assert.throws(() => scan(trace, { ...q, watch: 'missing' }), /absent/)
  assert.throws(() => scan(trace, { ...q, clock: 'b' }), /No edges/)
  trace.signals[0].changes[3].value = 'x'
  assert.throws(() => scan(trace, q), /X\/Z/)
  const large = design('1'.repeat(5000), '0'.repeat(5000))
  large.signals.push(signal('wide', ['1'.repeat(4096)]))
  assert.throws(() => scan(large, { ...q, a: [term('wide')] }), /16 Mibit/)
})
test('saved trigger shapes reject changed bus order and damaged storage, no throwing without storage', () => {
  const trace = design('1010', '0101')
  trace.signals.push({ ...signal('data', ['01']), range: [1, 0] })
  const q = { ...starter(trace), watch: 'data' }
  const item = { title: 'ready', shape: signature(trace, q), settings: q }
  assert.deepEqual(restore(JSON.stringify([item, item, { ...item, settings: null }])), [item])
  assert.deepEqual(restore('{'), [])
  assert.equal(fits(trace, item), true)
  trace.signals[3].range = [0, 1]
  assert.equal(fits(trace, item), false)
  const key = 'trigger-test-' + Date.now()
  const saved = storePresets(key, [], [item])
  if (saved === 'ok') {
    assert.deepEqual(readPresets(key), [item])
    assert.equal(storePresets(key, [], [item]), 'conflict')
  } else assert.equal(saved, 'storage')
  clearTriggerPresets(key)
  assert.deepEqual(readPresets(key), [])
})
