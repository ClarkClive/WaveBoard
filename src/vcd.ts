/** Time is in integer ticks of the file's timescale. Values are MSB first. */
export type Change = { time: number; value: string }
export type Signal = {
  id: string
  name: string
  path: string
  width: number
  changes: Change[]
  /** Raw HDL tokens. Dots inside escaped identifiers are not hierarchy separators. */
  scope?: string[]
  range?: [number, number]
  pin?: number
  escaped?: boolean
}
export type Trace = { signals: Signal[]; end: number; timescale: string; times: number[] }
export type Radix = 'bin' | 'hex' | 'dec' | 'signed'

export const MAX_FILE_SIZE = 32 * 1024 * 1024

/** A Verilog escape extends to the next whitespace, including dots and brackets. */
function scopePath(scope: string[]): string {
  return scope
    .map((part) =>
      part.startsWith('\\') ? part + ' ' : part.includes('.') ? JSON.stringify(part) : part,
    )
    .join('.')
}

export function scopeLabel(s: Signal): string {
  return s.scope ? scopePath(s.scope).trimEnd() : s.path.slice(0, -s.name.length).replace(/\.$/, '')
}

export function signalName(s: Signal): string {
  return s.name.replace(/^\\/, '').replace(/ \[/g, '[')
}

/** Offsets count from the rightmost (least-significant) bit in either direction. */
export function bitRange(s: Signal, offset = 0, count = s.width): string {
  if (s.width === 1 && !s.range) return ''
  const [left, right] = s.range ?? [s.width - 1, 0]
  const step = left < right ? -1 : 1
  return `[${right + step * Math.min(s.width - 1, offset + count - 1)}:${right + step * offset}]`
}

function referenceInfo(reference: string[], width: number) {
  const escaped = reference[0].startsWith('\\')
  // Only a separate suffix can select part of an escaped identifier. In
  // particular, "\\led[0]" is a literal identifier, "\\led [0]" is a pin.
  const text = (escaped ? reference.slice(1) : reference).join('')
  const prefix = escaped ? reference[0] : ''
  const vector = /\[(-?\d+):(-?\d+)\]$/.exec(text)
  if (vector) {
    const range: [number, number] = [Number(vector[1]), Number(vector[2])]
    if (range.every(Number.isSafeInteger) && Math.abs(range[0] - range[1]) + 1 === width) {
      return { name: prefix + text.slice(0, vector.index), escaped, range }
    }
  }
  const index = width === 1 && /\[(-?\d+)\]$/.exec(text)
  const name = prefix + (escaped && text ? ' ' : '') + text
  if (index && Number.isSafeInteger(Number(index[1]))) return { name, escaped, pin: Number(index[1]) }
  return { name, escaped }
}

function normalize(bits: string, width: number): string {
  // VCD omits leading zeroes, or repeated leading X/Z bits.
  const value = bits.toLowerCase()
  const head = value[0]
  return value.slice(-width).padStart(width, head === 'x' || head === 'z' ? head : '0')
}

/** Parse standard digital VCD without allocating a token array for the entire file. */
export function parseVCD(text: string): Trace {
  if (text.length > MAX_FILE_SIZE) throw new Error('VCD exceeds the 32 MiB limit.')
  const tokens = /\S+/g
  const next = () => tokens.exec(text)?.[0]
  const scopes: string[] = []
  const signals: Signal[] = []
  const byCode = new Map<string, Signal>()
  const ids = new Set<string>()
  const times = [0]
  let timescale = '1ns'
  let time = 0
  let header = true
  let updates = 0
  let expandedBits = 0
  let pathLength = 0

  function readDirective(directive: string, keep: boolean): string[] {
    const fields: string[] = []
    let token: string | undefined
    while ((token = next()) !== '$end') {
      if (token === undefined) throw new Error(`Missing $end after ${directive}.`)
      if (!keep) continue
      if (fields.length >= 16 || token.length > 4096) throw new Error('Oversized VCD declaration.')
      fields.push(token)
    }
    return fields
  }

  function declare(fields: string[]) {
    const [kind, size, code, ...reference] = fields
    if (!kind || !code || !reference.length) throw new Error('Incomplete $var declaration.')
    // Real and string records have no digital representation.
    if (/^(real|realtime|shortreal|string)$/i.test(kind)) return
    const width = Number(size)
    if (!/^\d+$/.test(size) || width < 1 || width > 4096) {
      throw new Error('Signal widths must be between 1 and 4096 bits.')
    }
    const info = referenceInfo(reference, width)
    const { name } = info
    const path = scopes.length ? scopePath(scopes) + '.' + name : name
    pathLength += path.length
    if (!name || path.length > 4096 || pathLength > 8 * 1024 * 1024) {
      throw new Error('Invalid or oversized VCD signal path.')
    }
    if (signals.length >= 10_000) throw new Error('VCD exceeds the 10,000 signal limit.')
    // Aliases in nested modules share the same event storage.
    const alias = byCode.get(code)
    if (alias && alias.width !== width) throw new Error('VCD aliases have inconsistent widths.')
    // Preserve simple IDs for existing projects and use token boundaries for
    // names with punctuation that can also occur in a path or a bit select.
    const base = signalId(scopes, name, path)
    let id = base
    let suffix = signals.length
    while (ids.has(id)) id = `${base}#${++suffix}`
    ids.add(id)
    const signal = { id, ...info, scope: scopes.slice(), path, width, changes: alias?.changes ?? [] }
    signals.push(signal)
    if (!alias) byCode.set(code, signal)
  }

  function record(code: string | undefined, bits: string) {
    const signal = code && byCode.get(code)
    if (!signal) throw new Error(`Unknown VCD identifier at tick ${time}.`)
    expandedBits += signal.width
    if (++updates > 1_000_000 || expandedBits > 64 * 1024 * 1024) {
      throw new Error('Trace too large. Dump fewer signals or a shorter time interval.')
    }
    const value = normalize(bits, signal.width)
    const changes = signal.changes
    const last = changes[changes.length - 1]
    // Multiple delta cycles at a tick resolve to the final value.
    if (last?.time === time) changes.pop()
    if (changes[changes.length - 1]?.value !== value) changes.push({ time, value })
  }

  let token: string | undefined
  while ((token = next()) !== undefined) {
    if (token[0] === '$') {
      if (token.length > 128) throw new Error('Invalid VCD directive.')
      if (token.startsWith('$dumpports'))
        throw new Error('EVCD port dumps are unsupported. Export digital VCD instead.')
      // Dump blocks contain ordinary value changes, so consume only the marker.
      if (token === '$end' || /^\$dump(vars|all|on|off)$/.test(token)) continue
      const declaration = ['$timescale', '$scope', '$upscope', '$var', '$enddefinitions'].includes(token)
      if (declaration && !header) throw new Error('Unexpected declaration after $enddefinitions.')
      const fields = readDirective(token, declaration)
      switch (token) {
        case '$timescale': {
          const scale = fields.join('').toLowerCase()
          if (!/^(1|10|100)(s|ms|us|ns|ps|fs)$/.test(scale)) throw new Error('Invalid VCD timescale.')
          timescale = scale
          break
        }
        case '$scope':
          if (!fields[1] || scopes.length >= 128) throw new Error('Invalid or deeply nested VCD scope.')
          scopes.push(fields[1])
          break
        case '$upscope':
          if (!scopes.pop()) throw new Error('Unmatched VCD $upscope.')
          break
        case '$var':
          declare(fields)
          break
        case '$enddefinitions':
          header = false
          break
      }
      continue
    }

    if (header) throw new Error('Expected VCD declarations followed by $enddefinitions.')
    switch (token[0]) {
      case '#': {
        const tick = Number(token.slice(1))
        if (!/^#\d+$/.test(token) || !Number.isSafeInteger(tick) || tick < time) {
          throw new Error('VCD timestamps must be non-decreasing safe integers.')
        }
        if (tick > time) times.push(tick)
        if (times.length > 1_000_001) throw new Error('VCD exceeds one million timestamps.')
        time = tick
        break
      }
      case '0':
      case '1':
      case 'x':
      case 'X':
      case 'z':
      case 'Z':
        record(token.slice(1), token[0])
        break
      case 'b':
      case 'B':
        if (!/^b[01xz]+$/i.test(token)) throw new Error(`Invalid binary value at tick ${time}.`)
        record(next(), token.slice(1))
        break
      case 'r':
      case 'R':
      case 's':
      case 'S':
        if (!next()) throw new Error('Missing identifier for a real or string value.')
        break
      default:
        throw new Error(`Unsupported VCD value change at tick ${time}.`)
    }
  }
  if (header) throw new Error('Missing VCD $enddefinitions.')
  if (!signals.length) throw new Error('No digital signals found in this VCD.')
  return { signals, end: time, timescale, times }
}

function signalId(scope: string[], name: string, path: string): string {
  return name.includes('.') ||
    name.startsWith('\\') ||
    scope.some((s) => s.includes('.') || s.startsWith('\\'))
    ? JSON.stringify([...scope, name])
    : path
}

/** Index of the first event strictly after an integer or fractional cursor time. */
export function indexAfter(changes: readonly Change[], time: number): number {
  let lo = 0
  let hi = changes.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (changes[mid].time <= time) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Last event at or before the cursor. Undriven signals remain unknown. */
export function valueAt(signal: Signal, time: number): string {
  return signal.changes[indexAfter(signal.changes, time) - 1]?.value ?? 'x'.repeat(signal.width)
}

export function formatValue(bits: string, radix: Radix): string {
  if (!bits) return '—'
  if (radix === 'bin') return bits.toUpperCase()
  if (radix === 'hex') {
    let hex = ''
    for (let end = bits.length; end > 0; end -= 4) {
      const nibble = bits.slice(Math.max(0, end - 4), end)
      const digit = /x/i.test(nibble) ? 'X' : /z/i.test(nibble) ? 'Z' : parseInt(nibble, 2).toString(16)
      hex = digit + hex
    }
    return hex.toUpperCase()
  }
  if (/x/i.test(bits)) return 'X'
  if (/z/i.test(bits)) return 'Z'
  const value = BigInt('0b' + bits)
  return (radix === 'signed' ? BigInt.asIntN(bits.length, value) : value).toString()
}

/**
 * Some ModelSim exports split a bus into scalar pins. Return extra vectors
 * only for contiguous zero-based indices, keeping the original signals intact.
 */
export function groupBuses(signals: Signal[]): Signal[] {
  const groups = new Map<string, Signal[]>()
  const taken = new Set(signals.map((s) => s.id))
  for (const signal of signals) {
    if (signal.width !== 1 || (signal.escaped && signal.pin === undefined)) continue
    const match = /\[-?\d+\]$/.exec(signal.name)
    if (!match || match.index === 0) continue
    const path = signal.path.slice(0, -match[0].length).trimEnd()
    const name = signal.name.slice(0, match.index).trimEnd()
    const id = signalId(signal.scope ?? [], name, path)
    if (taken.has(id)) continue
    const group = groups.get(id) ?? []
    group.push(signal)
    groups.set(id, group)
  }

  let changeBudget = 100_000
  let bitBudget = 8 * 1024 * 1024
  const buses: Signal[] = []
  const pin = (s: Signal) => s.pin ?? Number(s.name.slice(s.name.lastIndexOf('[') + 1, -1))
  for (const [id, pins] of groups) {
    const width = pins.length
    if (width < 2 || width > 128) continue
    pins.sort((a, b) => pin(b) - pin(a))
    if (pins.some((s, i) => pin(s) !== width - 1 - i)) continue
    const count = pins.reduce((n, s) => n + s.changes.length, 0)
    if (count > changeBudget || count * width > bitBudget) continue
    changeBudget -= count
    bitBudget -= count * width

    const changes: Change[] = []
    const bits = pins.map(() => 'x')
    const indices = pins.map(() => 0)
    for (;;) {
      let time = Infinity
      for (let i = 0; i < width; i++) {
        const event = pins[i].changes[indices[i]]
        if (event && event.time < time) time = event.time
      }
      if (time === Infinity) break
      for (let i = 0; i < width; i++) {
        const event = pins[i].changes[indices[i]]
        if (event?.time === time) {
          bits[i] = event.value
          indices[i]++
        }
      }
      changes.push({ time, value: bits.join('') })
    }
    const { scope, escaped } = pins[0]
    const name = pins[0].name.replace(/ ?\[\d+\]$/, '')
    const path = pins[0].path.replace(/ ?\[\d+\]$/, '')
    buses.push({ id, name, path, width, changes, scope, escaped, range: [width - 1, 0] })
  }
  return buses
}
