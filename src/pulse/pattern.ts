import type { DesignFile } from '../studio/project.ts'

export const patternFile = 'pattern.hex'
export const steps = 16
export const minimumNote = 24
export const maximumNote = 84
export const lanes = [
  ['底鼓', 'Kick'],
  ['军鼓', 'Snare'],
  ['踩镲', 'Hat'],
  ['边击', 'Rim'],
  ['贝斯', 'Bass'],
  ['琴音', 'Keys'],
] as const
export const noteName = (note: number) =>
  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][note % 12] +
  (Math.floor(note / 12) - 1)

// Each lane is one bit of the word. The top byte sets the shared root pitch.
function pattern(pitches: number[], ...tracks: string[]) {
  return pitches.map((note, step) =>
    tracks.reduce((word, row, lane) => word | (row[step] === 'x' ? 1 << lane : 0), note << 8),
  )
}

export const presets = [
  {
    name: ['夜行', 'Night walk'],
    words: pattern(
      [48, 48, 55, 58, 51, 55, 51, 55, 53, 53, 58, 55, 48, 55, 51, 55],
      'x.....x.x..x....',
      '....x.......x...',
      'x.x.x.x.x.x.x.xx',
      '...x.....x....x.',
      'x.....x.x..x.x..',
      '..xx.x....x...x.',
    ),
  },
  {
    name: ['潮汐', 'Tidal'],
    words: pattern(
      [45, 52, 55, 57, 48, 55, 52, 48, 50, 57, 60, 62, 55, 52, 48, 52],
      'x...x...x...x...',
      '....x.......x..x',
      '..x...x...x...x.',
      '.x.....x...x....',
      'x..x..xx.x..x.x.',
      '.x..xx..x.x..x..',
    ),
  },
  {
    name: ['玻璃屋', 'Glasshouse'],
    words: pattern(
      [50, 57, 54, 62, 47, 54, 59, 54, 45, 52, 49, 57, 43, 50, 55, 49],
      'x....x....x....x',
      '....x.......x...',
      '..xx..xx..xx..xx',
      'x..x..x..x..x.x.',
      'x...x...x...x...',
      '.xxx..xx.x.x.xx.',
    ),
  },
]

export function encodePattern(words: number[]) {
  return words
    .map((word, i) => word.toString(16).toUpperCase().padStart(4, '0') + ((i + 1) % 4 ? ' ' : '\n'))
    .join('')
}

// Do not rewrite an address directive, Verilog X/Z, macro, or an unsupported
// file layout behind the user's back. Keep line comments and spacing intact.
const token = /\/\/[^\n\r]*|[^\s/]+|\//g
export function readPattern(text: string): number[] | undefined {
  const words: number[] = []
  for (const [item] of text.matchAll(token)) {
    if (item.startsWith('//')) continue
    if (words.length >= steps || !/^[0-9a-f]{4}$/i.test(item)) return
    const word = parseInt(item, 16)
    const note = word >> 8
    if (word & 0xc0 || note < minimumNote || note > maximumNote) return
    words.push(word)
  }
  if (words.length === steps) return words
}

export function writePattern(files: DesignFile[], words: number[]): DesignFile[] {
  const file = files.find((f) => f.name === patternFile && f.role === 'data')
  if (!file || !readPattern(file.text) || !readPattern(encodePattern(words)))
    throw Error('Invalid pattern.hex')
  let i = 0
  const text = file.text.replace(token, (item) =>
    item.startsWith('//') ? item : words[i++].toString(16).toUpperCase().padStart(4, '0'),
  )
  return files.map((f) => (f === file ? { ...file, text } : f))
}
