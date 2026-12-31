import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate'
import { archive, unpack, MAX_ARCHIVE_BYTES, type Draft } from '../studio/project.ts'
import { parseVCD, groupBuses, MAX_FILE_SIZE, type Trace } from '../vcd.ts'
import { checkTrace, differences } from '../studio/verification.ts'
import { reportHtml } from './report.ts'

const version = 'waveboard/review/1'
export const bundleMax = 44 * 1024 * 1024
const limits: Record<string, number> = {
  'project.zip': MAX_ARCHIVE_BYTES,
  'trace.vcd': MAX_FILE_SIZE,
  'console.txt': 256 * 1024,
  'checks.json': 5 * 1024 * 1024,
  'report.html': 6 * 1024 * 1024,
  'manifest.json': 8192,
}
const members = Object.keys(limits).filter((name) => name !== 'manifest.json')

export type RunInfo = { time: string; elapsed: number; log: string }
export type Review = {
  project: Draft
  trace: Trace
  info: RunInfo
  checks: ReturnType<typeof evaluate>
  sourceHash: string
}
export function evaluate(project: Draft, trace: Trace) {
  return project.checks.map((c) => ({
    check: { signal: c.signal, kind: c.kind, at: c.at, until: c.until, expected: c.expected },
    ...checkTrace(trace, c),
  }))
}
export function readTrace(raw: Uint8Array | string) {
  const trace = parseVCD(typeof raw === 'string' ? raw : strFromU8(raw))
  trace.signals.unshift(...groupBuses(trace.signals))
  return trace
}
async function digest(data: Uint8Array) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(data)))
  return Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('')
}
function validate(name: string, size: number) {
  if (!Object.hasOwn(limits, name) || size > limits[name])
    throw Error('Unexpected or oversized review file: ' + name.slice(0, 80))
}
export async function makeBundle(p: Draft, vcd: Uint8Array, info: RunInfo, english: boolean) {
  if (
    typeof info.time !== 'string' ||
    !Number.isFinite(Date.parse(info.time)) ||
    !Number.isFinite(info.elapsed) ||
    info.elapsed < 0
  )
    throw Error('Invalid run time')
  validate('trace.vcd', vcd.length)
  const design = archive(p)
  const project = unpack(design)
  const trace = readTrace(vcd)
  const checks = evaluate(project, trace)
  const sourceHash = await digest(design)
  const files: Record<string, Uint8Array> = {
    'project.zip': design,
    'trace.vcd': vcd,
    'console.txt': strToU8(info.log),
    'checks.json': strToU8(JSON.stringify(checks, null, 2)),
    'report.html': strToU8(reportHtml({ project, trace, info, sourceHash, checks }, english)),
  }
  const hashes: Record<string, string> = {}
  for (const name of members) {
    validate(name, files[name].length)
    hashes[name] = await digest(files[name])
  }
  files['manifest.json'] = strToU8(
    JSON.stringify(
      {
        format: version,
        engine: 'Icarus Verilog 12 / -g2012',
        time: info.time,
        elapsed: info.elapsed,
        hashes,
      },
      null,
      2,
    ),
  )
  const blob = zipSync(files, { level: 4 })
  if (blob.length > bundleMax) throw Error('Review ZIP exceeds 44 MiB')
  return blob
}
// Read the archive as data. Never open embedded HTML or execute HDL on inspection.
export async function inspectBundle(data: Uint8Array): Promise<Review> {
  if (!data.length || data.length > bundleMax) throw Error('Review ZIP exceeds 44 MiB or is empty')
  const seen = new Set<string>()
  const files = unzipSync(data, {
    filter: (entry) => {
      validate(entry.name, entry.originalSize)
      if (seen.has(entry.name)) throw Error('Duplicate review file')
      seen.add(entry.name)
      return true
    },
  })
  if (seen.size !== members.length + 1) throw Error('Incomplete review archive')
  const m = JSON.parse(strFromU8(files['manifest.json']))
  if (
    m?.format !== version ||
    typeof m.time !== 'string' ||
    !Number.isFinite(Date.parse(m.time)) ||
    !Number.isFinite(m.elapsed) ||
    m.elapsed < 0
  )
    throw Error('Unknown review format')
  for (const name of members) {
    validate(name, files[name].length)
    if ((await digest(files[name])) !== m.hashes?.[name]) throw Error('Checksum mismatch: ' + name)
  }
  const project = unpack(files['project.zip'])
  const trace = readTrace(files['trace.vcd'])
  const checks = evaluate(project, trace)
  if (JSON.stringify(checks) !== JSON.stringify(JSON.parse(strFromU8(files['checks.json']))))
    throw Error('Waveform check results do not match')
  return {
    project,
    trace,
    checks,
    sourceHash: m.hashes['project.zip'],
    info: { time: m.time, elapsed: m.elapsed, log: strFromU8(files['console.txt']) },
  }
}
export function compareReplay(review: Review, rerun: Trace) {
  const old = review.trace
  if (old.timescale !== rerun.timescale)
    throw Error('Timescale changed from ' + old.timescale + ' to ' + rerun.timescale)
  const delta = differences(old, rerun)
  const range = old.end === rerun.end
  const pinOrder = new Map(old.signals.map((s) => [s.id, JSON.stringify(s.range)]))
  const ranges = rerun.signals
    .filter((s) => pinOrder.has(s.id) && pinOrder.get(s.id) !== JSON.stringify(s.range))
    .map((s) => s.id)
  const traceMatches =
    range && !ranges.length && !delta.diff.length && !delta.added.length && !delta.removed.length
  const checks = evaluate(review.project, rerun)
  // An explicit first X can change an event count without changing the
  // value at any tick. Compare complete rows from evaluate(), including
  // failure times and actual values, even if pass counts happen to match.
  const checkDiff = Array.from(
    { length: Math.max(review.checks.length, checks.length) },
    (_, index) => ({
      index,
      original: review.checks[index] ?? null,
      replay: checks[index] ?? null,
    }),
  ).filter(({ original, replay }) => JSON.stringify(original) !== JSON.stringify(replay))
  return {
    matches: traceMatches && checkDiff.length === 0,
    traceMatches,
    checkDiff,
    range,
    ranges,
    originalEnd: old.end,
    replayEnd: rerun.end,
    timescale: old.timescale,
    ...delta,
    originalPassed: review.checks.filter((c) => c.passed).length,
    passed: checks.filter((c) => c.passed).length,
    total: checks.length,
  }
}
