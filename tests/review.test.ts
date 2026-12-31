import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { bundleMax, compareReplay, inspectBundle, makeBundle, readTrace } from '../src/review/bundle.ts'
import { defaults, runInputs, type Draft } from '../src/studio/project.ts'
import { newCheck } from '../src/studio/verification.ts'
import { MAX_FILE_SIZE } from '../src/vcd.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'

after(stopHDL)

const info = { time: '2026-12-30T10:20:30Z', elapsed: 14, log: 'hello 你好' }
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const design: Draft = {
  ...defaults,
  name: 'Four states · 四态',
  top: 'observe',
  active: 'observe.v',
  duration: 20,
  files: [
    {
      name: 'observe.v',
      role: 'rtl',
      text: '`timescale 1ns/1ns\nmodule observe(input [3:0] d, output [3:0] y); assign y=d; endmodule\n',
    },
    {
      name: 'tb.v',
      role: 'tb',
      text: `\`timescale 1ns/1ns
module tb;
  reg [3:0] data;
  reg [7:0] sw;
  reg [3:0] key;
  wire [3:0] out;
  observe dut(data,out);
  \`include "wb_stim.vh"
  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0,tb);
    data=4'b10xz;
    #7 data=4'bxz01;
    #2 data=4'bz100;
    #3 data=sw[3:0];
    #8 $display("review end");
    $finish;
  end
endmodule
`,
    },
  ],
  stimulus: [
    { time: 0, port: 'sw', value: 53 },
    { time: 0, port: 'key', value: 2 },
  ],
  checks: [
    newCheck('tb.out', 0, '0b10xz'),
    newCheck('tb.out', 10, '0bz100'),
    newCheck('tb.out', 19, '0x5'),
  ],
}
const traceText = `$timescale 1ns $end
$scope module tb $end
$var wire 4 ! out [3:0] $end
$upscope $end
$enddefinitions $end
#0
b10xz !
#7
bxz01 !
#9
bz100 !
#12
b0101 !
#20
`
const fixture = async (project = design) => makeBundle(project, strToU8(traceText), info, false)

