import { formatValue, valueAt, type Signal } from '../vcd.ts'

export type Protocol = 'UART' | 'SPI' | 'I²C'
export type Issue = 'start' | 'parity' | 'stop' | 'unknown' | 'partial' | 'missingStop' | 'address10'
export type Packet = {
  start: number
  end: number
  kind: 'FRAME' | 'WORD' | 'START' | 'RESTART' | 'STOP' | 'ADDRESS' | 'DATA'
  /** Raw payload, always MSB first. SPI uses value for MOSI and reply for MISO. */
  value?: string
  reply?: string
  direction?: 'R' | 'W' | '?'
  ack?: 'ACK' | 'NACK' | '?'
  issues: Issue[]
}
export type Decoded = { rows: Packet[]; limited: boolean }
export const MAX_ROWS = 10_000

function requirePins(...signals: (Signal | undefined)[]) {
  for (const signal of signals) {
    if (signal && signal.width !== 1) throw new Error('Expected a one-bit signal.')
  }
}

const unknown = (value: string) => /[xz]/.test(value)
const sample = (high: boolean) => (high ? '1' : '0')

/** UART estimation is a hint: the shortest observed pulse may span several bits. */
export function estimateBitTicks(line: Signal): number | undefined {
  const edges = line.changes
  let shortest = Infinity
  // Ignore any reset-to-idle interval before the first falling edge.
  let started = false
  for (let i = 1; i < edges.length && i < 4096; i++) {
    if (!started) {
      started = edges[i - 1].value === '1' && edges[i].value === '0'
      continue
    }
    if (unknown(edges[i - 1].value) || unknown(edges[i].value)) continue
    shortest = Math.min(shortest, edges[i].time - edges[i - 1].time)
  }
  return Number.isFinite(shortest) && shortest > 0 ? shortest : undefined
}

export type UartConfig = {
  bitTicks: number
  dataBits: number
  parity: 'none' | 'even' | 'odd'
  stopBits: 1 | 2
}

export function decodeUart(line: Signal, end: number, config: UartConfig): Decoded {
  requirePins(line)
  const { bitTicks, dataBits, parity, stopBits } = config
  if (
    !Number.isSafeInteger(bitTicks) ||
    bitTicks < 1 ||
    ![5, 6, 7, 8, 9].includes(dataBits) ||
    ![1, 2].includes(stopBits)
  ) {
    throw new Error('Invalid UART frame settings.')
  }
  const rows: Packet[] = []
  const stopStart = 1 + dataBits + Number(parity !== 'none')
  const frameLength = stopStart + stopBits
  let busyUntil = 0
  for (let i = 1; i < line.changes.length; i++) {
    const { time: start, value } = line.changes[i]
    if (start < busyUntil || line.changes[i - 1].value !== '1' || value !== '0') continue
    if (rows.length === MAX_ROWS) return { rows, limited: true }
    const row: Packet = {
      start,
      end: Math.min(end, start + bitTicks * frameLength),
      kind: 'FRAME',
      issues: [],
    }
    rows.push(row)
    // Compare integer offsets to the remaining window to avoid rounding times
    // beyond the end of the trace when a very large period has been entered.
    const center = (index: number) => {
      const offset = Math.floor((index + 0.5) * bitTicks)
      return offset > end - start ? undefined : valueAt(line, start + offset)
    }
    const first = center(0)
    if (first === undefined) {
      row.issues.push('partial')
      break
    }
    if (first !== '0') {
      row.issues.push('start')
      if (unknown(first)) row.issues.push('unknown')
      row.end = start + Math.floor(bitTicks / 2)
      continue
    }
    busyUntil = start + bitTicks * (frameLength - 0.5)
    let bits = ''
    let uncertain = false
    for (let n = 1; n < frameLength; n++) {
      const bit = center(n)
      if (bit === undefined) {
        row.issues.push('partial')
        break
      }
      uncertain ||= unknown(bit)
      if (n <= dataBits) bits = bit + bits
      else if (n < stopStart) {
        const oddOnes = bits.replaceAll('0', '').length % 2 === 1
        if (!uncertain && bit !== sample(parity === 'odd' ? !oddOnes : oddOnes))
          row.issues.push('parity')
      } else if (bit === '0' && !row.issues.includes('stop')) row.issues.push('stop')
    }
    if (bits) row.value = bits
    if (uncertain) row.issues.push('unknown')
  }
  return { rows, limited: false }
}

/** Walk two already sorted event streams, settling simultaneous changes together. */
function linePair(
  a: Signal,
  b: Signal | undefined,
  visit: (time: number, a0: string, b0: string, a1: string, b1: string) => boolean,
) {
  let i = 0,
    j = 0,
    left = 'x',
    right = 'x'
  for (;;) {
    const x = a.changes[i],
      y = b?.changes[j]
    const time = Math.min(x?.time ?? Infinity, y?.time ?? Infinity)
    if (time === Infinity) return false
    const oldLeft = left,
      oldRight = right
    if (x?.time === time) {
      left = x.value
      i++
    }
    if (y?.time === time) {
      right = y.value
      j++
    }
    if (visit(time, oldLeft, oldRight, left, right)) return true
  }
}

export type SpiPins = { clock: Signal; mosi?: Signal; miso?: Signal; cs?: Signal }
export type SpiConfig = { mode: number; lsbFirst: boolean; width: number; activeHigh: boolean }

