import { valueAt, type Signal, type Trace } from '../vcd.ts'
import { checkValue } from '../studio/verification.ts'

type Tick = { cycle: number; edge: number; time: number }
export type Beat = Tick & { data: string; last: string; packet: number }
export type Transaction = {
  index: number
  input?: Beat
  output?: Beat
  latency?: number
  match: boolean
}
type Side = 's' | 'm'
type PortState = {
  valid: string
  ready: string
  last: string
  data: string
  state: 'transfer' | 'blocked' | 'idle' | 'unknown'
  index: number
}
export type SamplePoint = Tick & { s: PortState; m: PortState; depth: number }
export type StreamIssue = Tick & {
  kind:
    | 'hold'
    | 'payload'
    | 'order'
    | 'unknown'
    | 'missing-reset'
    | 'reset'
    | 'pending'
    | 'clock'
    | 'empty'
    | 'limit'
    | 'packet'
  side: Side | 'clk'
  expected: string
  actual: string
  index?: number
}
export type StreamReport = {
  status: 'pass' | 'fail' | 'inconclusive'
  cycles: number
  accepted: number
  emitted: number
  packets: number
  stalls: number
  sourceStalls: number
  throughput: number
  latency: { min: number; max: number; mean: number } | null
  errors: StreamIssue[]
  transactions: Transaction[]
  samples: SamplePoint[]
  width: number
  timescale: string
}

const payload = (beat: { data: string; last: string }) => beat.data + ' / ' + beat.last
const known = (bit: string) => bit === '0' || bit === '1'
const defined = (value: { data: string; last: string }) =>
  known(value.last) && value.data.startsWith('0x')

