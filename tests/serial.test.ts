import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { serial } from '../src/labs/serial.ts'
import { decodeI2c, decodeSpi, hex } from '../src/protocols/decode.ts'
import { detectPins } from '../src/protocols/signals.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, inputFiles, putEvent, runInputs, unpack, type Draft } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'

after(stopHDL)

function lab(id: string) {
  const item = serial.find((s) => s.id === id)
  assert.ok(item)
  return structuredClone(item.design)
}

async function simulate(design: Draft) {
  const result = await runHDL(runInputs(design))
  assert.equal(result.ok, true, result.log)
  assert.match(result.log, /PASS/)
  assert.ok(result.vcd)
  const trace = parseVCD(result.vcd)
  assert.equal(trace.timescale, '1ns')
  assert.equal(trace.end, design.duration)
  return trace
}

for (const { id, design } of serial) {
  test(`${id} passes its built-in checks after ZIP round-trip`, async () => {
    const restored = unpack(archive(design))
    assert.deepEqual(runInputs(restored), runInputs(design))
    const trace = await simulate(restored)
    assert.ok(restored.checks.length >= 3)
    for (const check of restored.checks) {
      const verdict = checkTrace(trace, check)
      assert.ok(
        verdict.passed,
        `${check.signal} at ${verdict.time}: ${verdict.reason} ${verdict.actual}`,
      )
    }
  })

  test(`${id} RTL synthesizes separately from the peripheral model`, async () => {
    const files = inputFiles(design, true)
    assert.deepEqual(Object.keys(files), [design.top + '.v'])
    const { result } = await synthesize(files, design.top, (_, en) => en)
    assert.equal(result.root, design.top)
    assert.ok(result.modules.every((m) => m.cells > 0))
  })
}

test('SPI auto-detects mode 0 pins and a changed switch byte returns on the next transaction', async () => {
  for (const byte of [0xa6, 0x81]) {
    const design = lab('spi')
    design.stimulus = putEvent(design.stimulus, { time: 0, port: 'sw', value: byte })
    const trace = await simulate(design)
    const { protocol, pins } = detectPins(trace.signals)
    assert.equal(protocol, 'SPI')
    assert.ok(pins.clock && pins.cs && pins.mosi && pins.miso)
    assert.deepEqual(
      [pins.clock, pins.mosi, pins.miso, pins.cs].map((s) => s.path),
      ['tb.sclk', 'tb.mosi', 'tb.miso', 'tb.cs_n'],
    )
    const { rows } = decodeSpi({ ...pins, clock: pins.clock }, trace.end, {
      mode: 0,
      width: 8,
      lsbFirst: false,
      activeHigh: false,
    })
    assert.ok(rows.every((r) => !r.issues.length))
    const sent = '0x' + byte.toString(16).toUpperCase()
    assert.deepEqual(
      rows.map((r) => [r.start, r.end, hex(r.value), hex(r.reply)]),
      [
        [65, 205, sent, '0x96'],
        [265, 405, '0x3D', sent],
      ],
    )
  }
})

test('I²C auto-detects the open-drain bus, samples ACK and preserves the last accepted byte on NACK', async () => {
  for (const reject of [true, false]) {
    const design = lab('i2c')
    design.stimulus = putEvent(design.stimulus, { time: 550, port: 'key', value: reject ? 3 : 1 })
    const trace = await simulate(design)
    const { protocol, pins } = detectPins(trace.signals)
    assert.equal(protocol, 'I²C')
    assert.ok(pins.scl && pins.sda)
    assert.equal(pins.scl.path, 'tb.scl')
    assert.equal(pins.sda.path, 'tb.sda')
    const { rows } = decodeI2c(pins.scl, pins.sda, trace.end)
    assert.ok(rows.every((r) => !r.issues.length))
    assert.deepEqual(
      rows.map((r) => r.kind),
      ['START', 'ADDRESS', 'DATA', 'STOP', 'START', 'ADDRESS', 'DATA', 'STOP'],
    )
    assert.deepEqual(
      rows.filter((r) => r.value).map((r) => [r.start, hex(r.value), r.direction, r.ack]),
      [
        [75, '0x50', 'W', 'ACK'],
        [255, '0x5A', undefined, 'ACK'],
        [575, '0x50', 'W', 'ACK'],
        [755, '0xC3', undefined, reject ? 'NACK' : 'ACK'],
      ],
    )
    const led = trace.signals.find((s) => s.path === 'tb.led')
    assert.ok(led)
    assert.equal(hex(valueAt(led, trace.end)), reject ? '0x5A' : '0xC3')
  }
})
