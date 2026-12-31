import { valueAt, type Trace } from '../vcd.ts'

export type Cycle = {
  time: number
  pc: number
  instruction: number
  next: number
  a: number
  b: number
  led: number
  halted: boolean
}

/**
 * Look up the fetched instruction just before each rising edge, then the
 * resulting registers at that tick, after nonblocking assignments settled.
 * Never simulate missing instructions or fill a partial trace with predictions.
 */
export function execution(trace: Trace, bench = 'tb') {
  const get = (name: string) => trace.signals.find((s) => s.path === bench + '.' + name)
  const clk = get('clk')
  const rst = get('rst')
  const pc = get('dut.pc')
  const instruction = get('dut.instruction')
  const a = get('dut.a')
  const b = get('dut.b')
  const led = get('led')
  const halted = get('halted')
  if (!clk || !rst || !pc || !instruction || !a || !b || !led || !halted) return
  const cycles: Cycle[] = []
  let previous = 'x'
  for (const { time, value } of clk.changes) {
    const rising = previous === '0' && value === '1'
    previous = value
    if (!rising || valueAt(rst, time - 1) !== '0' || valueAt(halted, time - 1) !== '0') continue
    if (cycles.length === 4096) return { cycles, truncated: true }
    cycles.push({
      time,
      pc: Number('0b' + valueAt(pc, time - 1)),
      instruction: Number('0b' + valueAt(instruction, time - 1)),
      next: Number('0b' + valueAt(pc, time)),
      a: Number('0b' + valueAt(a, time)),
      b: Number('0b' + valueAt(b, time)),
      led: Number('0b' + valueAt(led, time)),
      halted: valueAt(halted, time) === '1',
    })
  }
  return { cycles, truncated: false }
}
