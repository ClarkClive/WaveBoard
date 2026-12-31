import { test, after, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdtempSync,
  readdirSync,
  rmdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  truncateSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { labs } from '../src/labs/index.ts'
import { archive, unpack, runInputs } from '../src/studio/project.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { readTrace } from '../src/review/bundle.ts'
import { analyzeStream, type StreamReport } from '../src/stream/index.ts'
import type { PropertyReport } from '../src/properties/engine.ts'
import type { PathReport } from '../src/paths/engine.ts'
import type { Report as Reduction } from '../src/reducer/engine.ts'

after(stopHDL)

function workspace(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'WaveBoard CLI 4-'))
  t.after(() => {
    for (const name of readdirSync(dir)) unlinkSync(join(dir, name))
    rmdirSync(dir)
  })
  return dir
}
function invoke(code: number, ...args: string[]) {
  const result = spawnSync(
    process.execPath,
    ['--experimental-strip-types', 'scripts/waveboard.ts', ...args],
    {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 75000,
      maxBuffer: 16 * 1024 * 1024,
    },
  )
  assert.ifError(result.error)
  assert.equal(
    result.status,
    code,
    args.join(' ') + '\n' + result.stderr + '\n' + result.stdout.slice(0, 500),
  )
  return result
}
function json<T>(code: number, ...args: string[]): T {
  const { stdout } = invoke(code, ...args)
  assert.ok(stdout.trim().startsWith('{'), stdout.slice(0, 120))
  return JSON.parse(stdout)
}
const lab = (id: string) => structuredClone(labs.find((l) => l.id === id)!.design)
const saved = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'))

test('stream simulates an example, writes JSON and CSV, and analyzes an independent picosecond capture', async (t) => {
  const dir = workspace(t)
  const report = json<StreamReport>(0, 'stream', 'stream', '--out', dir)
  assert.equal(report.status, 'pass')
  assert.equal(report.accepted, 24)
  assert.equal(report.emitted, 24)
  assert.equal(report.packets, 4)
  assert.deepEqual(saved(dir, 'stream.json'), report)
  const csv = readFileSync(join(dir, 'stream.csv'), 'utf8').trim().split(/\r?\n/)
  assert.equal(csv.length, 25)
  assert.match(csv[0], /latency_cycles/)
  const sim = await runHDL(runInputs(lab('stream')))
  assert.ok(sim.ok && sim.vcd, sim.log)
  const file = join(dir, 'independent.vcd')
  writeFileSync(file, sim.vcd.replace(/\$timescale[\s\S]*?\$end/, '$timescale 10 ps $end'))
  const read = json<StreamReport>(0, 'stream', file)
  assert.equal(read.timescale, '10ps')
  assert.deepEqual(read.transactions, report.transactions)
  const props = json<PropertyReport>(0, 'properties', file)
  assert.equal(props.timescale, '10ps')
  assert.equal(props.rules.length, 6)
  // End a valid capture while its first packet is still in flight.
  writeFileSync(file, sim.vcd.split('\n#40\n')[0] + '\n')
  const cut = json<StreamReport>(2, 'stream', file)
  assert.equal(cut.status, 'inconclusive')
  assert.ok(cut.errors.some((e) => e.kind === 'pending'))
})

test('a stalled overwrite fails stream and temporal checks with actionable evidence', () => {
  const report = json<StreamReport>(1, 'stream', 'stream', '--fault')
  assert.equal(report.status, 'fail')
  const error = report.errors.find((e) => e.kind === 'hold')
  assert.equal(error?.edge, 75)
  assert.equal(error?.time, 74)
  const temporal = json<PropertyReport>(1, 'properties', 'stream', '--fault')
  assert.equal(temporal.passed, false)
  assert.ok(temporal.rules.some((rule) => rule.events.some((e) => e.outcome === 'failure')))
})

