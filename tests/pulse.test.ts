import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { pulseLab } from '../src/pulse/index.ts'
import { encodeWav, renderBar, sampleRate } from '../src/pulse/audio.ts'
import { decodeBar, phaseAt, stepAtPhase, type Bar } from '../src/pulse/engine.ts'
import { encodePattern, noteName, presets, readPattern, writePattern } from '../src/pulse/pattern.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, inputFiles, runInputs, unpack, type Draft } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { parseVCD, type Trace } from '../src/vcd.ts'

after(stopHDL)

async function simulate(design: Draft) {
  const result = await runHDL(runInputs(design))
  assert.equal(result.ok, true, result.log)
  assert.match(result.log, /PASS/)
  assert.ok(result.vcd)
  const trace = parseVCD(result.vcd)
  const decoded = decodeBar(trace, design.bench)
  assert.equal(decoded.ok, true)
  return { trace, bar: decoded.bar }
}

test('Pulse restores an editable ROM and 16-step RTL from ZIP and synthesizes without its bench', async () => {
  const design = unpack(archive(pulseLab.design))
  assert.deepEqual(runInputs(design), runInputs(pulseLab.design))
  const files = inputFiles(design, true)
  assert.deepEqual(Object.keys(files), ['pulse16.v', 'pattern.hex'])
  const { result } = await synthesize(files, design.top, (_, en) => en)
  assert.equal(result.root, design.top)
  assert.ok(result.modules.every((m) => m.cells > 0))
})

test('every preset is clocked out by Icarus with exact trigger times, lamp values and pitches', async () => {
  for (const preset of presets) {
    const design = structuredClone(pulseLab.design)
    design.files = writePattern(design.files, preset.words)
    const { bar, trace } = await simulate(design)
    assert.equal(trace.timescale, '1ns')
    assert.equal(trace.end, 690)
    assert.equal(bar.end, 665)
    for (const check of design.checks) assert.equal(checkTrace(trace, check).passed, true, check.signal)
    assert.deepEqual(
      bar.triggers,
      preset.words.map((word, i) => ({
        time: 25 + 40 * i,
        note: word >> 8,
        gates: word & 63,
        led: (word & 63) | (i === 0 ? 128 : 0) | (i % 4 === 0 ? 64 : 0),
      })),
    )
    const pcm = renderBar(bar, 120)
    assert.equal(pcm.length, 88200)
    assert.ok(pcm.every((n) => Math.abs(n) <= 0.85))
    assert.ok(pcm.some((n) => Math.abs(n) > 0.35))
    assert.deepEqual(renderBar(bar, 120), pcm)
  }
})

test('ROM updates preserve comments and all unrelated files, rejecting unsupported inputs', () => {
  const words = presets[0].words
  assert.equal(noteName(words[0] >> 8), 'C3')
  const text = '// pattern\n' + encodePattern(words).replace('\n', ' // first quarter\n')
  const files = pulseLab.design.files.map((f) => (f.role === 'data' ? { ...f, text } : f))
  const updated = writePattern(files, presets[1].words)
  assert.equal(updated[0], files[0])
  assert.equal(updated[2], files[2])
  assert.equal(files[1].text, text)
  assert.match(updated[1].text, /\/\/ first quarter/)
  assert.deepEqual(readPattern(updated[1].text), presets[1].words)
  for (const token of ['', '3000 3000', '300X', '@0 3000', '30C0', '1700', '5500', '300']) {
    const invalid = encodePattern(words).replace(/^..../, token)
    assert.equal(readPattern(invalid), undefined)
    assert.throws(() => writePattern([{ name: 'pattern.hex', text: invalid, role: 'data' }], words))
  }
  assert.throws(() => writePattern(files, words.slice(0, 15)))
})

test('editing a pad changes the VCD and audio, and clearing all gates produces exact silence', async () => {
  const design = structuredClone(pulseLab.design)
  const words = presets[0].words.map((word) => word & 0xff00)
  design.files = writePattern(design.files, words)
  const silent = await simulate(design)
  assert.ok(renderBar(silent.bar, 120).every((n) => n === 0))
  words[1] |= 1
  design.files = writePattern(design.files, words)
  const { bar } = await simulate(design)
  assert.deepEqual(bar.triggers[1], { time: 65, note: 48, gates: 1, led: 1 })
  const pcm = renderBar(bar, 120)
  const onset = Math.round(0.125 * sampleRate)
  assert.ok(pcm.slice(0, onset).every((n) => n === 0))
  assert.ok(pcm.slice(onset, onset + 500).some((n) => Math.abs(n) > 0.5))
})

