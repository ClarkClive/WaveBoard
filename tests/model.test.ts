import { test } from 'node:test'
import assert from 'node:assert/strict'
import { display, mapPins, pinBits, scaleInfo, stepTime } from '../src/model.ts'
import { parseVCD } from '../src/vcd.ts'

test('remaps an active-low slice without inverting unknown bits', () => {
  const trace = parseVCD('$var wire 10 ! LED [9:0] $end $enddefinitions $end #0 b1zx0011001 !')
  const pin = mapPins(trace.signals).led
  assert.equal(pin.id, 'LED')
  assert.equal(pinBits(trace.signals[0], { ...pin, invert: true, offset: 2 }, 0, 8), '0zx11001')
})
test('packed digits, unsigned decimal, blank and direct segments', () => {
  assert.deepEqual(display('00010010', 'time'), ['abcdef', 'abcdef', 'abcdef', 'abcdef', 'bc', 'abdeg'])
  assert.deepEqual(display('00010010', 'dec'), ['', '', '', '', 'bc', 'abcdefg'])
  assert.deepEqual(display('0000110', 'seg'), ['', '', '', '', '', 'bc'])
  assert.deepEqual(display('', 'time'), Array(6).fill(''))
  assert.deepEqual(display('1'.repeat(24), 'dec'), Array(6).fill('g'))
})
test('keyboard navigation spans sparse timestamps without wrapping', () => {
  const times = [0, 10, 70, 90]
  assert.equal(stepTime(times, 0, false), 0)
  assert.equal(stepTime(times, 10, true), 70)
  assert.equal(stepTime(times, 69, false), 10)
  assert.equal(stepTime(times, 69, true), 70)
  assert.equal(stepTime(times, 90, true), 90)
  assert.equal(scaleInfo('100ps').format(23), '2300 ps')
})
