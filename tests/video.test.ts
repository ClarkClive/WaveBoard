import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { video } from '../src/labs/video.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, unpack, runInputs, inputFiles } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { diagramOf } from '../src/synthesis/netlist.ts'
import { parseVCD } from '../src/vcd.ts'
import { detectVga, decodeVga, type VgaFrame } from '../src/vga.ts'

after(stopHDL)
const { design } = video[0]
const t = (_: string, en: string) => en
function pixel(frame: VgaFrame, x: number, y: number) {
  const start = (y * frame.width + x) * 4
  return [...frame.pixels.slice(start, start + 4)]
}

test('Icarus renders the sunset, night and beacon frames with a travelling sailboat', async () => {
  const restored = unpack(archive(design))
  const run = await runHDL(runInputs(restored))
  assert.ok(run.ok, run.log)
  assert.match(run.log, /PASS.*15552 visible pixels/)
  assert.ok(run.vcd && run.vcd.length < 1_000_000)
  const trace = parseVCD(run.vcd)
  assert.equal(trace.end, restored.duration)
  for (const check of restored.checks)
    assert.ok(checkTrace(trace, check).passed, check.signal + ' @ ' + check.at)
  const pins = detectVga(trace.signals)
  assert.ok(pins)
  const frames = decodeVga(pins)
  assert.equal(frames.length, 3)
  frames.forEach((frame, index) => {
    assert.equal(frame.width, 96)
    assert.equal(frame.height, 54)
    assert.deepEqual(pixel(frame, 37 + 12 * index, 35), [51, 34, 34, 255]) // Mast
    assert.deepEqual(pixel(frame, 39 + 12 * index, 26), [255, 51, 68, 255]) // Flag
  })
  assert.deepEqual(pixel(frames[0], 0, 0), [102, 68, 153, 255])
  assert.deepEqual(pixel(frames[1], 0, 0), [17, 17, 51, 255])
  assert.deepEqual(pixel(frames[1], 16, 14), [68, 119, 153, 255])
  assert.deepEqual(pixel(frames[2], 16, 14), [255, 255, 238, 255])
})

test('holding KEY1 with an unchanged sky keeps the entire image stable', async () => {
  const run = await runHDL(runInputs({ ...design, stimulus: [{ port: 'key', time: 0, value: 2 }] }))
  assert.ok(run.ok && run.vcd, run.log)
  const pins = detectVga(parseVCD(run.vcd).signals)
  assert.ok(pins)
  const frames = decodeVga(pins)
  assert.equal(frames.length, 3)
  assert.deepEqual(frames[0].pixels, frames[2].pixels)
})

test('all five harbor modules synthesize and fit within the schematic bounds', async () => {
  const files = inputFiles(design, true)
  const rtl = await synthesize(files, design.top, t)
  assert.equal(rtl.result.root, 'harbor')
  assert.equal(rtl.result.modules.length, 5)
  for (const mod of rtl.result.modules) {
    const diagram = diagramOf(rtl.design, mod.name, files, t)
    assert.ok(diagram.nodes.length > 0)
    assert.ok(diagram.links.length > 0)
  }
})