test('property rules default for a FIFO ZIP, round-trip as JSON, and always rerun against the given trace', (t) => {
  const dir = workspace(t)
  invoke(0, 'export', 'fifo', '--out', dir)
  const fifo = join(dir, 'fifo.zip')
  const report = json<PropertyReport>(0, 'properties', fifo, '--out', dir)
  assert.deepEqual(saved(dir, 'properties.json'), report)
  assert.equal(report.rules.length, 4)
  const rules = join(dir, 'properties.json')
  assert.deepEqual(json(0, 'properties', fifo, rules), report)
  const vcd = join(dir, 'custom.vcd')
  writeFileSync(
    vcd,
    `$timescale 100 fs $end
$scope module dut $end
$var wire 1 ! clk $end
$var wire 1 % q [0] $end
$var wire 1 & q [1] $end
$upscope $end
$enddefinitions $end
#0
0!
0%
1&
#5
1!
#10
0!
#15
1!
`,
  )
  const source = 'clock dut.clk posedge before\nBoth bits: if * -> 0 expect dut.q=2'
  const plain = join(dir, 'rules.txt')
  writeFileSync(plain, source)
  const good = json<PropertyReport>(0, 'properties', vcd, plain)
  assert.equal(good.timescale, '100fs')
  assert.equal(good.rules[0].hits, 2)
  const exported = JSON.stringify({ version: 1, source: source.replace('q=2', 'q=0'), report: good })
  writeFileSync(rules, exported)
  const failed = json<PropertyReport>(1, 'properties', vcd, rules)
  assert.equal(failed.rules[0].failures, 2)
  assert.match(invoke(2, 'properties', vcd, rules, '--out', dir).stderr, /overwrite input/)
  assert.equal(readFileSync(rules, 'utf8'), exported)
  writeFileSync(plain, source.replace('-> 0', '-> 1'))
  assert.equal(json<PropertyReport>(2, 'properties', vcd, plain).status, 'pending')
  writeFileSync(plain, source.replace('if *', 'if dut.q=0'))
  assert.equal(json<PropertyReport>(2, 'properties', vcd, plain).status, 'uncovered')
  writeFileSync(plain, source.replace('q=2', 'q=8'))
  assert.match(invoke(2, 'properties', vcd, plain).stderr, /Line 2.*out of range/)
  writeFileSync(plain, source)
  writeFileSync(vcd, readFileSync(vcd, 'utf8').replace('1&', 'x&'))
  assert.equal(json<PropertyReport>(2, 'properties', vcd, plain).status, 'unknown')
  assert.match(invoke(2, 'properties', vcd).stderr, /Supply rules/)
  assert.match(invoke(2, 'stream', vcd).stderr, /tb\.clk/)
})

test('paths runs Yosys in a separate worker and distinguishes partial from complete reports', (t) => {
  const dir = workspace(t)
  const input = join(dir, 'design.zip')
  writeFileSync(input, archive(lab('pwm')))
  const report = json<PathReport>(0, 'paths', input, '--out', dir)
  assert.equal(report.status, 'complete')
  assert.ok(report.depth && report.depth > 0)
  assert.deepEqual(saved(dir, 'paths.json'), report)
  const partial = json<PathReport>(2, 'paths', 'pulse')
  assert.equal(partial.status, 'partial')
  assert.equal(partial.depth, null)
  assert.ok(partial.warnings.length)
  assert.match(invoke(2, 'paths', 'trace.vcd').stderr, /project ZIP/)
})

test('reduce exports a runnable one-stall failure, plus clear outcomes for limited or passing runs', async (t) => {
  const dir = workspace(t)
  const report = json<Reduction>(0, 'reduce', 'stream', '--fault', '--out', dir)
  assert.deepEqual(saved(dir, 'reduction.json'), report)
  assert.equal(report.status, 'minimal')
  assert.deepEqual(report.kept, [4])
  const candidate = unpack(readFileSync(join(dir, 'reduced.zip')))
  const sim = await runHDL(runInputs(candidate))
  assert.ok(sim.ok && sim.vcd, sim.log)
  const violation = analyzeStream(readTrace(sim.vcd))?.errors.find((e) => e.kind === 'hold')
  assert.equal(violation?.edge, 75)
  assert.equal(violation?.actual, report.target?.actual)
  const limited = json<Reduction>(2, 'reduce', 'stream', '--fault', '--budget', '1')
  assert.equal(limited.status, 'budget')
  assert.equal(limited.minimal, false)
  assert.equal(json<Reduction>(1, 'reduce', 'stream').status, 'no-failure')
})

test('reduce takes a one-based check number on project ZIPs and rejects invalid inputs', (t) => {
  const dir = workspace(t)
  const orbit = lab('orbit')
  orbit.stimulus[0].value = 0x34
  const path = join(dir, 'orbit.zip')
  writeFileSync(path, archive(orbit))
  const report = json<Reduction>(0, 'reduce', path, '--check', '1', '--timeout', '60000')
  assert.equal(report.mode, 'stimulus')
  assert.equal(report.checkIndex, 0)
  assert.equal(report.target?.signal, 'tb.led')
  assert.deepEqual(report.kept, [0])
  assert.match(invoke(2, 'reduce', path, '--check', '0').stderr, /--check/)
  assert.match(invoke(2, 'reduce', path, '--fault').stderr, /built-in/)
  assert.match(invoke(2, 'reduce', path, '--budget', '257').stderr, /--budget/)
  assert.match(invoke(2, 'stream', 'stream', '--timeout', '20').stderr, /only supported with reduce/)
})

test('oversized inputs are rejected before decoding and diagnostics identify malformed rules', (t) => {
  const dir = workspace(t)
  const path = join(dir, 'oversized.vcd')
  writeFileSync(path, '')
  truncateSync(path, 32 * 1024 * 1024 + 1)
  assert.match(invoke(2, 'stream', path).stderr, /32 MiB/)
  const bad = join(dir, 'rules.json')
  writeFileSync(bad, '{"version":2}')
  assert.match(invoke(2, 'properties', 'stream', bad).stderr, /property JSON/)
  const help = invoke(0, '--help').stdout
  for (const command of ['run', 'export', 'prove', 'replay', 'stream', 'properties', 'paths', 'reduce'])
    assert.ok(help.includes('-- ' + command))
})
