import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analyzeStream,
  injectFault,
  streamLab,
  streamMode,
  streamCsv,
  streamFaultLine,
} from '../src/stream/index.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { archive, unpack, runInputs, inputFiles, type Draft } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { parseVCD, valueAt, type Trace } from '../src/vcd.ts'

after(stopHDL)
const { design } = streamLab
async function simulate(p: Draft) {
  const run = await runHDL(runInputs(p))
  assert.ok(run.ok && run.vcd, run.log)
  const trace = parseVCD(run.vcd)
  const report = analyzeStream(trace)
  assert.ok(report)
  return { run, trace, report }
}

test('Icarus self-check, ZIP round trip and independent beat timings on four deterministic bursts', async () => {
  const project = unpack(archive(design))
  assert.equal(streamMode(project), 'clean')
  assert.deepEqual(runInputs(project), runInputs(design))
  const { run, trace, report: r } = await simulate(project)
  assert.equal(trace.timescale, '1ns')
  assert.equal(trace.end, project.duration)
  assert.match(run.log, /PASS 24 beats, 4 packets/)
  for (const c of project.checks) assert.ok(checkTrace(trace, c).passed, c.signal)
  assert.equal(r.status, 'pass')
  assert.deepEqual(r.errors, [])
  assert.equal(r.width, 16)
  assert.equal(r.cycles, 44)
  assert.equal(r.accepted, 24)
  assert.equal(r.emitted, 24)
  assert.equal(r.packets, 4)
  assert.equal(r.stalls, 11)
  assert.equal(r.sourceStalls, 10)
  assert.equal(r.throughput, 24 / 44)
  assert.deepEqual(r.latency, { min: 2, max: 6, mean: 2.875 })
  assert.equal(Math.max(...r.samples.map((s) => s.depth)), 2)
  assert.deepEqual(
    r.samples.filter((s) => s.m.state === 'blocked').map((s) => s.cycle),
    [4, 5, 6, 9, 14, 15, 21, 22, 23, 24, 31],
  )
  assert.deepEqual(
    r.transactions.filter((tx) => tx.input?.last === '1').map((tx) => tx.index),
    [4, 11, 15, 23],
  )
  const payloads = [5, 7, 4, 8].flatMap((length, k) =>
    Array.from({ length }, (_, i) => '0x' + (0xa100 + 0x1100 * k + i).toString(16).toUpperCase()),
  )
  assert.deepEqual(
    r.transactions.map((tx) => tx.output?.data),
    payloads,
  )
  assert.deepEqual(
    r.transactions.map((tx) => tx.input?.data),
    payloads,
  )
  assert.ok(
    r.transactions.every((tx) => tx.match && tx.latency! >= 2 && tx.input?.last === tx.output?.last),
  )
  const tx = r.transactions[2]
  assert.equal(tx.input?.edge, 45)
  assert.equal(tx.output?.edge, 95)
  assert.equal(tx.latency, 5)
  const dout = trace.signals.find((s) => s.id === 'tb.m_data')!
  assert.equal(parseInt(valueAt(dout, tx.output!.time), 2), 0xa102)
  assert.equal(parseInt(valueAt(dout, tx.output!.edge), 2), 0xa103)
})

test('both gate variants synthesize as real sequential RTL without simulation sources', async () => {
  for (const enable of [false, true]) {
    const sources = inputFiles({ ...design, files: injectFault(design, enable)! }, true)
    assert.deepEqual(Object.keys(sources), ['axis_pipe.v'])
    const { result } = await synthesize(sources, 'axis_pipe', (_, en) => en)
    assert.equal(result.root, 'axis_pipe')
    assert.equal(result.modules.length, 1)
    assert.equal(result.modules[0].registerBits, 36)
  }
})

test('an actual stalled overwrite produces four hold violations and four ordered mismatches, then repairs exactly', async () => {
  const files = injectFault(design, true)!
  const bad = { ...design, files }
  assert.equal(streamMode(bad), 'fault')
  assert.equal(streamMode(design), 'clean')
  assert.match(files[0].text.split('\n')[streamFaultLine - 1], /advance \|\| mid_valid/)
  assert.deepEqual(files[1], design.files[1])
  const { run, trace, report: r } = await simulate(bad)
  assert.match(run.log, /HOLD at 75 expected=0a102 got=0a103/)
  assert.match(run.log, /FAIL sent=24 received=24 packets=4 errors=8/)
  assert.equal(r.status, 'fail')
  assert.equal(r.errors.length, 8)
  assert.deepEqual(r.errors[0], {
    kind: 'hold',
    side: 'm',
    cycle: 5,
    index: 2,
    time: 74,
    edge: 75,
    expected: '0xA102 / 0',
    actual: '0xA103 / 0',
  })
  assert.deepEqual(
    r.errors.filter((e) => e.kind === 'payload').map((e) => e.time),
    [94, 184, 274, 344],
  )
  assert.deepEqual(
    r.transactions.filter((tx) => !tx.match).map((tx) => tx.index),
    [2, 8, 12, 17],
  )
  assert.equal(r.transactions[2].latency, undefined)
  assert.equal(design.checks.filter((c) => checkTrace(trace, c).passed).length, 5)
  const rows = streamCsv(r)
    .trim()
    .split('\r\n')
    .map((s) => s.split(','))
  assert.equal(rows.length, 25)
  assert.ok(rows.every((row) => row.length === rows[0].length))
  assert.deepEqual(rows[3], [
    '2',
    '1',
    '2',
    '45',
    '44',
    '0xA102',
    '0',
    '1',
    '7',
    '95',
    '94',
    '0xA103',
    '0',
    '',
    '0',
    '1',
    '1ns',
    'fail',
  ])
  const fixed = injectFault(unpack(archive(bad)), false)!
  assert.deepEqual(fixed, design.files)
  assert.equal((await simulate({ ...bad, files: fixed })).report.status, 'pass')
})

