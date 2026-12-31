import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { labs } from '../src/labs/index.ts'
import type { PathReport } from '../src/paths/engine.ts'
import { evaluateProperties, fifoRules, readSource, streamRules } from '../src/properties/engine.ts'
import { readTrace } from '../src/review/bundle.ts'
import { runHDL } from '../src/simulator/icarus.ts'
import { analyzeStream, streamCsv } from '../src/stream/analyze.ts'
import { injectFault, streamMode } from '../src/stream/index.ts'
import { inputFiles, MAX_ARCHIVE_BYTES, runInputs, unpack, type Draft } from '../src/studio/project.ts'
import { MAX_FILE_SIZE, type Trace } from '../src/vcd.ts'

type Options = { out?: string; fault?: boolean; check?: string; budget?: string; timeout?: string }
const ruleLimit = 16 * 1024 * 1024

function read(path: string, limit: number) {
  const file = statSync(path)
  if (!file.isFile()) throw Error('Expected a regular file: ' + path)
  if (!file.size) throw Error('Empty input file: ' + path)
  if (file.size > limit) throw Error(path + ' exceeds ' + limit / 1048576 + ' MiB')
  return readFileSync(path)
}

function project(source: string, fault?: boolean) {
  const example = labs.find((l) => l.id === source)
  if (fault) {
    if (example?.id !== 'stream') throw Error('--fault requires the built-in stream lab')
    const files = injectFault(example.design, true)
    if (!files) throw Error('Unable to construct the faulty example')
    return { ...example.design, files }
  }
  if (example) return example.design
  if (/\.zip$/i.test(source)) return unpack(read(source, MAX_ARCHIVE_BYTES))
  throw Error('Expected a lab id or project ZIP. Use "list" for built-in labs.')
}

async function traceFor(source: string, fault?: boolean) {
  if (/\.vcd$/i.test(source)) {
    if (fault) throw Error('--fault requires the built-in stream lab')
    return readTrace(read(source, MAX_FILE_SIZE))
  }
  const p = project(source, fault)
  const result = await runHDL(runInputs(p))
  if (!result.ok) throw Error(result.log || 'Icarus could not simulate this project.')
  if (!result.vcd) throw Error('Missing VCD. Include $dumpfile and $dumpvars in the testbench.')
  return readTrace(result.vcd)
}

// A raw trace has no module metadata. Require a complete, unambiguous demo
// interface before selecting default rules and never guess a fallback rule.
function defaults(trace: Trace) {
  const pins = new Map<string, number>()
  for (const s of trace.signals) pins.set(s.path, pins.has(s.path) || s.id !== s.path ? 0 : s.width)
  const width = (name: string) => pins.get('tb.' + name) ?? 0
  const scalar = (...names: string[]) => names.every((name) => width(name) === 1)
  const stream =
    scalar('clk', 'rst', 's_valid', 's_ready', 's_last', 'm_valid', 'm_ready', 'm_last') &&
    width('s_data') > 0 &&
    width('s_data') <= 64 &&
    width('s_data') === width('m_data')
  const fifo =
    scalar('clk', 'rst', 'valid', 'ready') &&
    width('key') >= 2 &&
    width('front') > 0 &&
    width('level') > 0
  if (stream === fifo)
    throw Error('Supply rules.txt or exported properties.json. No unique stream/fifo interface found.')
  return stream ? streamRules : fifoRules
}

function readRules(path: string) {
  if (!/\.(txt|json)$/i.test(path)) throw Error('Expected rules.txt or exported properties.json')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(read(path, ruleLimit))
  if (/\.json$/i.test(path) && !text.trimStart().startsWith('{'))
    throw Error('Expected WaveBoard property JSON.')
  return readSource(text)
}

function integer(raw: string | undefined, option: string, max: number) {
  if (raw === undefined) return
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > max)
    throw Error('--' + option + ' must be an integer from 1 to ' + max)
  return Number(raw)
}

