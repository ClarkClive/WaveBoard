import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { runInputs } from '../src/studio/project.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'
import { detectVga, decodeVga } from '../src/vga.ts'
import { harbor, height, width, pixelTime } from '../src/discover/harbor.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { zlibSync } from 'fflate'
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// The homepage never needs a WASM download. Its previews come from real RGB
// samples for all four combinations of the two controls.
const pixels: Uint8ClampedArray[] = []
try {
  for (let mode = 0; mode < 4; mode++) {
    const draft = harbor(mode)
    const result = await runHDL(runInputs(draft))
    assert.ok(result.ok && result.vcd, result.log)
    const trace = parseVCD(result.vcd)
    const frames = decodeVga(detectVga(trace.signals)!)
    assert.equal(frames.length, 3)
    for (const [frame, f] of frames.entries()) {
      assert.equal(f.width, width)
      assert.equal(f.height, height)
      assert.equal(f.start + 10, pixelTime({ mode, frame, x: 0, y: 0 }))
      assert.equal(f.end, pixelTime({ mode, frame, x: 95, y: 53 }))
      const rgb = ['r', 'g', 'b'].map((id) => trace.signals.find((s) => s.id === 'tb.' + id)!)
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const tick = pixelTime({ mode, frame, x, y })
          for (let c = 0; c < 3; c++)
            assert.equal(parseInt(valueAt(rgb[c], tick), 2) * 17, f.pixels[4 * (y * width + x) + c])
        }
      pixels.push(f.pixels)
    }
    for (const check of draft.checks) assert.ok(checkTrace(trace, check).passed, JSON.stringify(check))
  }
  const raw = Buffer.concat(pixels.map((f) => Buffer.from(f)))
  const packed = Buffer.from(zlibSync(raw, { level: 9 })).toString('base64')
  const output =
    "// Icarus RGB captures. Regenerate with npm run capture.\nexport const captures =\n  '" +
    packed +
    "'\n"
  const path = 'src/discover/captures.ts'
  if (process.argv.includes('--check')) {
    const b64 = readFileSync(path, 'utf8').match(/'([A-Za-z0-9+/=]+)'/)?.[1]
    assert.equal(b64, packed, 'Outdated VGA capture. Run npm run capture.')
  } else writeFileSync(path, output)
  console.log('Checked 12 VGA frames and 24 waveform assertions across 4 lighting presets.')
} finally {
  stopHDL()
}
