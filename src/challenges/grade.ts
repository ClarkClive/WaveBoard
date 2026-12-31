import { valueAt, type Trace } from '../vcd.ts'
import type { Draft } from '../studio/project.ts'
import { checkValue } from '../studio/verification.ts'
import { circuits, type Text } from './circuits.ts'
import { identifyChallenge } from './index.ts'

export type Attempt = {
  trace?: Trace
  busy: boolean
  stale: boolean
  /** Set only for a successful simulation of this revision, never an imported VCD. */
  ok: boolean
}
type Result = { name: Text; time: number; actual: string; expected: string; passed: boolean }
type Grade =
  | { status: 'fixture' | 'waiting' | 'invalid' | 'running' }
  | { status: 'graded'; rows: Result[]; passed: boolean }

const bits = (n: number, width: number) => n.toString(2).padStart(width, '0')
const normalize = (s: string) => s.replaceAll('\r\n', '\n')

// The project and Verify tab are freely editable. Judge from the bundled fixture,
// not the project's assertions, console output, filename or current project name.
export function grade(p: Draft, attempt: Attempt): Grade {
  const sample = identifyChallenge(p)
  const spec = sample && circuits.find((c) => c.id === sample.id)
  if (!sample || !spec) return { status: 'fixture' }
  const fixture = sample.design
  if (
    p.bench !== fixture.bench ||
    p.files.length !== fixture.files.length ||
    fixture.files.some((f) => {
      const file = p.files.find((q) => q.name === f.name)
      return (
        !file || file.role !== f.role || (f.role === 'tb' && normalize(file.text) !== normalize(f.text))
      )
    })
  )
    return { status: 'fixture' }
  const { trace, busy, stale, ok } = attempt
  if (busy) return { status: 'running' }
  if (!ok || stale || !trace) return { status: 'waiting' }
  if (trace.timescale !== '1ns' || trace.end !== fixture.duration) return { status: 'invalid' }
  const pin = (name: string, width: number) =>
    trace.signals.find((s) => s.id === 'tb.' + name && s.width === width)
  const clk = pin('clk', 1),
    sw = pin('sw', 8),
    key = pin('key', 4),
    led = pin('led', 8)
  if (!clk || !sw || !key || !led) return { status: 'invalid' }

  // At most a few hundred integer ticks per puzzle. Check *every* tick, so a
  // correct sampled byte cannot hide a glitch, delayed output or early update.
  const rows: Result[] = []
  const offset = spec.combinational ? 0 : 5
  let start = 0
  for (const [name, steps] of spec.scenarios) {
    let row: Result | undefined
    for (const [input, keys, value] of steps) {
      for (let time = start; time < start + 10; time++) {
        if (
          valueAt(clk, time) !== String(Number(time % 10 >= 5)) ||
          valueAt(sw, time) !== bits(input, 8) ||
          valueAt(key, time) !== bits(keys, 4)
        )
          return { status: 'invalid' }
      }
      const expected = bits(value, 8)
      for (let time = start + offset; time <= Math.min(trace.end, start + offset + 9); time++) {
        const actual = valueAt(led, time)
        const passed = actual === expected
        if (!row || (row.passed && !passed)) {
          row = { name, time, passed, actual: checkValue(actual), expected: checkValue(expected) }
        }
      }
      start += 10
    }
    if (!row) return { status: 'invalid' }
    rows.push(row)
  }
  return { status: 'graded', rows, passed: rows.length > 0 && rows.every((r) => r.passed) }
}
