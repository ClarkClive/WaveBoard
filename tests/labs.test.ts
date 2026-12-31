import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { advanced } from '../src/labs/advanced.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, inputFiles, putEvent, runInputs, unpack } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'

after(stopHDL)

for (const { id, design } of advanced) {
  test(`${id} lab survives ZIP export, passes its self-test and satisfies all waveform checks`, async () => {
    const restored = unpack(archive(design))
    assert.deepEqual(runInputs(restored), runInputs(design))
    const result = await runHDL(runInputs(restored))
    assert.equal(result.ok, true, result.log)
    assert.match(result.log, /PASS/)
    assert.ok(result.vcd)
    const trace = parseVCD(result.vcd)
    assert.equal(trace.timescale, '1ns')
    assert.equal(trace.end, restored.duration)
    assert.ok(restored.checks.length >= 3)
    for (const check of restored.checks) {
      const verdict = checkTrace(trace, check)
      assert.ok(
        verdict.passed,
        `${check.signal} at ${verdict.time}: ${verdict.reason} ${verdict.actual}`,
      )
    }
  })

  test(`${id} synthesizes without the testbench or stimulus`, async () => {
    const files = inputFiles(design, true)
    assert.equal(files['tb.v'], undefined)
    assert.equal(files['wb_stim.vh'], undefined)
    const { result } = await synthesize(files, design.top, (_, en) => en)
    assert.equal(result.root, design.top)
    assert.ok(result.modules.every((module) => module.cells > 0))
    if (id === 'fifo') assert.ok(result.modules.some((module) => module.name === 'fifo4'))
  })
}

function lab(id: string) {
  const sample = advanced.find((item) => item.id === id)
  assert.ok(sample)
  return structuredClone(sample.design)
}

test('CPU starter self-test catches incorrect RTL arithmetic', async () => {
  const request = runInputs(lab('cpu'))
  request.files['tiny_cpu.v'] = request.files['tiny_cpu.v'].replace('a <= a + b;', 'a <= a - b;')
  const result = await runHDL(request)
  assert.equal(result.ok, false)
  assert.equal(result.stage, 'run')
  assert.match(result.log, /Incorrect partial sum/)
})

test('UART latches the byte at start and transmits exactly ten 40 ns symbols', async () => {
  const design = lab('uart')
  design.stimulus = putEvent(design.stimulus, { time: 0, port: 'sw', value: 0x96 })
  const result = await runHDL(runInputs(design))
  assert.equal(result.ok, true, result.log)
  assert.ok(result.vcd)
  const { signals } = parseVCD(result.vcd)
  const tx = signals.find((s) => s.path === 'tb.tx')
  assert.ok(tx)
  const receive = (start: number) =>
    Array.from({ length: 10 }, (_, i) => valueAt(tx, start + 40 * i + 20)).join('')
  assert.equal(receive(55), '0011010011') // 0, 0x96 LSB first, 1
  assert.equal(receive(505), '0001111001') // 0, 0x3c LSB first, 1
})

test('FIFO preserves arrival order even with two simultaneous reads and writes while full', async () => {
  const design = lab('fifo')
  design.stimulus = putEvent(design.stimulus, { time: 70, port: 'sw', value: 0xab })
  const result = await runHDL(runInputs(design))
  assert.equal(result.ok, true, result.log)
  const bytes = Array.from(result.log.matchAll(/Read ([0-9a-f]+)/gi), (match) => match[1])
  assert.deepEqual(bytes, ['11', '22', '33', '44', 'ab', '66'])
})
