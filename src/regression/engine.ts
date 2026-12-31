import { Icarus, type RunResult } from 'iverilog-wasm'
import { runInputs, validIdentifier, type Draft } from '../studio/project.ts'
import { header, include, seedDraft, type Config } from './contract.ts'

export type Mode = 'project' | 'original' | 'fixed'
export type SeedResult = {
  seed: number
  status: 'pass' | 'fail' | 'timeout' | 'error' | 'inconclusive'
  detail: string
  durationMs: number
  cycle?: number
  tick?: number
}
export type Campaign = {
  version: 1
  id: string
  mode: Mode
  name: string
  config: Config
  startedAt: number
  elapsedMs: number
  rows: SeedResult[]
  status: 'running' | 'complete' | 'cancelled' | 'deadline' | 'error'
  reason?: string
}
type Options = {
  mode?: Mode
  signal?: AbortSignal
  deadlineMs?: number
  progress?: (report: Campaign) => void
}

export function classify(
  result: RunResult,
  seed: number,
  config: Config,
  durationMs: number,
): SeedResult {
  const { sim, compile, files } = result
  const row = (status: SeedResult['status'], detail: string): SeedResult => ({
    seed,
    durationMs,
    status,
    detail: detail.trim().slice(0, 512),
  })
  if (compile.exitCode === 124 || sim?.timedOut) return row('timeout', config.timeoutMs + ' ms')
  if (compile.exitCode !== 0 || !sim)
    return row('error', compile.stderr || compile.stdout || 'Compilation failed')
  const output = Object.values(files)
  if (output.length > 128 || output.reduce((n, b) => n + b.byteLength, 0) > 32 * 1024 * 1024)
    return row('error', 'Output limit: 128 files / 32 MiB')
  if (sim.stdout.length + sim.stderr.length + compile.stdout.length + compile.stderr.length > 65536)
    return row('error', 'Log limit: 65536 characters')
  // A successful process exit is insufficient. Require a single unambiguous
  // self-check result, tied to this iteration's actual seed and cycle budget.
  const lines = sim.stdout.split(/\r?\n/).filter((l) => /^WB_(PASS|FAIL)\b/.test(l))
  const line = lines.length === 1 ? lines[0] : ''
  const bad = /^(ERROR|FATAL):.*/im.exec(sim.stdout + '\n' + sim.stderr)
  const fail = /^WB_FAIL seed=(\d+) cycle=(\d+)(?: tick=(\d+))?(?: .*)?$/.exec(line)
  if (fail && +fail[1] === seed && +fail[2] > 0 && +fail[2] <= config.cycles) {
    const tick = fail[3] === undefined ? undefined : +fail[3]
    if (tick !== undefined && !Number.isSafeInteger(tick)) return row('inconclusive', 'Invalid tick')
    return { ...row('fail', line), cycle: +fail[2], tick }
  }
  if (bad || sim.exitCode !== 0)
    return row('error', bad?.[0] || sim.stderr || sim.stdout || 'Simulation failed')
  const pass = /^WB_PASS seed=(\d+) cycles=(\d+)(?: .*)?$/.exec(line)
  if (pass && +pass[1] === seed && +pass[2] === config.cycles) return row('pass', line)
  return row(
    'inconclusive',
    lines.length === 0
      ? 'Missing WB_PASS / WB_FAIL'
      : lines.length > 1
        ? 'Multiple verdicts'
        : 'Unexpected verdict: ' + line,
  )
}

export function summary(report: Campaign) {
  const pass = report.rows.filter((r) => r.status === 'pass').length
  const failures = report.rows.filter((r) => r.status === 'fail')
  const other = report.rows.length - pass - failures.length
  const pending = report.config.count - report.rows.length
  return {
    pass,
    fail: failures.length,
    first: failures[0],
    other,
    pending,
    allPassed: report.status === 'complete' && pass === report.config.count,
  }
}

