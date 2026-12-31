import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { assemble, hex, readROM } from '../src/cpu/assembler.ts'
import { execution } from '../src/cpu/cycles.ts'
import { advanced } from '../src/labs/advanced.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { inputFiles, runInputs } from '../src/studio/project.ts'
import { checkTrace } from '../src/studio/verification.ts'
import { synthesize } from '../src/synthesis/engine.ts'
import { parseVCD } from '../src/vcd.ts'

const cpu = advanced.find((s) => s.id === 'cpu')!.design
after(stopHDL)

test('assembler resolves forward and backward branches with mixed-case labels', () => {
  const source =
    'lda 0b10\nLDB 0xA\n LOOP: ADD b ; 加法\nOUT\nDEC B\nJNZ loop\nJNZ done\nNOP\ndone:\nHALT'
  const p = assemble(source)
  assert.ok(p.ok)
  assert.deepEqual(p.bytes.slice(0, 9), [0x12, 0x2a, 0x30, 0x40, 0x50, 0x62, 0x68, 0, 0xf0])
  assert.deepEqual(p.lines, [1, 2, 3, 4, 5, 6, 7, 8, 10])
  assert.equal(p.bytes.length, 16)
  assert.deepEqual(readROM(p.rom), p)
  const edited = readROM(p.rom.replace('12 2A', '11 2A'))
  assert.ok(edited.ok)
  assert.match(edited.source, /LDA 1/)
  assert.equal(edited.bytes[0], 0x11)
})

test('lossless disassembly covers all 256 bytes including ignored opcode bits', () => {
  for (let high = 0; high < 16; high++) {
    const bytes = Array.from({ length: 16 }, (_, i) => high * 16 + i)
    const p = readROM(bytes.map(hex).join(' '))
    assert.ok(p.ok)
    assert.deepEqual(p.bytes, bytes)
  }
  assert.ok(!readROM('10 20 f0').ok)
  assert.ok(!readROM('xx '.repeat(16)).ok)
  assert.ok(!readROM('00 '.repeat(17)).ok)
  assert.ok(readROM('@8 ' + '00 '.repeat(8) + '@0 ' + 'ff '.repeat(8)).ok)
})

test('diagnostics identify the invalid source line, operand and address boundaries', () => {
  for (const [text, line] of [
    ['; comment only', 1],
    ['nop\nBAD', 2],
    ['loop: NOP\nLoop: HALT', 2],
    ['JNZ unresolved', 1],
    ['LDA -1', 1],
    ['OUT\nLDB 16', 2],
    ['ADD A', 1],
    ['HALT 2', 1],
    ['.byte 0x100', 1],
    ['NOP\n'.repeat(17), 17],
  ] as const) {
    const p = assemble(text)
    assert.ok(!p.ok, text)
    assert.equal(p.line, line)
    assert.ok(p.message)
  }
})

test('recorded instruction uses the pre-edge PC with post-edge register values', async () => {
  const r = await runHDL(runInputs(cpu))
  assert.ok(r.vcd)
  const run = execution(parseVCD(r.vcd))
  assert.ok(run)
  assert.equal(run.cycles.length, 43)
  const at = (time: number) => run.cycles.find((c) => c.time === time)!
  assert.equal(run.cycles[0].time, 25)
  assert.deepEqual(at(45), {
    time: 45,
    pc: 2,
    instruction: 0x30,
    next: 3,
    a: 10,
    b: 10,
    led: 0,
    halted: false,
  })
  assert.equal(at(55).led, 10)
  assert.equal(at(75).next, 2)
  assert.equal(at(435).next, 6)
  assert.equal(at(445).halted, true)
  assert.equal(run.cycles.at(-1)?.led, 55)
})

test('an annotated custom ROM runs in Icarus, synthesizes, and retains the original project checks', async () => {
  const program = assemble('LDA 2 ; 初始值\nLDB 4\nloop: ADD B\nDEC B\nJNZ loop\nOUT\nHALT')
  assert.ok(program.ok)
  const draft = structuredClone(cpu)
  draft.files.find((f) => f.name === 'program.hex')!.text = program.rom
  const r = await runHDL(runInputs(draft))
  assert.equal(r.ok, true, r.log)
  assert.ok(r.vcd)
  const trace = parseVCD(r.vcd)
  const run = execution(trace)
  assert.ok(run)
  assert.equal(run.cycles.at(-1)?.led, 12)
  assert.equal(run.cycles.at(-1)?.halted, true)
  assert.ok(draft.checks.some((c) => !checkTrace(trace, c).passed))
  const { result } = await synthesize(inputFiles(draft, true), draft.top, (_, en) => en)
  assert.equal(result.root, 'tiny_cpu')
})
