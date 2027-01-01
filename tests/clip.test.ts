import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseVCD, valueAt, type Trace } from '../src/vcd.ts'
import { clipVCD, bounds } from '../src/clip/clip.ts'
import { activityColumns, diagram, plotTick, graduations } from '../src/clip/diagram.ts'

const trace = parseVCD(String.raw`
$timescale 10 ps $end
$scope module tb $end
$var wire 4 a bus [0:3] $end
$var wire 1 b clk $end
$scope module \inner.scope $end
$var wire 4 a \out[1] [3:0] $end
$var wire 1 b \other [2] $end
$upscope $end $upscope $end
$enddefinitions $end
#0
0b
#3
b0001 a
1b
#6
bzzzx a
0b
#8
b1111 a
b0101 a
1b
#11
zb
#15
bxxxx a
#20
`)
const segment = { trace, rows: trace.signals, start: 3, end: 15, time: 8, mark: 3 }
test('every inclusive window retains both boundaries, aliases, X/Z and direction after a VCD round trip', () => {
  for (let start = 0; start < trace.end; start++)
    for (let end = start + 1; end <= trace.end; end++) {
      const file = clipVCD({ ...segment, start, end })
      const out = parseVCD(file)
      assert.equal(out.end, end - start)
      assert.equal(out.timescale, '10ps')
      assert.equal(out.signals.length, 4)
      for (const before of trace.signals) {
        const after = out.signals.find((s) => s.path === before.path)!
        assert.deepEqual(after.range, before.range)
        assert.equal(after.pin, before.pin)
        for (let i = start; i <= end; i++) assert.equal(valueAt(after, i - start), valueAt(before, i))
      }
    }
})
test('clip exports only requested channels with both first and last values, never the whole trace', () => {
  const data = clipVCD({ ...segment, rows: [trace.signals[0]] })
  assert.equal(data.includes('clk'), false)
  assert.ok(data.includes('source ticks 3 through 15'))
  assert.deepEqual(
    parseVCD(data).signals[0].changes.map((v) => v.value),
    ['0001', 'zzzx', '0101', 'xxxx'],
  )
})
test('reject invalid windows and oversized event output before expansion', () => {
  for (const [start, end] of [
    [0, 0],
    [-1, 1],
    [1.1, 2],
    [8, 3],
    [0, 21],
    [NaN, 10],
  ])
    assert.throws(() => clipVCD({ ...segment, start, end }), /window/)
  assert.throws(() => clipVCD({ ...segment, rows: [] }), /channels/)
  const many = {
    ...trace.signals[0],
    width: 4096,
    changes: Array.from({ length: 3100 }, (_, time) => ({ time, value: '0' })),
  }
  const s = { rows: [many], trace: { ...trace, end: 3099 }, start: 0, end: 3099 }
  assert.equal(bounds(s).large, true)
  assert.throws(() => clipVCD(s), /size/)
  assert.throws(() => clipVCD({ ...segment, rows: [{ ...many, name: 'bad $end' }] }), /signal/)
})
test('SVG escapes text, labels source times and represents both markers without external resources', () => {
  const drawing = diagram({
    ...segment,
    title: '<script>&',
    note: '"abc"\\' + String.fromCharCode(0xd800),
    paper: true,
  })
  assert.ok(drawing.svg.includes('&lt;script&gt;&amp;'))
  assert.doesNotMatch(drawing.svg, /<script|href=|NaN|Infinity|undefined/)
  assert.match(drawing.svg, /Δ 50 ps/)
  assert.match(drawing.svg, /30 ps/)
  assert.match(drawing.svg, /150 ps/)
  assert.equal(drawing.dense, false)
  encodeURIComponent(drawing.svg)
})
test('dense waveform never makes a false claim of a stable level', () => {
  const many = {
    ...trace.signals[1],
    changes: Array.from({ length: 1200 }, (_, time) => ({ time, value: String(time % 2) })),
  }
  const src: Trace = { ...trace, signals: [many], end: 1199 }
  const d = diagram({
    ...segment,
    trace: src,
    rows: [many],
    start: 0,
    end: 1199,
    title: '',
    note: '',
    paper: false,
  })
  assert.equal(d.dense, true)
  assert.match(d.svg, /ACTIVITY/)
})

test('marker placement and ticks stay aligned at the plot edges and for large offsets', () => {
  assert.equal(plotTick(250 / 1260, 65, 95), 65)
  assert.equal(plotTick(1216 / 1260, 65, 95), 95)
  assert.equal(plotTick(733 / 1260, 65, 95), 80)
  assert.deepEqual(graduations(45, 135, 6), [50, 60, 70, 80, 90, 100, 110, 120, 130])
  const edge = Number.MAX_SAFE_INTEGER
  assert.deepEqual(graduations(edge - 1, edge, 22), [edge - 1, edge])
})

test('activity binning matches a direct scan without visiting every event', () => {
  const changes = Array.from({ length: 100000 }, (_, i) => ({ time: 10 * i + 1, value: String(i % 2) }))
  const s = { ...trace.signals[1], changes }
  const cols = (t: number) => Math.round(25000 + (96600 * t) / 1000000) / 100
  let calls = 0
  const observed = activityColumns(s, 733, 90123, (t) => {
    calls++
    return cols(t)
  })
  const expected = Array.from(
    new Set(changes.slice(733, 90123).map((row) => Math.round(cols(row.time)))),
  )
  assert.deepEqual(observed, expected)
  assert.ok(calls < 20000)
})