test('the demonstrator never rewrites custom RTL, tests, extra files, roles or a changed top', () => {
  for (const p of [
    { ...design, top: 'mine' },
    { ...design, bench: 'mine' },
    { ...design, files: design.files.slice(0, 1) },
    { ...design, files: [...design.files, { name: 'data.hex', role: 'data' as const, text: '01' }] },
    { ...design, files: design.files.map((f) => ({ ...f, role: 'rtl' as const })) },
    ...[0, 1].flatMap((i) =>
      [false, true].map((enabled) => ({
        ...design,
        files: injectFault(design, enabled)!.map((f, n) =>
          i === n ? { ...f, text: f.text + '\n// user change' } : f,
        ),
      })),
    ),
  ]) {
    assert.equal(streamMode(p), undefined)
    assert.equal(injectFault(p, true), undefined)
    assert.equal(injectFault(p, false), undefined)
  }
})

// Independent 8-bit VCD fixture. Each entry is a stable half-cycle before
// an active rising edge. The analyzer must not rely on the lab's counters.
type Channel = [number, number, string, string]
const idle: Channel = [0, 1, 'xxxxxxxx', 'x']
const transfer: Channel = [1, 1, '00001111', '1']
const stall: Channel = [1, 0, '00001111', '1']
function capture(steps: [Channel, Channel][]): Trace {
  const names = [
    'clk',
    'rst',
    's_valid',
    's_ready',
    's_data',
    's_last',
    'm_valid',
    'm_ready',
    'm_data',
    'm_last',
  ]
  const ids = 'abcdefghij'
  let vcd = '$timescale 1ns $end\n$scope module tb $end\n'
  names.forEach(
    (n, i) => (vcd += '$var wire ' + (n.endsWith('data') ? 8 : 1) + ' ' + ids[i] + ' ' + n + ' $end\n'),
  )
  vcd += '$upscope $end\n$enddefinitions $end\n#0\n0a\n1b\n#5\n1a\n'
  for (const [i, [s, m]] of steps.entries()) {
    vcd += '#' + (10 + i * 10) + '\n0a\n0b\n'
    ;[...s, ...m].forEach(
      (v, j) => (vcd += (String(v).length > 1 ? 'b' + v + ' ' : String(v)) + ids[2 + j] + '\n'),
    )
    vcd += '#' + (15 + i * 10) + '\n1a\n'
  }
  return parseVCD(vcd)
}

test('blocked transfers are counted once, every bit of data and LAST is checked, and a source may not withdraw VALID', () => {
  const good = analyzeStream(
    capture([
      [stall, idle],
      [transfer, idle],
      [idle, stall],
      [idle, transfer],
    ]),
  )!
  assert.equal(good.status, 'pass')
  assert.equal(good.accepted, 1)
  assert.equal(good.emitted, 1)
  assert.equal(good.samples[0].s.state, 'blocked')
  assert.equal(good.transactions[0].latency, 2)
  const invalid = analyzeStream(
    capture([
      [stall, idle],
      [idle, idle],
      [transfer, idle],
      [idle, [1, 1, '00001111', '0']],
    ]),
  )!
  assert.equal(invalid.status, 'fail')
  assert.deepEqual(
    invalid.errors.slice(0, 2).map((e) => [e.side, e.kind, e.expected, e.actual]),
    [
      ['s', 'hold', '0x0F / 1', 'VALID=0'],
      ['m', 'payload', '0x0F / 1', '0x0F / 0'],
    ],
  )
  const extra = analyzeStream(
    capture([
      [idle, transfer],
      [transfer, idle],
    ]),
  )!
  assert.equal(extra.status, 'fail')
  assert.equal(extra.errors[0].kind, 'order')
  assert.equal(extra.transactions[0].match, false)
})

test('missing pins, unknowns, interrupted reset, empty and truncated captures never pass', () => {
  const noPins = capture([[transfer, idle]])
  noPins.signals.pop()
  assert.equal(analyzeStream(noPins), undefined)
  const duplicate = capture([[transfer, idle]])
  duplicate.signals.push(duplicate.signals[0])
  assert.equal(analyzeStream(duplicate), undefined)
  const badReset = capture([
    [transfer, idle],
    [idle, transfer],
  ])
  badReset.signals[1].changes.push({ time: 20, value: '1' })
  const unknownClock = capture([
    [transfer, idle],
    [idle, transfer],
  ])
  unknownClock.signals[0].changes[3].value = 'x'
  const noReset = capture([
    [transfer, idle],
    [idle, transfer],
  ])
  noReset.signals[1].changes = [{ time: 0, value: '0' }]
  const partial: Channel = [1, 1, '00001111', '0']
  const cases: [Trace, string][] = [
    [capture([[idle, idle]]), 'empty'],
    [
      capture([
        [transfer, idle],
        [idle, stall],
      ]),
      'pending',
    ],
    [
      capture([
        [partial, idle],
        [idle, partial],
      ]),
      'packet',
    ],
    [capture([[[1, 1, '00x01111', '1'], idle]]), 'unknown'],
    [
      capture([
        [transfer, idle],
        [idle, [1, 1, '00001111', 'z']],
      ]),
      'unknown',
    ],
    [badReset, 'reset'],
    [unknownClock, 'clock'],
    [noReset, 'missing-reset'],
  ]
  for (const [trace, issue] of cases) {
    const r = analyzeStream(trace)!
    assert.equal(r.status, 'inconclusive', issue)
    assert.equal(r.errors[0].kind, issue)
  }
})