test('the review contains all six members, the actual run, timeline, exact checks and independent SHA-256 digests', async () => {
  const run = await runHDL(runInputs(design))
  assert.ok(run.ok && run.vcd, run.log)
  const details = { ...info, log: run.log, elapsed: run.durationMs }
  const bytes = await makeBundle(design, strToU8(run.vcd), details, true)
  const files = unzipSync(bytes)
  assert.deepEqual(Object.keys(files).sort(), [
    'checks.json',
    'console.txt',
    'manifest.json',
    'project.zip',
    'report.html',
    'trace.vcd',
  ])
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  assert.equal(manifest.format, 'waveboard/review/1')
  assert.match(manifest.engine, /Icarus/)
  assert.equal(manifest.time, info.time)
  assert.equal(Object.keys(manifest.hashes).length, 5)
  for (const name of Object.keys(files).filter((n) => n !== 'manifest.json')) {
    assert.equal(manifest.hashes[name], digest(files[name]), name)
  }
  assert.equal(strFromU8(files['trace.vcd']), run.vcd)
  assert.equal(strFromU8(files['console.txt']), run.log)
  const nested = unzipSync(files['project.zip'])
  assert.deepEqual(Object.keys(nested).sort(), ['observe.v', 'tb.v', 'waveboard.json', 'wb_stim.vh'])
  assert.match(strFromU8(nested['wb_stim.vh']), /8'h35/)
  const review = await inspectBundle(bytes)
  assert.deepEqual(review.info, details)
  assert.deepEqual(review.project.files, design.files)
  assert.deepEqual(review.project.stimulus, design.stimulus)
  assert.equal(review.sourceHash, manifest.hashes['project.zip'])
  assert.deepEqual(JSON.parse(strFromU8(files['checks.json'])), review.checks)
  assert.deepEqual(
    review.checks.map((c) => c.actual),
    ['0b10XZ', '0bZ100', '0x5'],
  )
  assert.ok(review.checks.every((c) => c.passed))
  const rerun = await runHDL(runInputs(review.project))
  assert.ok(rerun.ok && rerun.vcd, rerun.log)
  const same = compareReplay(review, readTrace('$comment different wall clock $end\n' + rerun.vcd))
  assert.equal(same.matches, true)
  assert.equal(same.traceMatches, true)
  assert.deepEqual(same.checkDiff, [])
  assert.equal(same.originalPassed, 3)
  assert.equal(same.total, 3)
  assert.equal(same.passed, 3)

  // Only change the two ticks between assertions. Both values collapse to
  // the same X nibble if compared as hex; the event comparator must see it.
  const changed = {
    ...review.project,
    files: review.project.files.map((f) => ({ ...f, text: f.text.replace("4'bxz01", "4'bzx01") })),
  }
  const altered = await runHDL(runInputs(changed))
  assert.ok(altered.ok && altered.vcd, altered.log)
  const delta = compareReplay(review, readTrace(altered.vcd))
  assert.equal(delta.matches, false)
  assert.equal(delta.traceMatches, false)
  assert.deepEqual(delta.checkDiff, [])
  assert.equal(delta.passed, 3)
  assert.deepEqual(
    delta.diff.find((d) => d.id === 'tb.out'),
    { id: 'tb.out', time: 7, before: '0bXZ01', after: '0bZX01' },
  )
})

test('matching traces with no assertions or a failing assertion retain distinct check counts', async () => {
  for (const checks of [[], [newCheck('tb.out', 7, '0b0000')]]) {
    const blob = await fixture({ ...design, checks })
    const review = await inspectBundle(blob)
    if (!checks.length) assert.match(strFromU8(unzipSync(blob)['report.html']), /未配置检查/)
    const result = compareReplay(review, readTrace(traceText))
    assert.equal(result.matches, true)
    assert.equal(result.traceMatches, true)
    assert.deepEqual(result.checkDiff, [])
    assert.equal(result.originalPassed, 0)
    assert.equal(result.total, checks.length)
    assert.equal(result.passed, 0)
    if (checks.length) assert.equal(review.checks[0].reason, 'mismatch')
  }
})

test('the first explicit X can change a count verdict without changing a signal value', async () => {
  const early = '$var wire 1 ! foo $end\n$enddefinitions $end\n#0\nx!\n#11\n1!\n#12\n'
  const late = early.replace('#0', '#5')
  for (const expected of ['0', '1', '2']) {
    const count = { ...newCheck('foo', 0, expected), kind: 'count' as const, until: 10 }
    const project = { ...design, checks: [newCheck('foo', 11, '1'), count] }
    const review = await inspectBundle(await makeBundle(project, strToU8(late), info, true))
    const result = compareReplay(review, readTrace(early))
    assert.equal(result.matches, false)
    assert.equal(result.traceMatches, true)
    assert.deepEqual(result.diff, [])
    assert.equal(result.originalPassed, expected === '1' ? 2 : 1)
    assert.equal(result.passed, expected === '0' ? 2 : 1)
    // Even when both counts fail, the recorded results differ.
    assert.equal(result.checkDiff.length, 1)
    const [change] = result.checkDiff
    assert.equal(change.index, 1)
    assert.deepEqual(change.original, review.checks[1])
    assert.equal(change.original?.actual, '1')
    assert.equal(change.replay?.actual, '0')
    assert.equal(change.replay?.passed, expected === '0')
  }
})

test('replay catches added or missing signals, width, indexing and end time, and rejects a unit change', async () => {
  const review = await inspectBundle(await fixture())
  const compare = (text: string) => compareReplay(review, readTrace(text))
  // Intermediate delta-cycle updates at the same VCD tick have no duration.
  assert.equal(compare(traceText.replace('#7\n', '#7\nb0000 !\n')).matches, true)
  const renamed = compare(traceText.replace('out [3:0]', 'other [3:0]'))
  assert.deepEqual(renamed.added, ['tb.other'])
  assert.deepEqual(renamed.removed, ['tb.out'])
  assert.equal(renamed.matches, false)
  const reversed = compare(traceText.replace('[3:0]', '[0:3]'))
  assert.equal(reversed.matches, false)
  assert.deepEqual(reversed.ranges, ['tb.out'])
  const width = compare(traceText.replace('wire 4', 'wire 5').replace('[3:0]', '[4:0]'))
  assert.equal(width.matches, false)
  assert.equal(width.diff[0].time, 0)
  const short = compare(traceText.replace('#20', '#18'))
  assert.equal(short.matches, false)
  assert.equal(short.range, false)
  assert.equal(short.passed, 2)
  assert.equal(short.replayEnd, 18)
  assert.throws(() => compare(traceText.replace('1ns', '1ps')), /timescale/i)
})

test('split scalar pins are grouped the same way during export, inspection and replay', async () => {
  const pins =
    '$scope module tb $end\n$var wire 1 ! led [1] $end\n$var wire 1 % led [0] $end\n$upscope $end\n$enddefinitions $end\n#0\nz!\nx%\n#10\n1!\n0%\n'
  const bytes = await makeBundle(
    { ...design, checks: [newCheck('tb.led', 0, '0bzx'), newCheck('tb.led', 10, '0x2')] },
    strToU8(pins),
    info,
    true,
  )
  const review = await inspectBundle(bytes)
  assert.equal(review.trace.signals.length, 3)
  const result = compareReplay(review, readTrace(pins))
  assert.equal(result.matches, true)
  assert.equal(result.passed, 2)
})

test('inspection verifies every file and recomputes the stored check results from the VCD', async () => {
  const files = unzipSync(await fixture())
  for (const name of Object.keys(files).filter((n) => n !== 'manifest.json')) {
    const changed = files[name].slice()
    changed[0] ^= 1
    await assert.rejects(inspectBundle(zipSync({ ...files, [name]: changed })), /checksum/i)
  }
  const rows = JSON.parse(strFromU8(files['checks.json']))
  rows[0].actual = '0x0'
  files['checks.json'] = strToU8(JSON.stringify(rows))
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  manifest.hashes['checks.json'] = digest(files['checks.json'])
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  await assert.rejects(inspectBundle(zipSync(files)), /check results/i)
})

test('review envelope rejects missing files, unknown names, bad dates and oversized entries', async () => {
  const files = unzipSync(await fixture())
  for (const name of [
    'trace.vcd.bak',
    'extra.txt',
    'subdir/trace.vcd',
    'Manifest.json',
    '../report.html',
  ]) {
    await assert.rejects(
      inspectBundle(zipSync({ ...files, [name]: strToU8('unexpected') })),
      /unexpected/i,
    )
  }
  const incomplete = { ...files }
  delete incomplete['console.txt']
  await assert.rejects(inspectBundle(zipSync(incomplete)), /incomplete/i)
  // A JS object cannot have two identical keys. Rename an equally long
  // placeholder in both ZIP headers to construct this repeated-entry fixture.
  const duplicate = Buffer.from(zipSync({ ...files, 'console.tmp': files['console.txt'] }))
  const alias = 'console.tmp'
  for (let n = 0; n < 2; n++) {
    const offset = duplicate.indexOf(alias)
    assert.ok(offset >= 0)
    duplicate.write('console.txt', offset, 'ascii')
  }
  await assert.rejects(inspectBundle(duplicate), /duplicate/i)
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  for (const invalid of [{ time: 'bad date' }, { elapsed: -1 }, { format: 'waveboard/review/999' }]) {
    const bad = strToU8(JSON.stringify({ ...manifest, ...invalid }))
    await assert.rejects(inspectBundle(zipSync({ ...files, 'manifest.json': bad })), /format/i)
  }
  await assert.rejects(inspectBundle(new Uint8Array(0)), /empty/i)
  await assert.rejects(inspectBundle(new Uint8Array(bundleMax + 1)), /44 MiB/i)
  await assert.rejects(
    inspectBundle(zipSync({ ...files, 'manifest.json': new Uint8Array(8193) })),
    /oversized/i,
  )
  await assert.rejects(makeBundle(design, new Uint8Array(MAX_FILE_SIZE + 1), info, false), /oversized/i)
  for (const invalid of [{ time: 'invalid date' }, { elapsed: -1 }, { elapsed: Infinity }]) {
    await assert.rejects(makeBundle(design, strToU8(traceText), { ...info, ...invalid }, false), /time/i)
  }
  await assert.rejects(
    makeBundle(design, strToU8(traceText), { ...info, log: '你'.repeat(90000) }, false),
    /oversized/i,
  )
  await assert.rejects(
    fixture({ ...design, files: [{ name: '../dut.v', role: 'rtl', text: '' }] }),
    /path/i,
  )
})

test('the generated report escapes project names, checks and SVG labels without active scripts', async () => {
  const marker = '<script>flag()</script>'
  const project = {
    ...design,
    name: 'Demo & ' + marker,
    checks: [newCheck(marker, 0, marker), newCheck('tb.out', 7, marker)],
  }
  for (const en of [false, true]) {
    const scalar = traceText
      .replace('$upscope', '$var wire 1 ? <script>X</script> $end\n$upscope')
      .replace('#0', '#0\n1?')
    const zip = await makeBundle(project, strToU8(scalar), { ...info, log: '</pre>' + marker }, en)
    const html = strFromU8(unzipSync(zip)['report.html'])
    assert.doesNotMatch(html, /<script\b/i)
    assert.match(html, /&lt;script&gt;flag\(\)&lt;\/script&gt;/)
    assert.match(html, /Demo &amp;/)
    assert.match(html, /<svg[\s\S]*tb\.&lt;script&gt;X&lt;\/script&gt;[\s\S]*<\/svg>/)
    assert.match(html, /Content-Security-Policy/)
    assert.match(html, /@media print/)
    assert.ok(html.includes(en ? 'Waveform verification' : '波形验证报告'))
    const review = await inspectBundle(zip)
    assert.equal(review.project.name, project.name)
    assert.equal(review.info.log, '</pre>' + marker)
    assert.equal(review.checks[0].check.signal, marker)
  }
})

test('CLI replay distinguishes a matching trace, missing or failed assertions, changed RTL and invalid input', async () => {
  const simulation = await runHDL(runInputs(design))
  assert.ok(simulation.ok && simulation.vcd, simulation.log)
  const vcd = strToU8(simulation.vcd)
  const dir = mkdtempSync(join(tmpdir(), 'WaveBoard replay-'))
  const file = join(dir, 'review.zip')
  const output = join(dir, 'replay.json')
  function cli(data: Uint8Array, code: number) {
    if (existsSync(output)) unlinkSync(output)
    writeFileSync(file, data)
    const run = spawnSync(
      process.execPath,
      ['--experimental-strip-types', 'scripts/waveboard.ts', 'replay', file, '--out', dir],
      { encoding: 'utf8', windowsHide: true, timeout: 45000 },
    )
    assert.ifError(run.error)
    assert.equal(run.status, code, run.stderr + '\n' + run.stdout)
    if (code === 2) return
    const report = JSON.parse(readFileSync(output, 'utf8'))
    assert.deepEqual(report, JSON.parse(run.stdout))
    return report
  }
  try {
    const ok = cli(await makeBundle(design, vcd, info, false), 0)
    assert.equal(ok.matches, true)
    assert.equal(ok.passed, 3)
    const empty = cli(await makeBundle({ ...design, checks: [] }, vcd, info, false), 0)
    assert.equal(empty.total, 0)
    assert.equal(empty.matches, true)
    const failed = cli(
      await makeBundle({ ...design, checks: [newCheck('tb.data', 0, '0x0')] }, vcd, info, true),
      1,
    )
    assert.equal(failed.matches, true)
    assert.equal(failed.passed, 0)
    assert.equal(failed.total, 1)
    // Reproduce an archive whose dump started at 5 ns instead of 0 ns.
    // The replay alone passes, but the original count check failed.
    const startDump = (delay: number): Draft => ({
      ...design,
      stimulus: [],
      duration: 12,
      checks: [{ ...newCheck('tb.foo', 0, '0'), kind: 'count', until: 10 }],
      files: [
        design.files[0],
        {
          name: 'tb.v',
          role: 'tb',
          text: `\`timescale 1ns/1ns
module tb;
  reg foo;
  initial begin
    #${delay};
    $dumpfile("trace.vcd");
    $dumpvars(0,tb);
    #${11 - delay} foo = 1;
    #1 $finish;
  end
endmodule
`,
        },
      ],
    })
    const later = await runHDL(runInputs(startDump(5)))
    assert.ok(later.ok && later.vcd, later.log)
    const mismatch = cli(await makeBundle(startDump(0), strToU8(later.vcd), info, true), 1)
    assert.equal(mismatch.matches, false)
    assert.equal(mismatch.traceMatches, true)
    assert.equal(mismatch.originalPassed, 0)
    assert.equal(mismatch.passed, 1)
    assert.equal(mismatch.total, 1)
    assert.equal(mismatch.checkDiff[0].original.actual, '1')
    assert.equal(mismatch.checkDiff[0].replay.actual, '0')
    const changed = {
      ...design,
      files: design.files.map((f) => ({ ...f, text: f.text.replace("4'bxz01", "4'bzx01") })),
    }
    const diff = cli(await makeBundle(changed, vcd, info, true), 1)
    assert.equal(diff.matches, false)
    assert.equal(diff.passed, 3)
    assert.equal(diff.diff[0].time, 7)
    cli(strToU8('invalid ZIP'), 2)
    const broken = { ...design, files: design.files.map((f) => ({ ...f, text: 'invalid Verilog' })) }
    cli(await makeBundle(broken, vcd, info, true), 2)
  } finally {
    for (const path of [output, file]) if (existsSync(path)) unlinkSync(path)
    rmdirSync(dir)
  }
})
