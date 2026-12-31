import type { T } from '../model.ts'

const english: T = (_, en) => en
export const hex = (value: number) => value.toString(16).toUpperCase().padStart(2, '0')
const opcode = { NOP: 0, LDA: 1, LDB: 2, ADD: 3, OUT: 4, DEC: 5, JNZ: 6, HALT: 15 }
const note = '// WB-ASM '
const labelName = /^[A-Z_][A-Z0-9_]*$/i
export const maxSource = 8192
type Issue = { ok: false; line: number; message: string }
type Program = { ok: true; bytes: number[]; lines: number[]; source: string; rom: string }
type Result = Program | Issue
const issue = (line: number, message: string): Issue => ({ ok: false, line, message })

/** The RTL decodes only the upper nibble for instructions without an immediate. */
export function instruction(byte: number): string {
  const op = byte >> 4
  const n = byte & 15
  switch (op) {
    case 1:
      return 'LDA ' + n
    case 2:
      return 'LDB ' + n
    case 3:
      return 'ADD B'
    case 4:
      return 'OUT'
    case 5:
      return 'DEC B'
    case 6:
      return 'JNZ 0x' + hex(n)
    case 15:
      return 'HALT'
    default:
      return 'NOP'
  }
}

/** Two passes let a jump reference either a preceding or a following label. */
export function assemble(input: string, t: T = english): Result {
  const source = input.replace(/\r\n?/g, '\n')
  if (source.length > maxSource)
    return issue(1, t('汇编源码超过 8192 字符。', 'Assembly exceeds 8192 characters.'))
  const labels = new Map<string, number>()
  const words: { line: number; op: string; arg: string }[] = []
  for (const [index, raw] of source.split('\n').entries()) {
    const line = index + 1
    let code = raw
      .split(/;|\/\//, 1)[0]
      .trim()
      .toUpperCase()
    if (!code) continue
    if (words.length === 16) return issue(line, t('ROM 只有 16 个地址。', 'ROM holds 16 instructions.'))
    const colon = code.indexOf(':')
    if (colon >= 0) {
      const label = code.slice(0, colon).trim()
      if (!labelName.test(label))
        return issue(
          line,
          t('标签需要以字母或下划线开头。', 'Use a letter or underscore to start a label.'),
        )
      if (labels.has(label)) return issue(line, t('重复标签 ', 'Duplicate label ') + label)
      labels.set(label, words.length)
      code = code.slice(colon + 1).trim()
    }
    if (!code) continue
    const [op, ...args] = code.split(/\s+/)
    words.push({ line, op, arg: args.join(' ') })
  }
  if (!words.length) return issue(1, t('请输入至少一条指令。', 'Enter at least one instruction.'))

  const bytes: number[] = []
  for (const { line, op, arg } of words) {
    const raw = op === '.BYTE'
    if (!raw && !Object.hasOwn(opcode, op))
      return issue(line, t('未知指令 ', 'Unknown instruction ') + op)
    const high = raw ? 0 : opcode[op as keyof typeof opcode] << 4
    if (raw || op === 'LDA' || op === 'LDB' || op === 'JNZ') {
      let n = /^(?:0X[\dA-F]+|0B[01]+|\d+)$/.test(arg) ? Number(arg) : NaN
      if (op === 'JNZ' && labelName.test(arg)) {
        if (!labels.has(arg)) return issue(line, t('未定义标签 ', 'Undefined label ') + arg)
        n = labels.get(arg)!
      }
      const max = raw ? 255 : 15
      if (!Number.isInteger(n) || n > max)
        return issue(line, op + t(' 需要整数 0–', ' expects an integer from 0 to ') + max)
      bytes.push(high | n)
    } else {
      const register = op === 'ADD' || op === 'DEC'
      if (register && arg !== 'B') return issue(line, t('用法 ', 'Expected ') + op + ' B')
      if (!register && arg) return issue(line, op + t(' 无需操作数。', ' takes no operand.'))
      bytes.push(high)
    }
  }
  const lines = words.map((w) => w.line)
  while (bytes.length < 16) bytes.push(0)
  const data = [bytes.slice(0, 8), bytes.slice(8)].map((row) => row.map(hex).join(' ')).join('\n')
  // Keep the labels and comments through save/export. $readmemh ignores them.
  const listing = source
    .split('\n')
    .map((s) => note + s)
    .join('\n')
  return { ok: true, source, bytes, lines, rom: data + '\n' + listing + '\n' }
}

function disassemble(bytes: number[]) {
  const targets = new Set(bytes.filter((b) => b >> 4 === 6).map((b) => b & 15))
  let end = bytes.length - 1
  while (end > 0 && !targets.has(end) && bytes[end] === 0) end--
  return bytes
    .slice(0, end + 1)
    .map((byte, i) => {
      const op = byte >> 4
      const label = targets.has(i) ? 'L' + hex(i) + ': ' : '     '
      const code = instruction(byte)
      if (op === 6) return label + 'JNZ L' + hex(byte & 15)
      // Preserve unused low bits and all unassigned opcodes on round-trip.
      if ((op !== 1 && op !== 2 && byte & 15) || (op > 6 && op < 15))
        return label + '.byte 0x' + hex(byte) + ' ; ' + code
      return label + code
    })
    .join('\n')
}

/** Reject incomplete or unknown words rather than silently changing their HDL meaning. */
export function readROM(text: string, t: T = english): Result {
  const bytes: number[] = []
  const annotated: string[] = []
  let address = 0
  for (const [i, row] of text.replace(/\r\n?/g, '\n').split('\n').entries()) {
    if (row.startsWith(note)) annotated.push(row.slice(note.length))
    for (const token of row.split('//', 1)[0].match(/\S+/g) ?? []) {
      if (/^@0*[\da-f]$/i.test(token)) {
        address = parseInt(token.slice(1), 16)
        continue
      }
      if (!/^[\da-f]{1,2}$/i.test(token) || address >= 16 || bytes[address] !== undefined)
        return issue(
          i + 1,
          t('地址重复、越界或字节格式无效。', 'Duplicate address, overflow or invalid byte.'),
        )
      bytes[address++] = parseInt(token, 16)
    }
  }
  if (Object.keys(bytes).length !== 16)
    return issue(1, t('ROM 需要 16 个十六进制字节。', 'Expected 16 hexadecimal bytes.'))
  // A manual hex edit takes precedence over the last saved assembly.
  if (annotated.length) {
    const saved = assemble(annotated.join('\n'), t)
    if (saved.ok && bytes.every((b, i) => b === saved.bytes[i])) return saved
  }
  return assemble(disassemble(bytes), t)
}
