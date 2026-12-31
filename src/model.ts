import { signalName, valueAt, formatValue, type Signal } from './vcd.ts'
export type T = (zh: string, en: string) => string
export type Demo = 'clock' | 'chaser' | 'pwm' | 'raster'
export const demos = (t: T) => ({
  clock: [t('数字时钟', 'Digital clock'), t('观察 BCD 进位和暂停', 'BCD rollover and pause')],
  chaser: [t('流水灯', 'LED chaser'), t('观察灯光移位与方向切换', 'Watch the LEDs change direction')],
  pwm: [t('PWM 调光', 'PWM dimmer'), t('比较脉宽与占空比', 'Explore pulse width and duty cycle')],
  raster: [t('VGA 彩条', 'VGA pattern'), t('从同步脉冲还原像素', 'Reconstruct pixels from sync pulses')],
})
export const parts = ['led', 'digits', 'sw', 'key'] as const
export type Part = (typeof parts)[number]
export const widths = { led: 8, digits: 24, sw: 8, key: 4 }
export const labels = (t: T) => ({
  led: t('LED 灯', 'LEDs'),
  digits: t('数码管', 'Display'),
  sw: t('拨码开关', 'Switches'),
  key: t('按键', 'Buttons'),
})
export type Mode = 'hex' | 'dec' | 'seg' | 'time'
export type Pin = { id: string; invert: boolean; offset: number }
export type Mapping = Record<Part, Pin>
const aliases = {
  led: ['led', 'leds', 'ledr', 'ledg', 'lights', 'ledout', 'light', 'ledbus', 'leddata', 'pwmout'],
  digits: [
    'digits',
    'bcd',
    'hex',
    'display',
    'timebcd',
    'digit',
    'number',
    'count',
    'seg',
    'segout',
    'dig',
  ],
  sw: ['sw', 'switch', 'switches', 'switchin', 'dipsw', 'dip'],
  key: ['key', 'keys', 'button', 'buttons', 'btn', 'btns', 'pushbutton', 'keyn', 'btnn'],
}

export function mapPins(signals: Signal[]): Mapping {
  const map = {} as Mapping
  for (const part of parts) {
    let best = Infinity
    let id = ''
    for (const s of signals) {
      const rank = aliases[part].indexOf(signalName(s).toLowerCase().replaceAll('_', ''))
      if (rank < 0) continue
      const score = rank + (s.width === widths[part] ? 0 : 2)
      if (score < best) {
        id = s.id
        best = score
      }
    }
    map[part] = { id, invert: false, offset: 0 }
  }
  return map
}
export function initialSignals(signals: Signal[], demo?: Demo) {
  const names = new Set(signals.map((s) => signalName(s).toLowerCase()))
  const stream = names.has('s_valid') && names.has('m_data') && names.has('m_ready')
  const order = stream
    ? ['clk', 's_data', 'm_data', 'm_valid', 'm_ready', 'm_last', 's_valid', 's_ready', 's_last', 'rst']
    : names.has('sclk') && names.has('mosi')
      ? ['cs_n', 'sclk', 'mosi', 'miso', 'led', 'sw']
      : names.has('sda') && names.has('scl')
        ? ['scl', 'sda', 'drive_low', 'nack', 'led', 'sw']
        : names.has('tx')
          ? ['clk', 'tx', 'busy', 'sw', 'key', 'led']
          : names.has('instruction') && names.has('pc')
            ? ['clk', 'pc', 'instruction', 'a', 'b', 'led']
            : demo === 'clock'
              ? ['clk', 'blink', 'led', 'seconds', 'carry', 'key', 'digits', 'sw']
              : demo === 'raster' || names.has('pclk')
                ? ['pclk', 'hsync', 'vsync', 'r', 'g', 'b']
                : ['clk', 'pwm_out', 'led', 'sw', 'key', 'digits']
  const priority = order
    .map((name) => signals.find((s) => signalName(s).toLowerCase() === name))
    .filter((s) => !!s)
  const seen = new Set<Signal['changes']>()
  const list: Signal[] = []
  for (const s of [...priority, ...signals]) {
    if (seen.has(s.changes)) continue
    seen.add(s.changes)
    list.push(s)
    if (list.length === (stream ? 10 : 6)) break
  }
  return list.map((s) => s.id)
}
export function pinBits(s: Signal | undefined, pin: Pin, time: number, width: number) {
  if (!s) return ''
  let value = valueAt(s, time)
  if (pin.offset) value = value.slice(0, -pin.offset)
  const bits = value.slice(-width)
  return pin.invert ? bits.replace(/[01]/g, (b) => (b === '0' ? '1' : '0')) : bits
}
const segmentTable: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  A: 'abcefg',
  B: 'cdefg',
  C: 'adef',
  D: 'bcdeg',
  E: 'adefg',
  F: 'aefg',
  X: 'g',
  Z: 'g',
  ' ': '',
}
export function display(bits: string, mode: Mode) {
  if (mode === 'seg') {
    const binary = bits.padStart(42, '0')
    return Array.from({ length: 6 }, (_, i) => {
      const group = binary.slice(7 * i, 7 * i + 7)
      if (/[xz]/i.test(group)) return 'g'
      return [...group]
        .reverse()
        .map((b, j) => (b === '1' ? 'abcdefg'[j] : ''))
        .join('')
    })
  }
  let value = bits ? formatValue(bits, mode === 'dec' ? 'dec' : 'hex') : ''
  if (value && mode === 'time') value = value.padStart(6, '0')
  if (value.length > 6) value = 'XXXXXX'
  return [...value.padStart(6, ' ')].map((d) => segmentTable[d])
}
export function scaleInfo(scale: string) {
  const unit = scale.replace(/^\d+/, '')
  const mult = parseInt(scale)
  const format = (tick: number) => String(BigInt(Math.round(tick)) * BigInt(mult)) + ' ' + unit
  return { unit, mult, format }
}
export function stepTime(times: number[], now: number, next: boolean) {
  let lo = 0,
    hi = times.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (next ? times[mid] <= now : times[mid] < now) lo = mid + 1
    else hi = mid
  }
  return times[next ? Math.min(lo, times.length - 1) : Math.max(lo - 1, 0)]
}
