import { Icarus } from 'iverilog-wasm'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { streamMode, analyzeStream } from '../stream/index.ts'
import {
  archive,
  checkFiles,
  MAX_ARCHIVE_BYTES,
  runInputs,
  usesStimulus,
  type Draft,
} from '../studio/project.ts'
import { checkTrace, checkValue, type Check } from '../studio/verification.ts'
import { parseVCD, groupBuses, valueAt, MAX_FILE_SIZE, type Trace } from '../vcd.ts'
import { ddmin, type Failure, type Measurement, type Reduction, type Options } from './ddmin.ts'
export type { Failure, Trial, Measurement, Options } from './ddmin.ts'

type Params = Options & { checkIndex?: number; expectedFailure?: Failure }
export type Report = Reduction & {
  mode: 'stream' | 'stimulus'
  target?: Failure
  checkIndex?: number
  check?: Check
  inputs: number[]
  stimulus?: Draft['stimulus']
}
export type Result = { report: Report; draft?: Draft }

const mask = /^( +)(\d+(?:, \d+)*): m_ready = 0;$/m
export function reductionInputs(p: Draft) {
  if (streamMode(p)) {
    const bench = p.files.find((f) => f.name === 'tb.v')!
    const found = mask.exec(bench.text)
    if (!found) throw Error('Unexpected stream fixture')
    return { mode: 'stream' as const, inputs: found[2].split(', ').map(Number) }
  }
  if (usesStimulus(p)) return { mode: 'stimulus' as const, inputs: p.stimulus.map((_, i) => i) }
  return undefined
}

export function candidate(p: Draft, kept: readonly number[]): Draft {
  const spec = reductionInputs(p)
  const available = new Set(spec?.inputs)
  if (!spec || !kept.every((id, i) => available.has(id) && (!i || id > kept[i - 1])))
    throw Error('Invalid candidate')
  if (spec.mode === 'stimulus') return { ...p, stimulus: kept.map((i) => p.stimulus[i]) }
  // Only an exact match to BOTH stock RTL and bench is eligible. Leave the
  // packet generator, scoreboard, clock, reset and DUT byte-for-byte intact.
  const files = p.files.map((f) =>
    f.name !== 'tb.v'
      ? f
      : {
          ...f,
          text: f.text.replace(mask, (_, indent: string) =>
            kept.length ? indent + kept.join(', ') + ': m_ready = 0;' : indent + '// No stalls.',
          ),
        },
  )
  return { ...p, files }
}
export function checkFailure(trace: Trace, check: Check): Failure | undefined {
  const verdict = checkTrace(trace, check)
  if (verdict.reason !== 'mismatch' && verdict.reason !== 'unknown') return
  const s = trace.signals.find((s) => s.id === check.signal)!
  return {
    signal: check.signal,
    kind: check.kind,
    time: verdict.time,
    sample: verdict.time,
    timescale: trace.timescale,
    expected:
      check.kind === 'stable'
        ? checkValue(valueAt(s, check.at))
        : check.kind === 'known'
          ? '0/1'
          : check.expected,
    actual: verdict.actual,
  }
}
export function streamFailure(trace: Trace): Failure | undefined {
  const issue = analyzeStream(trace)?.errors.find((err) => err.kind === 'hold')
  if (!issue) return
  return {
    kind: 'hold',
    signal: issue.side + '.hold',
    time: issue.edge,
    sample: issue.time,
    timescale: trace.timescale,
    expected: issue.expected,
    actual: issue.actual,
  }
}
export function matches(a: Failure, b: Failure) {
  return (
    a.kind === b.kind &&
    a.signal === b.signal &&
    a.time === b.time &&
    a.sample === b.sample &&
    a.timescale === b.timescale &&
    a.expected === b.expected &&
    a.actual === b.actual
  )
}

