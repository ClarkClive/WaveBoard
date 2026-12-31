#!/usr/bin/env node
// Run exactly the same project files, simulator and assertions as the browser.
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { Worker } from 'node:worker_threads'
import type { Proof } from '../src/formal/engine.ts'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { labs } from '../src/labs/index.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { archive, unpack, runInputs, inputFiles, type Draft } from '../src/studio/project.ts'
import { parseVCD, groupBuses } from '../src/vcd.ts'
import { runSuite } from '../src/studio/vectors.ts'
import { checkTrace } from '../src/studio/verification.ts'

const usage =
  'npm run wb -- list\nnpm run wb -- replay <review.zip> [--out directory]\nnpm run wb -- prove <lab | file.zip> <reference> <candidate> [--out <directory>]\nnpm run wb -- run <lab | file.zip | --all> [--synth] [--out <directory>]\nnpm run wb -- export <lab> --out <directory>'
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: 'boolean' },
    synth: { type: 'boolean' },
    out: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
async function execute(label: string, p: Draft) {
  const prefix = values.out ? resolve(values.out, label) : undefined
  if (prefix) mkdirSync(prefix, { recursive: true })
  const output = (name: string, data: string | Uint8Array) => {
    if (prefix) writeFileSync(join(prefix, name), data)
  }
  const result = await runHDL(runInputs(p))
  output('console.log', result.log)
  if (!result.ok) throw Error(result.log || 'Icarus failed')
  if (!result.vcd) throw Error('No VCD. Add $dumpfile and $dumpvars to your testbench.')
  output('trace.vcd', result.vcd)
  const trace = parseVCD(result.vcd)
  trace.signals.unshift(...groupBuses(trace.signals))
  const checks = p.checks.map((check) => ({ check, ...checkTrace(trace, check) }))
  const failed = checks.filter((c) => !c.passed)
  let resources
  if (values.synth) {
    const { synthesize } = await import('../src/synthesis/engine.ts')
    const synthesis = await synthesize(inputFiles(p, true), p.top, (_, en) => en)
    resources = synthesis.result.modules
    output('netlist.json', synthesis.result.raw)
    output('synthesis.log', synthesis.result.log)
  }
  const vectors = p.suite ? await runSuite(p, p.suite) : undefined
  const wrong = vectors?.filter((v) => v.status === 'fail') ?? []
  const report = {
    vectors,
    name: p.name,
    top: p.top,
    bench: p.bench,
    duration: trace.end,
    timescale: trace.timescale,
    signals: trace.signals.length,
    checks,
    resources,
  }
  output('report.json', JSON.stringify(report, null, 2))
  console.log(
    (failed.length || wrong.length ? 'FAIL' : 'PASS') +
      ' ' +
      label +
      ' | ' +
      trace.signals.length +
      ' signals | ' +
      (checks.length - failed.length) +
      '/' +
      checks.length +
      ' checks' +
      (resources ? ' | ' + resources.length + ' RTL modules' : ''),
  )
  for (const row of failed)
    console.error(
      '  ' + row.check.signal + ' at tick ' + row.time + ' ' + row.reason + ' (' + row.actual + ')',
    )
  if (vectors) console.log('  ' + vectors.length + ' vectors | ' + wrong.length + ' failed')
  for (const v of wrong)
    console.error('  SW=' + v.sw + ' KEY=' + v.key + ' expected ' + v.expected + ' got ' + v.actual)
  if (failed.length || wrong.length) process.exitCode = 1
}
async function proveProject(p: Draft, reference: string, candidate: string) {
  const worker = new Worker(new URL('./proof.worker.ts', import.meta.url), {
    workerData: { sources: inputFiles(p, true), reference, candidate },
  })
  const proof = await new Promise<Proof>((resolve) => {
    const fail = (message: string) =>
      finish({ status: 'inconclusive', message, reference, candidate, inputBits: 0, outputBits: 0 })
    const timer = setTimeout(() => fail('Formal worker exceeded 45 seconds'), 45000)
    let done = false
    function finish(value: Proof) {
      if (done) return
      done = true
      clearTimeout(timer)
      void worker.terminate()
      resolve(value)
    }
    worker.once('message', finish)
    worker.once('error', (e) => fail(String(e)))
    worker.once('exit', () => fail('Formal worker stopped early'))
  })
  if (values.out) {
    mkdirSync(values.out, { recursive: true })
    writeFileSync(join(values.out, 'proof.json'), JSON.stringify(proof, null, 2))
  }
  console.log(JSON.stringify(proof, null, 2))
  process.exitCode = proof.status === 'equivalent' ? 0 : proof.status === 'different' ? 1 : 2
}
async function main() {
  const [cmd, source] = positionals
  if (values.help || !cmd) {
    console.log(usage)
    return
  }
  if (cmd === 'replay') {
    process.exitCode = 2
    const { bundleMax, inspectBundle, compareReplay, readTrace } =
      await import('../src/review/bundle.ts')
    if (positionals.length !== 2 || values.synth || values.all || statSync(source).size > bundleMax)
      throw Error(usage)
    const review = await inspectBundle(readFileSync(source))
    const sim = await runHDL(runInputs(review.project))
    if (!sim.ok || !sim.vcd) throw Error(sim.log || 'No trace produced')
    const replay = compareReplay(review, readTrace(sim.vcd))
    console.log(JSON.stringify(replay, null, 2))
    if (values.out) {
      mkdirSync(values.out, { recursive: true })
      writeFileSync(join(values.out, 'replay.json'), JSON.stringify(replay, null, 2))
    }
    process.exitCode = replay.matches && replay.passed === replay.total ? 0 : 1
    return
  }
  if (cmd === 'prove') {
    process.exitCode = 2
    if (positionals.length !== 4 || values.synth || values.all) throw Error(usage)
    const p =
      labs.find((l) => l.id === source)?.design ??
      (/\.zip$/i.test(source) && statSync(source).size <= 4194304
        ? unpack(readFileSync(source))
        : undefined)
    if (!p) throw Error('Unknown project')
    return proveProject(p, positionals[2], positionals[3])
  }
  if (cmd === 'list') {
    for (const l of labs) console.log(l.id.padEnd(12) + l.title[1])
    return
  }
  if (!['run', 'export'].includes(cmd) || positionals.length > 2 || !!source === !!values.all)
    throw Error(usage)
  if (cmd === 'export' && !values.out) throw Error('Provide an export directory with --out')
  const requested = values.all ? labs.map((l) => l.id) : [source]
  for (const label of requested) {
    try {
      const lab = labs.find((l) => l.id === label)
      if (cmd === 'export' && lab && values.out) {
        mkdirSync(values.out, { recursive: true })
        const path = join(values.out, lab.id + '.zip')
        writeFileSync(path, archive(lab.design))
        console.log(path)
      } else if (cmd === 'run' && lab) await execute(lab.id, lab.design)
      else if (cmd === 'run' && /\.zip$/i.test(label) && statSync(label).size <= 4 * 1024 * 1024) {
        await execute('project', unpack(readFileSync(label)))
      } else throw Error('Unknown lab or unsupported file. Run list to see examples.')
    } catch (e) {
      console.error('FAIL ' + label + ': ' + String(e))
      process.exitCode = 1
    }
  }
}
try {
  await main()
} catch (e) {
  console.error(String(e))
  process.exitCode ??= 1
} finally {
  stopHDL()
}
