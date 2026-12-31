import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { overlayOf } from '../src/analysis/intervals.ts'
import { initialSignals } from '../src/model.ts'
import { injectFault, streamLab } from '../src/stream/index.ts'
import { runInputs, type Draft } from '../src/studio/project.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'
import {
  maxBytes,
  maxGoldens,
  mismatch,
  nameLimit,
  noteLimit,
  prepareGolden,
  reserve,
  usedBytes,
  type Current,
} from '../src/golden/store.ts'

after(stopHDL)
const text = `$timescale 1ns $end
$scope module tb $end
$var wire 1 ! clk $end
$upscope $end
$enddefinitions $end
#0
0!
#5
1!
#10
0!
`
const capture: Current = { name: '源文件.vcd', vcd: new Blob([text]), trace: parseVCD(text) }

test('catalog entries contain display metadata, never the VCD, source filename or decoded channels', () => {
  const golden = prepareGolden(capture, '  首次通过  ', '  无反压  ')
  assert.equal(golden.name, '首次通过')
  assert.equal(golden.note, '无反压')
  assert.equal(golden.size, capture.vcd.size)
  assert.equal(golden.signals, 1)
  assert.equal(golden.timescale, '1ns')
  assert.equal(golden.end, 10)
  assert.ok(!('vcd' in golden) && !('trace' in golden))
  assert.ok(!JSON.stringify(golden).includes(capture.name))
  assert.equal(mismatch(golden, capture.trace), undefined)
  assert.equal(mismatch(golden, { ...capture.trace, timescale: '1ps' }), 'scale')
  assert.equal(mismatch(golden, { ...capture.trace, end: 9 }), 'end')
})

test('empty captures, invalid labels and overlong notes cannot enter the archive', () => {
  for (const bad of ['', '    ', 'a'.repeat(nameLimit + 1)])
    assert.throws(() => prepareGolden(capture, bad), { message: 'title' })
  assert.throws(() => prepareGolden(capture, 'a', 'b'.repeat(noteLimit + 1)), { message: 'note' })
  assert.throws(() => prepareGolden({ ...capture, vcd: new Blob() }, 'a'), { message: 'read' })
  assert.throws(() => prepareGolden({ ...capture, trace: { ...capture.trace, signals: [] } }, 'a'), {
    message: 'read',
  })
  assert.doesNotThrow(() => prepareGolden(capture, 'a'.repeat(nameLimit), 'b'.repeat(noteLimit)))
})

test('retention allows exactly four entries or 32 MiB with no implicit eviction', () => {
  const candidate = prepareGolden(capture, 'new')
  const records = Array.from({ length: maxGoldens }, (_, i) => prepareGolden(capture, 'capture ' + i))
  assert.equal(maxGoldens, 4)
  assert.equal(maxBytes, 32 * 1024 * 1024)
  assert.throws(() => reserve(records, candidate), { message: 'limit' })
  assert.equal(records.length, 4)
  assert.throws(() => reserve(records.slice(0, 1), prepareGolden(capture, ' capture 0 ')), {
    message: 'duplicate',
  })
  const headroom = { ...records[0], size: maxBytes - candidate.size }
  const next = reserve([headroom], candidate)
  assert.equal(next[0], candidate)
  assert.equal(usedBytes(next), maxBytes)
  assert.throws(() => reserve([{ ...headroom, size: headroom.size + 1 }], candidate), {
    message: 'limit',
  })
})

test('a fresh parse of the saved clean stream detects the actual faulty RTL at 65 ns', async () => {
  async function run(draft: Draft): Promise<Current> {
    const result = await runHDL(runInputs(draft))
    assert.ok(result.ok, result.log)
    assert.ok(result.vcd)
    return { vcd: new Blob([result.vcd]), name: 'trace.vcd', trace: parseVCD(result.vcd) }
  }
  const design = streamLab.design
  const clean = await run(design)
  const faulty = await run({ ...design, files: injectFault(design, true)! })
  const saved = prepareGolden(clean, 'Reference')
  assert.equal(mismatch(saved, faulty.trace), undefined)
  const baseline = parseVCD(await clean.vcd.slice(0, clean.vcd.size, 'text/plain').text())
  const visible = initialSignals(faulty.trace.signals).map((id) =>
    faulty.trace.signals.find((s) => s.id === id)!,
  )
  const diff = overlayOf(baseline, faulty.trace, visible)
  assert.equal(diff.error, undefined)
  assert.equal(diff.edges[0], 65)
  const data = diff.matches.get('tb.m_data')!
  assert.deepEqual(data.ranges[0], { start: 65, stop: 95 })
  assert.equal(parseInt(valueAt(data.baseline, 65), 2), 0xa102)
  assert.equal(
    parseInt(
      valueAt(
        visible.find((s) => s.id === 'tb.m_data')!,
        65,
      ),
      2,
    ),
    0xa103,
  )
  assert.equal(
    overlayOf(
      baseline,
      clean.trace,
      visible.map((s) => clean.trace.signals.find((c) => c.id === s.id)!),
    ).count,
    0,
  )
})
