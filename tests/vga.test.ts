import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseVCD, type Signal } from '../src/vcd.ts'
import { decodeVga, detectVga, frameAt, type VgaPins } from '../src/vga.ts'

function signal(name: string, values: string[], scope = 'tb'): Signal {
  const path = scope + '.' + name
  return {
    name,
    path,
    id: path,
    width: values[0].length,
    changes: values.map((value, time) => ({ time, value })),
  }
}

function pins(): VgaPins {
  return {
    clk: signal('pclk', [...'01010101']),
    hsync: signal('hsync', ['1']),
    vsync: signal('vsync', ['1']),
    r: signal('r', ['00', '01', '10', '11']),
    g: signal('g', ['1']),
    b: signal('b', [...'00000x0z']),
  }
}

test('selects a consistent scope and favours the pixel clock over the system clock', () => {
  const signals = [
    signal('VGA_HS', ['1'], 'other'),
    signal('clk', ['1']),
    signal('VGA_HS', ['1']),
    signal('VGA_VS', ['1']),
    signal('PIXEL_CLK', ['1']),
    signal('VGA_R', ['0000']),
    signal('VGA_G', ['0000']),
    signal('VGA_B', ['0000']),
  ]
  const detected = detectVga(signals)
  assert.equal(detected?.clk.name, 'PIXEL_CLK')
  assert.equal(detected?.hsync.path, 'tb.VGA_HS')
  const top = ['clk', 'hs', 'vs', 'r', 'g', 'b'].map((name) => signal(name, ['0'], 'top'))
  assert.equal(detectVga([...top, ...signals])?.clk.name, 'PIXEL_CLK')
  assert.equal(detectVga(signals.slice(0, -1)), undefined)
})

test('samples settled RGB at rising edges, scales each channel and marks unknowns', () => {
  const [frame] = decodeVga(pins())
  assert.deepEqual(
    [...frame.pixels],
    [85, 255, 0, 255, 255, 255, 0, 255, 255, 0, 255, 255, 255, 0, 255, 255],
  )
})

test('blanks sync intervals and preserves partial frames without stale samples', () => {
  const input = pins()
  input.hsync = signal('hsync', [...'111001'])
  const [frame] = decodeVga(input)
  assert.equal(frame.width, 2)
  assert.equal(frame.height, 2)
  assert.equal(frame.pixels[7], 0)
  input.vsync = signal('vsync', [...'111001'])
  const frames = decodeVga(input)
  assert.equal(frames.length, 2)
  assert.equal(frameAt(frames, 0), frames[0])
  assert.equal(frameAt(frames, 4), frames[0])
  assert.equal(frameAt(frames, 5), frames[1])
  assert.equal(frameAt([], 5), undefined)
})

test('rejects invalid pins, blank traces, oversized rows and unsafe crop dimensions', () => {
  const input = pins()
  assert.throws(() => decodeVga({ ...input, clk: input.r }), /single-bit/)
  assert.throws(() => decodeVga({ ...input, vsync: signal('vs', ['x']) }), /No VGA pixels/)
  assert.throws(() => decodeVga(input, { x: -1, y: 0, width: 1, height: 1 }), /crop/)
  assert.throws(() => decodeVga(input, { x: 0, y: 0, width: 4096, height: 4096 }), /too large/)
  assert.throws(
    () => decodeVga({ ...input, clk: signal('pclk', [...'01'.repeat(4097)]) }),
    /4096 samples/,
  )
})

test('decodes the simulated raster and crops the test pattern by coordinates', () => {
  const text = readFileSync(new URL('../public/examples/raster.vcd', import.meta.url), 'utf8')
  const detected = detectVga(parseVCD(text).signals)
  assert.ok(detected)
  const frames = decodeVga(detected)
  assert.deepEqual(
    frames.map((f) => [f.width, f.height, f.start]),
    [
      [48, 30, 495],
      [48, 30, 15685],
      [48, 30, 30875],
    ],
  )
  assert.notDeepEqual(frames[0].pixels, frames[1].pixels)
  const swatch = decodeVga(detected, { x: 18, y: 24, width: 1, height: 1 })
  assert.deepEqual([...swatch[0].pixels], [85, 238, 187, 255])
})
