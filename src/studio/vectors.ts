import { putEvent, runInputs, usesStimulus, type Draft } from './project.ts'
import { checkTrace, newCheck } from './verification.ts'
import { runHDL } from '../simulator/icarus.ts'
import { parseVCD, groupBuses } from '../vcd.ts'

/** Each row is an independent simulation. Two absolute input assignments
 * replace any existing events on those buses at the same tick only. */
export type VectorSuite = { at: number; sample: number; signal: string; cases: string }
export type Vector = { sw: number; key: number; expected: string }
export type Snapshot = Vector & { actual: string; status: 'pass' | 'fail' | 'observed'; reason: string }
export function readSuite(value: unknown): VectorSuite {
  const v = value as VectorSuite
  if (
    !v ||
    !Number.isSafeInteger(v.at) ||
    !Number.isSafeInteger(v.sample) ||
    v.at < 0 ||
    v.sample < 0 ||
    typeof v.signal !== 'string' ||
    v.signal.length > 4096 ||
    typeof v.cases !== 'string' ||
    v.cases.length > 16384
  )
    throw Error('Invalid vector suite')
  return { at: v.at, sample: v.sample, signal: v.signal, cases: v.cases }
}

export function parseCases(suite: VectorSuite): Vector[] {
  const { cases, signal, at, sample } = readSuite(suite)
  if (!signal || sample < at) throw Error('Check the target signal and sampling time.')
  const list: Vector[] = []
  for (const [i, line] of cases.split(/\r?\n/).entries()) {
    const data = line.split('#')[0].trim()
    if (!data) continue
    const [sw, key, expected = '', ...extra] = data.split(',').map((s) => s.trim())
    if (
      extra.length ||
      !/^(?:0x)?[\da-f]{1,2}$/i.test(sw) ||
      !/^(?:0x)?[\da-f]$/i.test(key ?? '') ||
      (expected && !/^(?:0x[0-9a-fxz?_]+|0b[01xz?_]+|-?[\d_]+|[xz?])$/i.test(expected))
    )
      throw Error('Row ' + (i + 1) + ' · SW, KEY, expected')
    list.push({ sw: parseInt(sw, 16), key: parseInt(key, 16), expected })
  }
  if (!list.length || list.length > 64) throw Error('1–64 rows')
  return list
}

export function eventsFor(p: Draft, suite: VectorSuite, row: Vector) {
  const inputs = putEvent(p.stimulus, { time: suite.at, port: 'sw', value: row.sw })
  const list = putEvent(inputs, { time: suite.at, port: 'key', value: row.key })
  if (list.length > 2048) throw Error('2048 events max')
  return list
}

export async function runSuite(p: Draft, suite: VectorSuite, update?: (result: Snapshot) => void) {
  if (!usesStimulus(p)) throw Error('Testbench must include wb_stim.vh')
  const rows: Snapshot[] = []
  for (const vector of parseCases(suite)) {
    const result = await runHDL(runInputs({ ...p, stimulus: eventsFor(p, suite, vector) }))
    if (!result.ok || !result.vcd) throw Error(result.log || 'No VCD')
    const trace = parseVCD(result.vcd)
    if (trace.timescale !== '1ns') throw Error('Vector tests require a 1 ns timescale')
    trace.signals.unshift(...groupBuses(trace.signals))
    const verdict = checkTrace(trace, newCheck(suite.signal, suite.sample, vector.expected || '?'))
    const row: Snapshot = {
      ...vector,
      actual: verdict.actual,
      reason: verdict.reason,
      status: !verdict.passed ? 'fail' : vector.expected ? 'pass' : 'observed',
    }
    rows.push(row)
    update?.(row)
  }
  return rows
}
