import { scopeLabel, signalName, type Signal } from '../vcd.ts'
import type { Protocol } from './decode.ts'

export const busPins = {
  UART: ['line'],
  SPI: ['clock', 'mosi', 'miso', 'cs'],
  'I²C': ['scl', 'sda'],
} as const
export type Pin = (typeof busPins)[Protocol][number]
const names: Record<Pin, string[]> = {
  line: ['tx', 'uarttx', 'txd', 'uarttxd', 'serialtx', 'rx', 'uartrx', 'rxd', 'uartrxd', 'serialrx'],
  clock: ['sclk', 'sck', 'spiclk', 'spiclock', 'spisclk', 'spisck'],
  mosi: ['mosi', 'spimosi', 'copi', 'sdo', 'spiout'],
  miso: ['miso', 'spimiso', 'cipo', 'sdi', 'spiin'],
  cs: ['csn', 'ssn', 'spicsn', 'spissn', 'ncs', 'nss', 'cs', 'ss', 'spics', 'spiss'],
  scl: ['scl', 'i2cscl', 'sclpin'],
  sda: ['sda', 'i2csda', 'sdapin'],
}
export type PinMap = Partial<Record<Pin, Signal>>

/** Prefer a coherent bus on one instance. Leave ambiguous cross-scope connections manual. */
export function detectPins(signals: Signal[]) {
  const byScope = new Map<string, PinMap>()
  const normalize = (s: Signal) => signalName(s).toLowerCase().replaceAll('_', '')
  for (const signal of signals) {
    if (signal.width !== 1) continue
    const name = normalize(signal)
    const pin = (Object.keys(names) as Pin[]).find((p) => names[p].includes(name))
    if (!pin) continue
    const path = scopeLabel(signal)
    const group = byScope.get(path) ?? {}
    byScope.set(path, group)
    const old = group[pin]
    if (!old || names[pin].indexOf(name) < names[pin].indexOf(normalize(old))) group[pin] = signal
  }
  const pins: PinMap = {}
  for (const group of Object.values(busPins)) {
    let best = 0
    for (const candidate of byScope.values()) {
      const spiReady = group[0] === 'clock' && candidate.clock && (candidate.mosi || candidate.miso)
      const score = group.reduce<number>((n, p) => n + Number(!!candidate[p]), spiReady ? 4 : 0)
      if (score <= best) continue
      for (const p of group) pins[p] = candidate[p]
      best = score
    }
  }
  const protocol: Protocol = pins.line
    ? 'UART'
    : pins.clock && (pins.mosi || pins.miso)
      ? 'SPI'
      : pins.scl && pins.sda
        ? 'I²C'
        : 'UART'
  return { protocol, pins }
}