export function sameConfig(a: Config, b: Config) {
  return (
    a.first === b.first && a.count === b.count && a.cycles === b.cycles && a.timeoutMs === b.timeoutMs
  )
}
export function comparable(a: Campaign, b: Campaign) {
  return (
    a.status === 'complete' &&
    b.status === 'complete' &&
    sameConfig(a.config, b.config) &&
    (a.mode === 'project') === (b.mode === 'project')
  )
}
export function compare(a: Campaign, b: Campaign) {
  if (!comparable(a, b)) return
  const fixed: number[] = [],
    regressed: number[] = [],
    unknown: number[] = []
  for (const next of a.rows) {
    const prev = b.rows.find((r) => r.seed === next.seed)
    if (!prev || ![next.status, prev.status].every((s) => s === 'pass' || s === 'fail'))
      unknown.push(next.seed)
    else if (prev.status === 'fail' && next.status === 'pass') fixed.push(next.seed)
    else if (prev.status === 'pass' && next.status === 'fail') regressed.push(next.seed)
  }
  return { fixed, regressed, unknown }
}

export async function runCampaign(
  source: Draft,
  input: Config,
  options: Options = {},
): Promise<Campaign> {
  const config = { ...input }
  const deadline = options.deadlineMs ?? 120000
  if (!Number.isSafeInteger(deadline) || deadline < 1 || deadline > 120000)
    throw Error('Campaign deadline must be 1..120000 ms')
  if (!validIdentifier(source.bench)) throw Error('Invalid testbench name')
  // Validate the widest generated header before beginning any simulation.
  const snapshot = seedDraft(source, config, config.first + config.count - 1)
  const request = runInputs(snapshot)
  const report: Campaign = {
    version: 1,
    id: crypto.randomUUID(),
    startedAt: Date.now(),
    mode: options.mode ?? 'project',
    name: source.name,
    config,
    rows: [],
    elapsedMs: 0,
    status: 'running',
  }
  const start = performance.now()
  const update = () => {
    report.elapsedMs = Math.round(performance.now() - start)
    options.progress?.(structuredClone(report))
  }
  let engine: Awaited<ReturnType<typeof Icarus.load>> | undefined
  let stop!: (reason: 'cancelled' | 'deadline') => void
  const interrupt = new Promise<never>((_, reject) => {
    stop = (reason) => {
      if (report.status !== 'running') return
      report.status = reason
      reject(Error(reason))
      engine?.terminate()
      engine = undefined
    }
  })
  const cancel = () => stop('cancelled')
  const timer = setTimeout(() => stop('deadline'), deadline)
  options.signal?.addEventListener('abort', cancel, { once: true })
  try {
    if (options.signal?.aborted) {
      report.status = 'cancelled'
      return report
    }
    update()
    // This worker is private to the campaign. Dispose of a late load even
    // when the user cancels before the WASM assets finish downloading.
    const load = Icarus.load().then((runner) => {
      if (report.status !== 'running') runner.terminate()
      return runner
    })
    engine = await Promise.race([load, interrupt])
    for (let i = 0; i < config.count; i++) {
      if (report.status !== 'running') break
      const seed = config.first + i
      const t = performance.now()
      if (t - start >= deadline) {
        stop('deadline')
        break
      }
      request.files[header] = include(seed, config.cycles)
      // terminate() rejects the active job. Racing every run against the same
      // pending promise would retain old VCD buffers until the entire batch ends.
      const result = await engine.run({ ...request, flags: ['-g2012'] })
      if (report.status !== 'running') break
      if (performance.now() - start >= deadline) {
        stop('deadline')
        break
      }
      const row = classify(result, seed, config, Math.round(performance.now() - t))
      report.rows.push(row)
      // Never keep recompiling a broken project or repeating a runaway job.
      if (row.status === 'error' || row.status === 'timeout') {
        report.status = 'error'
        report.reason = row.detail
        break
      }
      if (i + 1 < config.count) update()
    }
    if (report.status === 'running') report.status = 'complete'
  } catch (error) {
    if (report.status === 'running') {
      report.status = 'error'
      report.reason = String(error).slice(0, 512)
    }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', cancel)
    engine?.terminate()
    update()
  }
  return report
}