test('modified RTL and uneven trigger timing drive both playhead and audio', async () => {
  const design = structuredClone(pulseLab.design)
  design.files[0].text = design.files[0].text.replace(
    'gates   <= word[5:0];',
    "gates   <= (address == 1) ? 6'b1 : 6'b0;",
  )
  design.files[2].text = design.files[2].text
    .replace('always #5 clk = ~clk;', 'always begin #5 clk = ~clk; if ($time == 40) #40; end')
    .replace('#690;', '#730;')
  const { bar } = await simulate(design)
  assert.equal(bar.triggers[0].gates, 0)
  assert.equal(bar.triggers[1].time, 105)
  assert.equal(bar.end, 705)
  const phase = 80 / 680
  assert.equal(phaseAt(bar, 1), phase)
  assert.equal(stepAtPhase(bar, phase - 0.0001), 0)
  assert.equal(stepAtPhase(bar, phase), 1)
  const pcm = renderBar(bar, 120)
  const onset = Math.round(pcm.length * phase)
  assert.ok(pcm.subarray(0, onset).every((n) => n === 0))
  assert.ok(pcm.subarray(onset, onset + 500).some((n) => Math.abs(n) > 0.5))
})

test('reject a missing port, incomplete loop, unknown trigger, skip, X/Z data or invalid note', async () => {
  const { trace } = await simulate(pulseLab.design)
  function reject(mutate: (t: Trace) => void, issue: string) {
    const copy = structuredClone(trace)
    mutate(copy)
    assert.deepEqual(decodeBar(copy), { ok: false, issue })
  }
  const signal = (t: Trace, name: string) => t.signals.find((s) => s.path === 'tb.' + name)!
  reject((t) => {
    signal(t, 'led').width = 6
  }, 'pins')
  reject((t) => {
    t.end = 664
  }, 'strobe')
  reject((t) => {
    signal(t, 'strobe').changes.find((c) => c.time === 35)!.value = 'x'
  }, 'strobe')
  reject((t) => {
    signal(t, 'step').changes.find((c) => c.time === 65)!.value = '0010'
  }, 'order')
  reject((t) => {
    signal(t, 'gates').changes.find((c) => c.time === 25)!.value = 'zzzzzz'
  }, 'data')
  reject((t) => {
    signal(t, 'note').changes.find((c) => c.time === 25)!.value = '11111111'
  }, 'pitch')
})

test('all voices have distinct audio, valid 16-bit WAV samples and bounded tempo', async () => {
  const { bar } = await simulate(pulseLab.design)
  const attacks = new Set<string>()
  for (let lane = 0; lane < 6; lane++) {
    const one: Bar = {
      ...bar,
      triggers: bar.triggers.map((tr, i) => ({ ...tr, gates: i === 0 ? 1 << lane : 0 })),
    }
    const pcm = renderBar(one, 96)
    assert.equal(pcm.length, sampleRate * 2.5)
    assert.ok(pcm.some((n) => Math.abs(n) > 0.1))
    attacks.add(pcm.slice(80, 90).join(','))
    const bytes = encodeWav(pcm)
    const view = new DataView(bytes.buffer)
    assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), 'RIFF')
    assert.equal(view.getUint32(4, true), bytes.length - 8)
    assert.equal(Buffer.from(bytes.slice(8, 16)).toString(), 'WAVEfmt ')
    assert.equal(view.getUint16(20, true), 1)
    assert.equal(view.getUint16(22, true), 1)
    assert.equal(view.getUint32(24, true), 44100)
    assert.equal(view.getUint16(34, true), 16)
    assert.equal(Buffer.from(bytes.slice(36, 40)).toString(), 'data')
    assert.equal(view.getUint32(40, true), pcm.length * 2)
    for (let i = 0; i < pcm.length; i += 101) {
      assert.equal(view.getInt16(44 + 2 * i, true), Math.round(pcm[i] * 32767) || 0)
    }
  }
  assert.equal(attacks.size, 6)
  for (const bpm of [0, 69, 181, Infinity, NaN, 123.4])
    assert.throws(() => renderBar(bar, bpm), RangeError)
})
