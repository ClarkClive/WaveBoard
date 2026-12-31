import assert from 'node:assert/strict'
import test from 'node:test'
import { unzipSync, strFromU8 } from 'fflate'
import { defaults, type Draft } from '../src/studio/project.ts'
import {
  checkPins,
  hardwareZip,
  mergeAssignments,
  pinCSV,
  portsFor,
  previewQuartus,
  readAssignments,
} from '../src/hardware/constraints.ts'

const t = (_: string, en: string) => en
const sample: Draft = {
  ...defaults,
  device: 'EXAMPLE123',
  clockSignal: 'clk',
  hardwarePeriod: 12.5,
  files: [
    {
      name: 'rtl/top.sv',
      role: 'rtl',
      text: 'module top(input clk, output [0:1] y); assign y={clk,~clk}; endmodule',
    },
    { name: 'rtl/defs.vh', role: 'data', text: '// test' },
    { name: 'tb.v', role: 'tb', text: 'module tb; endmodule' },
  ],
  pins: { clk: 'PIN_A1', 'y[0]': 'b2', 'y[1]': '7' },
}
const names = new Set(['clk', 'y[0]', 'y[1]'])

test('QSF import only accepts literal locations and excludes ambiguous entries', () => {
  const qsf = [
    'set_location_assignment PIN_A2 -to {clk}',
    'set_location_assignment -to "y[0]" PIN_a3',
    'set_location_assignment PIN_A2 -to y[1]',
    'set_location_assignment PIN_A4 -to y[1]',
    'set_global_assignment -name DEVICE OTHER',
    'set_location_assignment PIN_8 -to wrong',
    'set_location_assignment PIN_A1 -to clk; puts bogus',
    'set_location_assignment PIN_BAD -to [get_ports clk]',
    'set_location_assignment [replace] -to clk',
  ].join('\n')
  const result = readAssignments(qsf, 'qsf', names, t)
  assert.deepEqual(
    [...result.entries],
    [
      ['clk', 'A2'],
      ['y[0]', 'A3'],
    ],
  )
  assert.deepEqual(result.conflicts, ['y[1]'])
  assert.equal(result.skipped, 3)
  assert.equal(result.unknown, 1)
})

test('CSV maps named columns, quoted fields, unheaded pairs and explicit merge choices', () => {
  const csv = '\ufeff"Location",Direction,"Node Name"\r\n"PIN_A4",Input,clk\r\n11,"a, b","y[1]"'
  const { entries } = readAssignments(csv, 'csv', names, t)
  const prior = { clk: 'A1' }
  const preserved = mergeAssignments(prior, entries, false)
  assert.deepEqual(preserved.pins, { clk: 'A1', 'y[1]': '11' })
  assert.equal(preserved.existing, 1)
  assert.deepEqual(mergeAssignments(prior, entries, true).pins, { clk: 'A4', 'y[1]': '11' })
  assert.deepEqual(prior, { clk: 'A1' })
  assert.equal(readAssignments('clk,A5', 'csv', names, t).entries.get('clk'), 'A5')
})

test('pin checks cover collisions, malformed locations and stable CSV round trips', () => {
  const def = portsFor(sample)!
  const checked = checkPins(def, sample.pins)
  const round = readAssignments(pinCSV(checked.rows, sample.pins), 'csv', names, t)
  assert.deepEqual(
    [...round.entries],
    [
      ['clk', 'A1'],
      ['y[0]', 'B2'],
      ['y[1]', '7'],
    ],
  )
  const bad = { clk: 'PIN_', 'y[0]': 'A1', 'y[1]': 'pin_a1' }
  assert.deepEqual(checkPins(def, bad).invalid, names)
  assert.throws(() => hardwareZip({ ...sample, pins: bad }, true, t), /duplicate/)
  assert.throws(() => hardwareZip({ ...sample, clockSignal: 'y' }, true, t), /scalar/)
  assert.throws(() => hardwareZip({ ...sample, hardwarePeriod: undefined }, true, t), /period/)
  assert.throws(() => hardwareZip({ ...sample, device: '' }, true, t), /part number/)
})

test('complete archive uses relative paths, omits the bench and keeps hardware time independent', () => {
  const entries = unzipSync(hardwareZip(sample, false, t))
  assert.ok(entries['rtl/top.sv'] && entries['rtl/defs.vh'] && entries['top.qpf'])
  assert.equal(entries['tb.v'], undefined)
  assert.match(strFromU8(entries['top.qsf']), /SYSTEMVERILOG_FILE \{rtl\/top.sv\}/)
  assert.match(strFromU8(entries['top.sdc']), /-period 12\.5 /)
  assert.doesNotMatch(strFromU8(entries['WaveBoard.md']), /draft/i)
  assert.equal(sample.clock, defaults.clock)
})

test('incomplete exports require opt-in and do not invent unsupported assignments', () => {
  const partial = { ...sample, pins: { clk: 'A8' } }
  assert.throws(() => hardwareZip(partial, false, t), /draft/)
  const zip = unzipSync(hardwareZip(partial, true, t))
  assert.match(strFromU8(zip['WaveBoard.md']), /draft/)
  assert.match(strFromU8(zip['top.qsf']), /PIN_A8/)
  const unsupported = {
    ...sample,
    files: [{ ...sample.files[0], text: 'module top(input clk, output [N:0] y); endmodule' }],
  }
  assert.equal(portsFor(unsupported), undefined)
  assert.equal(previewQuartus(unsupported, t).draft, true)
  assert.throws(() => hardwareZip(unsupported, false, t), /draft/)
  const root = unzipSync(hardwareZip(unsupported, true, t))
  assert.doesNotMatch(strFromU8(root['top.qsf']), /location_assignment/)
  assert.equal(root['top.sdc'], undefined)
})
