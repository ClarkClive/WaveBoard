import { phaseAt, type Bar } from './engine.ts'
import { lanes } from './pattern.ts'

export const sampleRate = 44100
export const minimumBpm = 70
export const maximumBpm = 180
const tau = 2 * Math.PI

// A tiny deterministic drum kit. High-pass the seeded noise for the hats.
// Pitch slides use the integral of frequency, so the oscillator phase is continuous.
function voice(lane: number, note: number) {
  const duration = [0.3, 0.22, 0.085, 0.095, 0.24, 0.45][lane]
  const samples = new Float32Array(Math.round(duration * sampleRate))
  const pitch = 440 * 2 ** ((note - 69) / 12)
  let seed = 1734
  let last = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate
    const angle = tau * t
    let value = 0
    if (lane === 0) {
      value = 0.9 * Math.sin(48 * angle + tau * 2.8 * (1 - Math.exp(-t * 61))) * Math.exp(-t * 16)
    } else if (lane === 1 || lane === 2) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      value =
        lane === 1
          ? (0.49 * noise + 0.32 * Math.sin(185 * angle) * Math.exp(-t * 14)) * Math.exp(-t * 23)
          : 0.16 * (noise - last) * Math.exp(-t * 60)
      last = noise
    } else if (lane === 3) {
      value = (0.27 * Math.sin(934 * angle) + 0.17 * Math.sin(1410 * angle)) * Math.exp(-t * 63)
    } else if (lane === 4) {
      value = (0.49 * Math.sin(0.5 * pitch * angle) + 0.11 * Math.sin(pitch * angle)) * Math.exp(-t * 12)
    } else {
      const bell = 2 * pitch * angle
      value = 0.31 * Math.sin(bell + 0.7 * Math.sin(bell * 2.01) * Math.exp(-t * 12)) * Math.exp(-t * 9)
    }
    const attack = lane >= 4 ? 0.006 : 0.0009
    samples[i] = value * Math.min(1, t / attack, (duration - t) / 0.012)
  }
  return samples
}

// All voices are synthesized locally. Wrap the effect tails into the next
// downbeat so a repeating AudioBuffer and a looped WAV sound identical.
export function renderBar(bar: Bar, bpm: number) {
  if (!Number.isInteger(bpm) || bpm < minimumBpm || bpm > maximumBpm) throw RangeError('Invalid tempo')
  const pcm = new Float32Array(Math.round((240 * sampleRate) / bpm))
  const pool = new Map<number, Float32Array>()
  for (const [step, trigger] of bar.triggers.entries()) {
    const start = Math.round(phaseAt(bar, step) * pcm.length)
    for (let lane = 0; lane < lanes.length; lane++) {
      if (!(trigger.gates & (1 << lane))) continue
      const key = lane < 4 ? lane : (trigger.note << 3) + lane
      const samples = pool.get(key) ?? voice(lane, trigger.note)
      pool.set(key, samples)
      for (let i = 0; i < samples.length; i++) pcm[(start + i) % pcm.length] += samples[i]
    }
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.84 * Math.tanh(pcm[i])
  return pcm
}

export function encodeWav(pcm: Float32Array) {
  const bytes = new Uint8Array(44 + 2 * pcm.length)
  const wav = new DataView(bytes.buffer)
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset)
  tag(0, 'RIFF')
  wav.setUint32(4, bytes.length - 8, true)
  tag(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true) // Linear PCM
  wav.setUint16(22, 1, true) // Mono
  wav.setUint32(24, sampleRate, true)
  wav.setUint32(28, 2 * sampleRate, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  tag(36, 'data')
  wav.setUint32(40, 2 * pcm.length, true)
  for (let i = 0; i < pcm.length; i++) wav.setInt16(44 + i * 2, Math.round(pcm[i] * 32767), true)
  return bytes
}
