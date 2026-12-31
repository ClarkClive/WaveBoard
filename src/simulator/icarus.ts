import { Icarus } from 'iverilog-wasm'
import { MAX_FILE_SIZE } from '../vcd.ts'

export type RunRequest = {
  files: Record<string, string>
  top: string
  sources?: string[]
  timeoutMs?: number
  flags?: string[]
  plusargs?: string[]
  compileOnly?: boolean
}

export type Diagnostic = {
  file: string
  line: number
  column?: number
  message: string
  severity: 'error' | 'warning'
}

export type RunResult = {
  ok: boolean
  stage: 'compile' | 'run'
  log: string
  diagnostics: Diagnostic[]
  vcd?: string
  durationMs: number
  outputs: Record<string, Uint8Array>
  timedOut: boolean
}

const LOG_LIMIT = 64 * 1024
const FILE_LIMIT = 128
const TRUNCATED = '\n[Output truncated]\n'

// Keep both the first compiler messages and the final simulation status.
function bounded(text: string) {
  if (text.length <= LOG_LIMIT) return text
  const half = Math.floor((LOG_LIMIT - TRUNCATED.length) / 2)
  return text.slice(0, half) + TRUNCATED + text.slice(-half)
}

// ivl reports "file:line: error: ...". vvp reports "ERROR: file:line: ..."
// on stdout, alongside arbitrary $display text and routine $finish messages.
function diagnostics(text: string, fallback?: Diagnostic['severity']): Diagnostic[] {
  const items: Diagnostic[] = []
  for (const row of text.split('\n')) {
    if (!fallback && !/^(error|warning|fatal):/i.test(row)) continue
    const match =
      /^(?:(error|warning|fatal):\s*)?([^:]+):(\d+):(?:(\d+):)?\s*(?:(error|warning|fatal):\s*)?(.*)$/i.exec(
        row.trim(),
      )
    if (!match) continue
    const [, prefix, file, line, column, kind, message] = match
    const severity = (prefix || kind)?.toLowerCase() ?? fallback
    items.push({
      file: file.replace(/^\/work\//, ''),
      line: Number(line),
      ...(column && { column: Number(column) }),
      message,
      severity: severity === 'warning' ? 'warning' : 'error',
    })
  }
  return items
}

let engine: Awaited<ReturnType<typeof Icarus.load>> | undefined
let active: AbortController | undefined

/** Abort immediately. A subsequent run will create a clean worker. */
export function stopHDL() {
  active?.abort()
  active = undefined
  engine?.terminate()
  engine = undefined
}

// The driver starts its compile/run deadline after loading WASM. Bound initial
// loading separately so a stalled asset fetch can also be cancelled.
async function load(signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const interrupted = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Icarus failed to load within 30 seconds.')), 30_000)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  try {
    return await Promise.race([Icarus.load(), interrupted])
  } finally {
    clearTimeout(timer)
  }
}

/** Runs local Icarus in a module worker. The files exist only in its virtual filesystem. */
export async function runHDL(request: RunRequest): Promise<RunResult> {
  if (active) throw new Error('Icarus is already running.')
  const { files, sources, flags = [], plusargs, compileOnly, top } = request
  const timeoutMs = Math.min(30_000, Math.max(1, Math.round(request.timeoutMs ?? 5000)))
  if (!Number.isFinite(timeoutMs)) throw new Error('Invalid simulation timeout.')
  for (const name of Object.keys(files)) {
    if (
      /[:\\\r\n\0]/.test(name) ||
      name.split('/').some((part) => !part || part === '..' || part === '.')
    )
      throw new Error(`Invalid project path: ${name}`)
  }
  for (const name of sources ?? []) {
    if (!Object.hasOwn(files, name)) throw new Error(`Missing source file: ${name}`)
  }
  if ([top, ...flags, ...(plusargs ?? [])].some((s) => /[\r\n\0]/.test(s)))
    throw new Error('Invalid compiler or simulation argument.')

  const job = new AbortController()
  active = job
  const start = performance.now()
  try {
    const instance = engine ?? (await load(job.signal))
    job.signal.throwIfAborted()
    engine = instance
    const options = {
      files,
      top: top.trim() || undefined,
      sources,
      flags: ['-g2012', ...flags],
      timeoutMs,
    }
    const result = compileOnly
      ? { ...(await instance.compile(options)), files: {}, sim: undefined }
      : await instance.run({ ...options, plusargs })
    job.signal.throwIfAborted()

    const { compile, sim } = result
    const timedOut = compile.exitCode === 124 || !!sim?.timedOut
    const stage = sim ? 'run' : 'compile'
    const stderr = bounded([compile.stderr, sim?.stderr].filter(Boolean).join('\n'))
    const stdout = bounded([compile.stdout, sim?.stdout].filter(Boolean).join('\n'))
    // Non-fatal "sorry" notices from ivl have no severity prefix.
    const passed = compile.exitCode === 0 && (compileOnly || sim?.exitCode === 0)
    const issues = [...diagnostics(stderr, passed ? 'warning' : 'error'), ...diagnostics(stdout)]
    const log = [stderr, stdout]
    if (sim?.timedOut) log.push(`Simulation timed out after ${timeoutMs} ms.`)

    const outputs: RunResult['outputs'] = Object.create(null)
    let bytes = 0
    let count = 0
    for (const [name, data] of Object.entries(result.files)) {
      bytes += data.byteLength
      if (++count > FILE_LIMIT || bytes > MAX_FILE_SIZE) {
        log.push(
          'Output limit exceeded (128 files or 32 MiB). Shorten the simulation or dump fewer signals.',
        )
        break
      }
      outputs[name] = data
    }
    // $dumpfile may specify an arbitrary extension.
    const dump = /^VCD info: dumpfile (.+) opened for output\.$/m.exec(stdout)?.[1]
    const name = dump && outputs[dump] ? dump : Object.keys(outputs).find((n) => /\.vcd$/i.test(n))
    const vcd = name ? new TextDecoder().decode(outputs[name]) : undefined
    // $error can print a failure even when the simulator exits with code zero.
    const ok =
      passed &&
      !issues.some((d) => d.severity === 'error') &&
      count <= FILE_LIMIT &&
      bytes <= MAX_FILE_SIZE
    return {
      ok,
      stage,
      log: bounded(log.filter(Boolean).join('\n').trimEnd()),
      diagnostics: issues.slice(0, 250),
      durationMs: Math.round(performance.now() - start),
      outputs,
      vcd,
      timedOut,
    }
  } catch (err) {
    job.signal.throwIfAborted()
    throw err
  } finally {
    if (active === job) active = undefined
  }
}