export function decodeSpi({ clock, mosi, miso, cs }: SpiPins, end: number, config: SpiConfig): Decoded {
  requirePins(clock, mosi, miso, cs)
  if (!mosi && !miso) throw new Error('Select MOSI or MISO.')
  const { mode, lsbFirst, width, activeHigh } = config
  if (![0, 1, 2, 3].includes(mode) || !Number.isInteger(width) || width < 1 || width > 32)
    throw new Error('Invalid SPI settings.')
  const rows: Packet[] = []
  const level = sample(mode === 0 || mode === 3)
  let start = 0,
    tx = '',
    rx = ''
  const flush = (time: number, partial: boolean, uncertain = false) => {
    if (!tx && !rx) return false
    if (rows.length === MAX_ROWS) return true
    const issues: Issue[] = []
    if (partial) issues.push('partial')
    if (uncertain || unknown(tx + rx)) issues.push('unknown')
    rows.push({ kind: 'WORD', start, end: time, value: tx || undefined, reply: rx || undefined, issues })
    tx = rx = ''
    return false
  }
  const limited = linePair(clock, cs, (time, oldClock, _oldCs, clk, select) => {
    if (cs && select !== sample(activeHigh)) return flush(time, true, unknown(select))
    if (unknown(clk)) return flush(time, true, true)
    if (clk !== level || oldClock === clk || unknown(oldClock)) return false
    if (!tx && !rx) start = time
    const shift = (bits: string, pin: Signal) => {
      const bit = valueAt(pin, time)
      return lsbFirst ? bit + bits : bits + bit
    }
    if (mosi) tx = shift(tx, mosi)
    if (miso) rx = shift(rx, miso)
    return (tx || rx).length === width && flush(time, false)
  })
  return { rows, limited: limited || flush(end, true) }
}

export function decodeI2c(scl: Signal, sda: Signal, end: number, pullUp = false): Decoded {
  requirePins(scl, sda)
  const rows: Packet[] = []
  const logic = (value: string) => (pullUp && value === 'z' ? '1' : value)
  let open = false,
    address = true,
    bits = '',
    start = 0
  const emit = (time: number, partial = false) => {
    const issues: Issue[] = []
    if (partial) issues.push('partial')
    if (unknown(bits)) issues.push('unknown')
    const row: Packet = {
      start,
      end: time,
      kind: address ? 'ADDRESS' : 'DATA',
      value: bits.slice(0, address ? 7 : 8),
      issues,
    }
    if (address && bits.length >= 8) {
      row.direction = bits[7] === '1' ? 'R' : bits[7] === '0' ? 'W' : '?'
      if (bits.startsWith('11110')) issues.push('address10')
    }
    if (bits.length === 9) row.ack = bits[8] === '0' ? 'ACK' : bits[8] === '1' ? 'NACK' : '?'
    bits = ''
    address = false
    rows.push(row)
  }
  const limited = linePair(scl, sda, (time, a0, b0, a1, b1) => {
    const lastScl = logic(a0),
      clk = logic(a1),
      lastSda = logic(b0),
      data = logic(b1)
    if (open && unknown(clk)) {
      // A missing clock may have shifted the byte boundary. Resynchronize at START.
      if (bits) {
        if (rows.length === MAX_ROWS) return true
        emit(time, true)
      }
      const flags = rows[rows.length - 1].issues
      if (!flags.includes('unknown')) flags.push('unknown')
      flags.push('missingStop')
      open = false
    } else if (lastScl === '1' && clk === '1' && !unknown(lastSda + data) && lastSda !== data) {
      const isStart = data === '0'
      if (!open && !isStart) return false
      // The rising clock that prepares STOP / repeated START is not a data bit.
      bits = bits.slice(0, -1)
      if (bits) {
        if (rows.length === MAX_ROWS) return true
        emit(time, true)
      }
      if (rows.length === MAX_ROWS) return true
      rows.push({
        start: time,
        end: time,
        kind: isStart ? (open ? 'RESTART' : 'START') : 'STOP',
        issues: [],
      })
      open = isStart
      address = true
    } else if (open && lastScl === '0' && clk === '1') {
      if (!bits) start = time
      bits += data
      if (bits.length === 9) {
        if (rows.length === MAX_ROWS) return true
        emit(time)
      }
    }
    return false
  })
  if (!limited && open) {
    if (bits) {
      if (rows.length === MAX_ROWS) return { rows, limited: true }
      emit(end, true)
    }
    rows[rows.length - 1].issues.push('missingStop')
  }
  return { rows, limited }
}

export const hex = (bits?: string) => (bits ? '0x' + formatValue(bits, 'hex') : '')
export function csv(protocol: Protocol, timescale: string, rows: Packet[]) {
  const header =
    'protocol,timescale,start_tick,end_tick,type,bits,hex,miso_bits,miso_hex,direction,ack,issues'
  // Only generated fields go to CSV. Never interpolate signal paths or file names.
  return (
    [
      header,
      ...rows.map((r) =>
        [
          protocol,
          timescale,
          r.start,
          r.end,
          r.kind,
          r.value,
          hex(r.value),
          r.reply,
          hex(r.reply),
          r.direction,
          r.ack,
          r.issues.join('|'),
        ].join(','),
      ),
    ].join('\r\n') + '\r\n'
  )
}
