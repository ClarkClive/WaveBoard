import { pulseLab } from './index.ts'
import { readPattern, writePattern } from './pattern.ts'

// Deliberately narrow interchange format. No source, filenames, project name
// or compiler arguments ever come from the fragment.
export function patternLink(words: number[], bpm: number) {
  const noteData = words.map((w) => w.toString(16).padStart(4, '0')).join('')
  const hash = '#p1=' + bpm + '-' + noteData
  if (!sharedPulse(hash)) throw Error('Unsupported tempo or pattern')
  return '?lab=pulse' + hash
}
export function sharedPulse(hash: string) {
  const match = /^#p1=(\d{2,3})-([0-9a-fA-F]{64})$/.exec(hash)
  if (!match || Number(match[1]) < 70 || Number(match[1]) > 180) return
  const words = readPattern(match[2].match(/.{4}/g)!.join(' '))
  if (!words) return
  return {
    ...pulseLab.design,
    name: 'Pulse · Mix',
    pulseBpm: Number(match[1]),
    files: writePattern(pulseLab.design.files, words),
  }
}