async function paths(p: Draft): Promise<PathReport> {
  const worker = new Worker(new URL('./paths.worker.ts', import.meta.url), {
    workerData: { sources: inputFiles(p, true), top: p.top },
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<PathReport>((resolve, reject) => {
      timer = setTimeout(
        () => reject(Error('Path analysis exceeded 60 seconds. Choose a smaller top module.')),
        60000,
      )
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', (code) =>
        reject(Error('Path worker exited before reporting (code ' + code + ')')),
      )
    })
  } finally {
    clearTimeout(timer)
    await worker.terminate()
  }
}

type Artifacts = Record<string, string | Uint8Array>
export async function analyze(
  command: string,
  source: string,
  ruleFile: string | undefined,
  options: Options,
) {
  const { out, fault } = options
  if (out !== undefined && !out.trim()) throw Error('Provide a directory with --out')
  if (
    command !== 'reduce' &&
    (options.check !== undefined || options.budget !== undefined || options.timeout !== undefined)
  )
    throw Error('--check, --budget and --timeout are only supported with reduce')
  function report(name: string, result: object, code: number, files: Artifacts = {}) {
    const json = JSON.stringify(result, null, 2)
    if (out) {
      mkdirSync(out, { recursive: true })
      const entries = Object.entries({ ...files, [name + '.json']: json })
      // Never replace the project or rules passed as input, including aliases.
      const inputs = [source, ruleFile].flatMap((path) =>
        path && existsSync(path) ? [statSync(path, { bigint: true })] : [],
      )
      for (const [file] of entries) {
        const dest = join(out, file)
        if (!existsSync(dest)) continue
        const stat = statSync(dest, { bigint: true })
        if (inputs.some((s) => s.dev === stat.dev && s.ino === stat.ino))
          throw Error('Output would overwrite input: ' + dest)
      }
      for (const [file, contents] of entries) writeFileSync(join(out, file), contents)
    }
    console.log(json)
    return code
  }
  if (command === 'paths') {
    if (fault) throw Error('paths does not accept --fault')
    const result = await paths(project(source))
    return report('paths', result, result.status === 'complete' ? 0 : 2)
  }
  if (command === 'reduce') {
    const p = project(source, fault)
    if (options.check !== undefined && streamMode(p))
      throw Error('The stock stream reducer targets hold violations. Omit --check.')
    if (options.check !== undefined && !p.checks.length) throw Error('No trace checks in this project.')
    const check = integer(options.check, 'check', p.checks.length)
    const budget = integer(options.budget, 'budget', 256)
    const timeoutMs = integer(options.timeout, 'timeout', 300000)
    const { reduceProject, reductionZip } = await import('../src/reducer/engine.ts')
    const result = await reduceProject(p, {
      checkIndex: check === undefined ? undefined : check - 1,
      budget,
      timeoutMs,
    })
    const files: Artifacts = {}
    if (out && result.draft) files['reduced.zip'] = reductionZip(result)
    const { status } = result.report
    return report(
      'reduction',
      result.report,
      status === 'minimal' ? 0 : status === 'no-failure' ? 1 : 2,
      files,
    )
  }
  if (command === 'stream') {
    const trace = await traceFor(source, fault)
    const result = analyzeStream(trace)
    if (!result)
      throw Error(
        'Expected tb.clk, tb.rst and matching tb.s_* / tb.m_* valid, ready, data and last pins (1–64 data bits).',
      )
    return report(
      'stream',
      result,
      result.status === 'pass' ? 0 : result.status === 'fail' ? 1 : 2,
      out ? { 'stream.csv': streamCsv(result) } : {},
    )
  }
  if (command === 'properties') {
    const explicit = ruleFile === undefined ? undefined : readRules(ruleFile)
    const trace = await traceFor(source, fault)
    const rules = explicit ?? defaults(trace)
    // Include the source for reuse by the browser. Never trust a saved verdict.
    const result = evaluateProperties(trace, rules)
    return report(
      'properties',
      { version: 1, source: rules, ...result },
      result.passed ? 0 : result.status === 'fail' ? 1 : 2,
    )
  }
  throw Error('Unknown analysis command: ' + command)
}
