import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bitRange,
  formatValue,
  groupBuses,
  parseVCD,
  scopeLabel,
  signalName,
  valueAt,
} from '../src/vcd.ts'

const singlePin = '$var wire 1 ! pin $end $enddefinitions $end'

test('parses nested scopes, multiline directives, CRLF and aliases', () => {
  const trace = parseVCD(
    `\uFEFF$version Icarus Verilog $end
    $timescale
       10 ps
    $end
    $scope module tb $end
    $var reg 1 ! clk $end
    $var wire 8 #A led [7:0] $end
    $scope module uut $end
    $var wire 8 #A out[7:0] $end
    $upscope $end
    $upscope $end
    $enddefinitions $end
    #0 $dumpvars 0! b1 #A $end
    #3 1!
    $comment #123 1! $end
    #6 0! B11110000 #A
    #9`.replaceAll('\n', '\r\n'),
  )
  assert.equal(trace.timescale, '10ps')
  assert.deepEqual(trace.times, [0, 3, 6, 9])
  assert.equal(trace.end, 9)
  assert.deepEqual(
    trace.signals.map((s) => s.path),
    ['tb.clk', 'tb.led', 'tb.uut.out'],
  )
  const [clk, led, alias] = trace.signals
  assert.equal(alias.changes, led.changes)
  assert.equal(valueAt(led, 0), '00000001')
  assert.equal(valueAt(clk, 2.99), '0')
  assert.equal(valueAt(clk, 3), '1')
  assert.equal(valueAt(alias, 9), '11110000')
})

test('keeps the final value per tick and drops redundant signal changes', () => {
  const trace = parseVCD(`${singlePin} 0! #1 1! #1 0! #2 1! 0! 1! #3 1!`)
  assert.equal(trace.timescale, '1ns')
  assert.deepEqual(trace.times, [0, 1, 2, 3])
  assert.deepEqual(trace.signals[0].changes, [
    { time: 0, value: '0' },
    { time: 2, value: '1' },
  ])
})

test('supports empty initial states, high impedance, unknowns and dump controls', () => {
  const trace = parseVCD(`
    $var tri 5 $ pins [4 : 0] $end $enddefinitions $end
    #1 $dumpvars bZ $ $end #2 bX10 $ #3 $dumpoff bx $ $end
    #4 $dumpon b101 $ $end #5 $dumpall b1zzzz $ $end`)
  const pins = trace.signals[0]
  assert.equal(pins.name, 'pins')
  assert.deepEqual(
    trace.times.map((t) => valueAt(pins, t)),
    ['xxxxx', 'zzzzz', 'xxx10', 'xxxxx', '00101', '1zzzz'],
  )
  assert.equal(valueAt(parseVCD(singlePin).signals[0], 0), 'x')
})

test('ignores real and string records while reading digital signals', () => {
  const trace = parseVCD(`$var real 1 r analog $end $var string 0 s label $end
    ${singlePin} r1.1e-5 r shelLo s 1!`)
  assert.equal(trace.signals.length, 1)
  assert.equal(valueAt(trace.signals[0], 0), '1')
})

test('disambiguates repeated paths and treats special names as ordinary text', () => {
  const trace = parseVCD(`$var reg 1 ? __proto__ $end $var wire 1 ! __proto__ $end
    $var wire 1 " \\some.name $end $enddefinitions $end 0? 1! z"`)
  assert.equal(new Set(trace.signals.map((s) => s.id)).size, 3)
  assert.deepEqual(
    trace.signals.map((s) => valueAt(s, 0)),
    ['0', '1', 'z'],
  )
})

test('formats partial hex nibbles, four-state values and arbitrarily wide integers', () => {
  assert.equal(formatValue('00001', 'hex'), '01')
  assert.equal(formatValue('100001010', 'hex'), '10A')
  assert.equal(formatValue('10xz', 'bin'), '10XZ')
  assert.equal(formatValue('xzzz0001zzzz', 'hex'), 'X1Z')
  assert.equal(formatValue('10xx', 'dec'), 'X')
  assert.equal(formatValue('zzzz', 'signed'), 'Z')
  assert.equal(formatValue('1'.repeat(64), 'dec'), '18446744073709551615')
  assert.equal(formatValue('1'.repeat(64), 'signed'), '-1')
  assert.equal(formatValue('10000000', 'signed'), '-128')
  assert.equal(formatValue('01111111', 'signed'), '127')
})