// Compare the settled values immediately before each rising edge. The DUT's
// nonblocking writes land at the edge itself and belong to the NEXT cycle.
export function analyzeStream(trace: Trace): StreamReport | undefined {
  const pins = new Map<string, Signal>()
  for (const sig of trace.signals) {
    if (!/^tb\.(?:clk|rst|[sm]_(?:data|last|valid|ready))$/.test(sig.path)) continue
    if (pins.has(sig.path)) return
    pins.set(sig.path, sig)
  }
  const clk = pins.get('tb.clk')
  const width = pins.get('tb.s_data')?.width
  if (!clk || pins.size !== 10 || !width || width > 64 || pins.get('tb.m_data')?.width !== width) return
  for (const [key, sig] of pins) if (!key.endsWith('_data') && sig.width !== 1) return
  const samples: SamplePoint[] = []
  const errors: StreamIssue[] = []
  const inputs: Beat[] = []
  const outputs: Beat[] = []
  let inPackets = 0,
    packets = 0,
    sourceStalls = 0,
    stalls = 0
  let reset = false,
    previousClock = '',
    ambiguous = false
  const read = (name: string, time: number) => valueAt(pins.get('tb.' + name)!, time)
  const sample = (side: Side, time: number, index: number): PortState => {
    const valid = read(side + '_valid', time)
    const ready = read(side + '_ready', time)
    const last = read(side + '_last', time).toUpperCase()
    const data = checkValue(read(side + '_data', time))
    const state =
      !known(valid) || !known(ready)
        ? 'unknown'
        : valid === '0'
          ? 'idle'
          : ready === '0'
            ? 'blocked'
            : 'transfer'
    return { valid, ready, last, data, state, index }
  }
  function issue(
    at: Tick,
    side: StreamIssue['side'],
    kind: StreamIssue['kind'],
    expected: string,
    actual: string,
    index?: number,
  ) {
    errors.push({ cycle: at.cycle, time: at.time, edge: at.edge, kind, side, expected, actual, index })
  }
  // Do not pair unrelated packets across reset boundaries. At most one
  // uninterrupted capture and 16k active rising edges are analyzed.
  for (const change of clk.changes) {
    const edge = change.time
    if (edge > trace.end) break
    const rising = previousClock === '0' && change.value === '1'
    previousClock = change.value
    const tick = { cycle: samples.length, time: Math.max(0, edge - 1), edge }
    if (!known(previousClock)) {
      issue(tick, 'clk', 'clock', '0 / 1', change.value.toUpperCase())
      ambiguous = true
      break
    }
    if (!rising) continue
    const rst = read('rst', tick.time)
    if (rst === '1' && !samples.length) {
      reset = true
      continue
    }
    if (!reset || rst !== '0' || samples.length >= 16384) {
      if (!reset) issue(tick, 'clk', 'missing-reset', 'RST 1 → 0', 'RST ' + rst)
      else if (rst !== '0') issue(tick, 'clk', 'reset', 'RST 0', 'RST ' + rst)
      else issue(tick, 'clk', 'limit', '≤ 16384', '> 16384')
      ambiguous = true
      break
    }
    const s = sample('s', tick.time, inputs.length)
    const m = sample('m', tick.time, outputs.length)
    const prev = samples.at(-1)
    for (const [side, now] of [
      ['s', s],
      ['m', m],
    ] as const) {
      const before = prev?.[side]
      if (now.state === 'unknown' || (now.valid === '1' && !defined(now))) {
        issue(
          tick,
          side,
          'unknown',
          '0 / 1',
          'V=' + now.valid + ' R=' + now.ready + ' · ' + payload(now),
          now.index,
        )
        ambiguous = true
      } else if (
        before?.state === 'blocked' &&
        (now.valid !== '1' || payload(before) !== payload(now))
      ) {
        issue(
          tick,
          side,
          'hold',
          payload(before),
          now.valid === '1' ? payload(now) : 'VALID=0',
          now.index,
        )
      }
    }
    if (s.state === 'blocked') sourceStalls++
    if (m.state === 'blocked') stalls++
    if (s.state === 'transfer') {
      inputs.push({ ...tick, packet: inPackets + 1, data: s.data, last: s.last })
      if (s.last === '1') inPackets++
    }
    if (m.state === 'transfer') {
      const expected = inputs[outputs.length]
      if (!expected) issue(tick, 'm', 'order', '—', payload(m), m.index)
      else if (defined(expected) && defined(m) && payload(expected) !== payload(m))
        issue(tick, 'm', 'payload', payload(expected), payload(m), m.index)
      outputs.push({ ...tick, packet: packets + 1, data: m.data, last: m.last })
      if (m.last === '1') packets++
    }
    samples.push({ ...tick, s, m, depth: inputs.length - outputs.length })
    if (ambiguous) break
  }
  const final = samples.at(-1)
  if (!ambiguous) {
    if (!final || (!inputs.length && !outputs.length)) {
      issue(final ?? { time: 0, edge: 0, cycle: 0 }, 'clk', 'empty', '≥ 1', '0')
    } else if (
      inputs.length > outputs.length ||
      final.s.state === 'blocked' ||
      final.m.state === 'blocked'
    ) {
      issue(final, 'm', 'pending', String(inputs.length), String(outputs.length), outputs.length)
    } else if (inputs.at(-1)?.last !== '1' || outputs.at(-1)?.last !== '1') {
      issue(final, 'm', 'packet', 'LAST=1', 'LAST=0')
    }
  }
  const transactions: Transaction[] = []
  let min = Infinity,
    max = 0,
    sum = 0,
    count = 0
  for (let index = 0; index < Math.max(inputs.length, outputs.length); index++) {
    const input = inputs[index]
    const output = outputs[index]
    const match =
      !!input &&
      !!output &&
      output.cycle >= input.cycle &&
      defined(input) &&
      payload(input) === payload(output)
    const latency = match ? output.cycle - input.cycle : undefined
    if (latency !== undefined) {
      min = Math.min(min, latency)
      max = Math.max(max, latency)
      sum += latency
      count++
    }
    transactions.push({ index, input, output, latency, match })
  }
  const failed = errors.some((e) => e.kind === 'payload' || e.kind === 'hold' || e.kind === 'order')
  return {
    status: failed ? 'fail' : errors.length ? 'inconclusive' : 'pass',
    width,
    timescale: trace.timescale,
    cycles: samples.length,
    accepted: inputs.length,
    emitted: outputs.length,
    packets,
    stalls,
    sourceStalls,
    throughput: outputs.length / Math.max(samples.length, 1),
    latency: count ? { min, max, mean: sum / count } : null,
    errors,
    transactions,
    samples,
  }
}

export function streamCsv(report: StreamReport) {
  const header =
    'index,input_packet,input_cycle,input_edge,input_sample,expected_data,expected_last,output_packet,output_cycle,output_edge,output_sample,actual_data,actual_last,latency_cycles,payload_match,hold_violation,time_unit,analysis_status'
  const holds = new Set(report.errors.filter((e) => e.kind === 'hold').map((e) => e.index))
  const columns = (beat?: Beat) => [
    beat?.packet,
    beat?.cycle,
    beat?.edge,
    beat?.time,
    beat?.data,
    beat?.last,
  ]
  return (
    [
      header,
      ...report.transactions.map(({ index, input, output, latency, match }) =>
        [
          index,
          ...columns(input),
          ...columns(output),
          latency,
          Number(match),
          Number(holds.has(index)),
          report.timescale,
          report.status,
        ].join(','),
      ),
    ].join('\r\n') + '\r\n'
  )
}
