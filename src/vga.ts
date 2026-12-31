import { signalName, type Signal } from './vcd.ts'

export type VgaPins = Record<'clk' | 'hsync' | 'vsync' | 'r' | 'g' | 'b', Signal>
export type VgaCrop = { x: number; y: number; width: number; height: number }
export type VgaFrame = {
  start: number
  end: number
  width: number
  height: number
  pixels: Uint8ClampedArray<ArrayBuffer>
}

const names: Record<keyof VgaPins, string[]> = {
  clk: ['pclk', 'pixelclk', 'pixclk', 'pixelclock', 'vgaclk', 'clk25mhz', 'clk25m', 'clk25', 'clk'],
  hsync: ['vgahsync', 'vgahs', 'vgahsyncn', 'vgahsn', 'hsync', 'hsyncn', 'hs'],
  vsync: ['vgavsync', 'vgavs', 'vgavsyncn', 'vgavsn', 'vsync', 'vsyncn', 'vs'],
  r: ['vgar', 'vgared', 'red', 'r'],
  g: ['vgag', 'vgagreen', 'green', 'g'],
  b: ['vgab', 'vgablue', 'blue', 'b'],
}
const keys = Object.keys(names) as (keyof VgaPins)[]
const normalize = (signal: Signal) => signalName(signal).toLowerCase().replaceAll('_', '')

function validWidth(key: keyof VgaPins, width: number) {
  return key === 'r' || key === 'g' || key === 'b' ? width >= 1 && width <= 8 : width === 1
}

/** Prefer a complete set in one instance, then allow pins routed across scopes. */
export function detectVga(signals: Signal[]): VgaPins | undefined {
  const groups = new Map<string, Partial<VgaPins>>()
  const global: Partial<VgaPins> = {}
  for (const signal of signals) {
    const name = normalize(signal)
    const key = keys.find((k) => names[k].includes(name))
    if (!key || !validWidth(key, signal.width)) continue
    const scope = signal.path.slice(0, -signal.name.length)
    const group = groups.get(scope) ?? {}
    groups.set(scope, group)
    for (const candidate of [group, global]) {
      const old = candidate[key]
      if (!old || names[key].indexOf(name) < names[key].indexOf(normalize(old))) {
        candidate[key] = signal
      }
    }
  }
  // A testbench's generic "clk" may drive a faster system clock while the
  // nested display driver exposes a dedicated pixel clock.
  let fallback: VgaPins | undefined
  for (const group of groups.values()) {
    if (!keys.every((key) => group[key])) continue
    const pins = group as VgaPins
    if (normalize(pins.clk) !== 'clk') return pins
    fallback ??= pins
  }
  if (fallback) return fallback
  if (keys.every((key) => global[key])) return global as VgaPins
}

// Trace order is monotonic. Each pin's event stream is scanned once, including
// any data transitions that settled at exactly the sampling edge.
function sampler(signal: Signal) {
  let index = 0
  let value = 'x'
  return (time: number) => {
    const events = signal.changes
    while (index < events.length && events[index].time <= time) {
      value = events[index++].value
    }
    return value
  }
}

function channel(signal: Signal) {
  const sample = sampler(signal)
  const max = (1 << signal.width) - 1
  return (time: number) => Math.round((Number('0b' + sample(time)) * 255) / max)
}

const MAX_DIMENSION = 4096
const MAX_PIXELS = 4_194_304

/**
 * Capture on rising pixel clocks while both negative-polarity syncs are high.
 * Sync pulses blank their samples. The optional window trims porch intervals,
 * measured from the first post-sync pixel and line. Keep partial captures.
 */
export function decodeVga(pins: VgaPins, crop?: VgaCrop): VgaFrame[] {
  for (const key of keys) {
    if (!validWidth(key, pins[key].width))
      throw new Error('VGA needs single-bit clock and sync pins, and 1–8 bits per colour.')
  }
  if (
    crop &&
    (!Object.values(crop).every(Number.isSafeInteger) ||
      crop.x < 0 ||
      crop.y < 0 ||
      crop.width < 1 ||
      crop.height < 1 ||
      crop.x + crop.width > MAX_DIMENSION ||
      crop.y + crop.height > MAX_DIMENSION)
  ) {
    throw new Error('Invalid VGA crop. Coordinates and dimensions must fit within 4096 × 4096.')
  }

  const hs = sampler(pins.hsync)
  const vs = sampler(pins.vsync)
  const red = channel(pins.r)
  const green = channel(pins.g)
  const blue = channel(pins.b)
  const frames: VgaFrame[] = []
  let allocated = 0
  let start = 0
  let end = 0
  let inFrame = false
  let row: number[] | undefined
  let lines: number[][] = []

  function finishFrame() {
    if (!lines.length) return
    const x = crop?.x ?? 0
    const y = crop?.y ?? 0
    const width = crop?.width ?? Math.max(...lines.map((line) => line.length))
    const height = crop?.height ?? lines.length
    // A single long row among many tiny rows can amplify a small trace into
    // a large sparse rectangle. Bound allocation across the entire capture.
    allocated += width * height
    if (allocated > MAX_PIXELS || frames.length >= 512)
      throw new Error('VGA capture too large. Use a shorter trace or a smaller crop.')
    const pixels = new Uint8ClampedArray(width * height * 4)
    for (let j = 0; j < height && j + y < lines.length; j++) {
      const line = lines[j + y]
      for (let i = 0; i < width && i + x < line.length; i++) {
        const rgb = line[i + x]
        const offset = (j * width + i) * 4
        pixels[offset] = rgb >>> 16
        pixels[offset + 1] = (rgb >>> 8) & 255
        pixels[offset + 2] = rgb & 255
        pixels[offset + 3] = 255
      }
    }
    frames.push({ start, end, width, height, pixels })
    lines = []
  }

  let previous = 'x'
  for (const { time, value } of pins.clk.changes) {
    const rising = previous === '0' && value === '1'
    previous = value
    if (!rising) continue
    if (vs(time) !== '1') {
      finishFrame()
      inFrame = false
      row = undefined
      continue
    }
    if (!inFrame) {
      start = time
      inFrame = true
    }
    end = time
    if (hs(time) !== '1') {
      row = undefined
      continue
    }
    if (!row) {
      if (lines.length >= MAX_DIMENSION)
        throw new Error('VGA frame exceeds 4096 lines. Check vertical sync.')
      row = []
      lines.push(row)
    }
    if (row.length >= MAX_DIMENSION)
      throw new Error('VGA line exceeds 4096 samples. Check horizontal sync.')
    const r = red(time)
    const g = green(time)
    const b = blue(time)
    // Unknown/high-impedance colour is shown in magenta.
    row.push(Number.isNaN(r + g + b) ? 0xff00ff : (r << 16) | (g << 8) | b)
  }
  finishFrame()
  if (!frames.length)
    throw new Error('No VGA pixels found. Check the pixel clock and active-low sync signals.')
  return frames
}

/** Hold the preceding frame through vertical blanking. */
export function frameAt(frames: VgaFrame[], time: number): VgaFrame | undefined {
  for (let i = frames.length - 1; i > 0; i--) {
    if (frames[i].start <= time) return frames[i]
  }
  return frames[0]
}