test('reconstructs separate ModelSim pins in MSB-first order at each event', () => {
  const { signals } = parseVCD(`
    $scope module bench $end
    $var wire 1 ! DIG [0] $end
    $var wire 1 " DIG [2] $end
    $var wire 1 # DIG [1] $end
    $upscope $end $enddefinitions $end
    #0 1! #1 1" 0# #4 0" z! #5 1#`)
  assert.equal(signals[0].name, 'DIG[0]')
  const buses = groupBuses(signals)
  assert.equal(buses.length, 1)
  assert.equal(buses[0].id, 'bench.DIG')
  assert.equal(buses[0].width, 3)
  assert.deepEqual(buses[0].changes, [
    { time: 0, value: 'xx1' },
    { time: 1, value: '101' },
    { time: 4, value: '00z' },
    { time: 5, value: '01z' },
  ])
  assert.equal(signals.length, 3)
  assert.equal(valueAt(signals[0], 0), '1')
  assert.deepEqual(groupBuses([...signals, ...buses]), [])
})

test('skips incomplete, ambiguous and very large bus groups', () => {
  for (const indices of [[0], [0, 2], [1, 2], [0, 1, 1], [0, 1, -1], [0, 1, 200]]) {
    const declarations = indices.map((index, i) => `$var wire 1 ${i} pin[${index}] $end`)
    const { signals } = parseVCD(declarations.join(' ') + ' $enddefinitions $end')
    assert.deepEqual(groupBuses(signals), [])
  }
})

test('preserves declared index direction and nonzero endpoints in bit slices', () => {
  const [a, b, c, d] = parseVCD(`
    $var wire 8 ! a [15:8] $end
    $var wire 8 ? b[0:7] $end
    $var wire 8 # c [ 3 : -4 ] $end
    $var wire 8 & d $end
    $enddefinitions $end`).signals
  assert.deepEqual(a.range, [15, 8])
  assert.equal(bitRange(a), '[15:8]')
  assert.equal(bitRange(a, 2, 3), '[12:10]')
  assert.equal(bitRange(b), '[0:7]')
  assert.equal(bitRange(b, 2, 3), '[3:5]')
  assert.equal(bitRange(c, 1, 8), '[3:-3]')
  assert.equal(bitRange(d, 7, 8), '[7:7]')
})

test('escapes preserve literal dots, brackets and independent HDL pin suffixes', () => {
  const { signals } = parseVCD(String.raw`
    $scope module tb $end
    $scope module \a.b $end
    $var wire 1 ! pin $end
    $upscope $end
    $scope module \a $end
    $scope module b $end
    $var wire 1 ? pin $end
    $upscope $end $upscope $end
    $var wire 1 # \led[0] $end
    $var wire 1 % \led[1] $end
    $var wire 1 @ \led [0] $end
    $var wire 1 & \led [1] $end
    $var wire 4 * \name[3:0] $end
    $var wire 8 + \payload.field [7:0] $end
    $upscope $end $enddefinitions $end #0 1@ 0&`)
  const [flat, nested, literal, , pin, , name, payload] = signals
  assert.deepEqual(flat.scope, ['tb', '\\a.b'])
  assert.deepEqual(nested.scope, ['tb', '\\a', 'b'])
  assert.notEqual(scopeLabel(flat), scopeLabel(nested))
  assert.notEqual(flat.path, nested.path)
  assert.notEqual(flat.id, nested.id)
  assert.notEqual(literal.id, pin.id)
  assert.equal(literal.pin, undefined)
  assert.equal(pin.pin, 0)
  assert.equal(name.name, '\\name[3:0]')
  assert.equal(name.range, undefined)
  assert.equal(payload.name, '\\payload.field')
  assert.equal(bitRange(payload), '[7:0]')
  assert.deepEqual(groupBuses(signals.slice(0, 4)), [])
  const groups = groupBuses(signals)
  assert.equal(groups.length, 1)
  assert.equal(signalName(groups[0]), 'led')
  assert.equal(valueAt(groups[0], 0), '01')
  assert.equal(scopeLabel(groups[0]), 'tb')
})

test('reports malformed input and rejects invalid timestamps and sizes', () => {
  assert.throws(() => parseVCD(''), /enddefinitions/)
  assert.throws(() => parseVCD('This is not a VCD'), /declarations/)
  assert.throws(() => parseVCD('$comment truncated'), /Missing \$end/)
  assert.throws(() => parseVCD('$timescale 1 second $end'), /timescale/)
  assert.throws(() => parseVCD('$enddefinitions $end'), /No digital/)
  assert.throws(() => parseVCD('$var reg 999999999 ! bad $end'), /width/)
  assert.throws(() => parseVCD('$var wire 8 ! bus $end ' + singlePin), /aliases/)
  assert.throws(() => parseVCD(singlePin + ' #1 #0'), /timestamps/)
  assert.throws(() => parseVCD(singlePin + ' #9007199254740992'), /timestamps/)
  assert.throws(() => parseVCD(singlePin + ' $dumpports pD 6 0 ! $end'), /EVCD/)
  assert.throws(() => parseVCD(singlePin + ' b1012 !'), /binary/)
  assert.throws(() => parseVCD(singlePin + ' 1?'), /identifier/)
  assert.throws(() => parseVCD(singlePin + ' b0'), /identifier/)
})