type Engine = Awaited<ReturnType<typeof Icarus.load>>
async function simulate(engine: Engine, p: Draft): Promise<Trace | Measurement> {
  const result = await engine.run({
    ...runInputs(p),
    flags: ['-g2012'],
    timeoutMs: Math.min(30000, Math.max(1, p.timeout)),
  })
  const { compile, sim, files } = result
  if (compile.exitCode === 124 || sim?.timedOut) return { outcome: 'unknown', reason: 'timeout' }
  if (compile.exitCode !== 0 || !sim)
    return { outcome: 'unknown', reason: 'compile', detail: compile.stderr.slice(0, 300) }
  if (sim.exitCode !== 0 || /^(ERROR|FATAL):/im.test(sim.stdout + '\n' + sim.stderr))
    return { outcome: 'unknown', reason: 'run', detail: (sim.stderr || sim.stdout).slice(0, 300) }
  const outputs = Object.values(files)
  if (outputs.length > 128 || outputs.reduce((n, file) => n + file.byteLength, 0) > MAX_FILE_SIZE)
    return { outcome: 'unknown', reason: 'trace', detail: 'Output limit: 128 files / 32 MiB' }
  const dump = /^VCD info: dumpfile (.+) opened for output\.$/m.exec(sim.stdout)?.[1]
  const name = dump && files[dump] ? dump : Object.keys(files).find((k) => /\.vcd$/i.test(k))
  if (!name || files[name].byteLength > MAX_FILE_SIZE) return { outcome: 'unknown', reason: 'trace' }
  try {
    const trace = parseVCD(new TextDecoder().decode(files[name]))
    trace.signals.unshift(...groupBuses(trace.signals))
    return trace
  } catch (error) {
    return { outcome: 'unknown', reason: 'trace', detail: String(error).slice(0, 300) }
  }
}

export async function reduceProject(project: Draft, options: Params = {}): Promise<Result> {
  const p = structuredClone(project) as Draft & { id?: string }
  delete p.id
  checkFiles(p.files)
  const spec = reductionInputs(p)
  if (!spec) throw Error('Expected a project with wb_stim.vh or the stock stream fixture.')
  const { mode, inputs } = spec
  let checkIndex = options.checkIndex
  if (
    checkIndex !== undefined &&
    (!Number.isSafeInteger(checkIndex) || checkIndex < 0 || !p.checks[checkIndex] || mode === 'stream')
  )
    throw Error('Invalid check index')
  let target: Failure | undefined
  let engine: Engine | undefined
  // A dedicated Icarus instance owns its own worker. Cancellation never
  // interrupts the studio simulator. The same warm worker handles the entire search.
  try {
    const reduction = await ddmin(
      inputs,
      async (kept, phase, signal) => {
        if (!engine) {
          const instance = await Icarus.load()
          if (signal.aborted) {
            instance.terminate()
            signal.throwIfAborted()
          }
          engine = instance
        }
        const trace = await simulate(engine, phase === 'baseline' ? p : candidate(p, kept))
        if ('outcome' in trace) return trace
        let failure: Failure | undefined
        if (mode === 'stream') {
          failure = streamFailure(trace)
          if (!failure) {
            const stream = analyzeStream(trace)
            if (!stream || stream.status === 'inconclusive')
              return { outcome: 'unknown', reason: 'invalid' }
            return { outcome: 'pass', reason: stream.status === 'pass' ? 'clean' : 'different' }
          }
        } else {
          if (checkIndex === undefined) {
            const failures = p.checks
              .map((c, i) => ({ i, failure: checkFailure(trace, c) }))
              .filter((v) => v.failure)
              .sort((a, b) => a.failure!.time - b.failure!.time)
            checkIndex = failures[0]?.i
            if (checkIndex === undefined)
              return p.checks.length && p.checks.every((c) => checkTrace(trace, c).passed)
                ? { outcome: 'pass', reason: 'clean' }
                : { outcome: 'unknown', reason: 'invalid' }
          }
          const check = p.checks[checkIndex]
          failure = checkFailure(trace, check)
          if (!failure)
            return checkTrace(trace, check).passed
              ? { outcome: 'pass', reason: 'clean' }
              : { outcome: 'unknown', reason: 'invalid' }
        }
        // In the UI a specific observation was already selected. A changed
        // baseline (e.g. random stimulus) must not silently replace that target.
        if (phase === 'baseline') target = options.expectedFailure ?? failure
        if (target && matches(target, failure)) return { outcome: 'fail', reason: 'same', failure }
        return { outcome: 'pass', reason: 'different', failure }
      },
      options,
    )
    const report: Report = {
      ...reduction,
      mode,
      inputs,
      stimulus: mode === 'stimulus' ? p.stimulus : undefined,
      checkIndex,
      check: checkIndex === undefined ? undefined : p.checks[checkIndex],
      target,
    }
    if (!target || reduction.trials[0]?.outcome !== 'fail') return { report }
    const draft = candidate(p, reduction.kept)
    draft.name = p.name.slice(0, 60) + ' · Reduced'
    return { report, draft }
  } finally {
    engine?.terminate()
  }
}

export function reductionZip({ report, draft }: Result): Uint8Array {
  if (!draft) throw Error('No reproduced candidate')
  const files = unzipSync(archive(draft))
  const bytes = zipSync({ ...files, 'reduction.json': strToU8(JSON.stringify(report)) }, { level: 6 })
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) throw Error('ZIP > 4 MiB')
  return bytes
}
