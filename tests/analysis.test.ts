import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cycleAt, findEvents, frequency, neighbors, searchBits } from '../src/analysis/timing.ts'
import { parseVCD } from '../src/vcd.ts'

test('exact search literals support four states, explicit bases and signed wide fields', () => {
  assert.equal(searchBits('0xFF', 8, 'dec'), '11111111')
  assert.equal(searchBits('0b01_xZ', 4, 'hex'), '01xz')
  assert.equal(searchBits('X3', 6, 'hex'), 'xx0011')
  assert.equal(searchBits('z', 5, 'bin'), 'zzzzz')
  assert.equal(searchBits(' 7e ', 8, 'hex'), '01111110')
  assert.equal(searchBits('-128', 8, 'signed'), '10000000')
  assert.equal(searchBits('18446744073709551615', 64, 'dec'), '1'.repeat(64))
  for (const query of ['', '256', '-1', '0xFFF', '0b100000000', '1.5', 'abc']) {
    assert.equal(searchBits(query, 8, 'dec'), undefined)
  }
  assert.equal(searchBits('128', 8, 'signed'), undefined)
  assert.equal(searchBits('-129', 8, 'signed'), undefined)
  assert.equal(searchBits('88', 8, 'bin'), undefined)
})

test('edge search skips unknown and high-impedance transitions, never wraps or sticks', () => {
  const [signal] = parseVCD(`$var wire 1 ! a $end $enddefinitions $end
    #0 1! #5 x! #10 1! #12 0! #16 z! #18 0! #20 1! #24 0! #32 1!`).signals
  const rising = findEvents(signal, 'rise')
  assert.deepEqual(
    rising.map((e) => e.time),
    [20, 32],
  )
  assert.deepEqual(
    findEvents(signal, 'fall').map((e) => e.time),
    [12, 24],
  )
  assert.deepEqual(
    findEvents(signal, 'unknown').map((e) => e.time),
    [5, 16],
  )
  assert.deepEqual(neighbors(rising, 20), { previous: undefined, next: 32 })
  assert.deepEqual(neighbors(rising, 24), { previous: 20, next: 32 })
  assert.deepEqual(neighbors(rising, 32), { previous: 20, next: undefined })
  assert.equal(cycleAt(signal, 10), undefined)
  assert.equal(cycleAt(signal, 18), undefined)
  assert.equal(cycleAt(signal, 32), undefined)
  assert.deepEqual(cycleAt(signal, 20), { start: 20, period: 12, high: 4, duty: 33.33 })
  assert.deepEqual(cycleAt(signal, 31), cycleAt(signal, 20))
})

test('bus searches compare exact values rather than rounded hex labels', () => {
  const [bus] = parseVCD(`$var wire 4 ? state $end $enddefinitions $end
    #0 b1x0z ? #3 bxx00 ? #6 b1111 ? #8 b0 ? #10 b1111 ?`).signals
  const events = findEvents(bus, 'value', searchBits('F', 4, 'hex'))
  assert.deepEqual(neighbors(events, 8), { previous: 6, next: 10 })
  assert.equal(findEvents(bus, 'value', '1x0z').length, 1)
  assert.equal(findEvents(bus, 'unknown').length, 2)
  assert.equal(findEvents(bus, 'rise').length, 0)
  assert.equal(cycleAt(bus, 6), undefined)
})

test('reports a measured 75% PWM cycle and scales frequency by VCD units', () => {
  const file = new URL('../public/examples/pwm.vcd', import.meta.url)
  const trace = parseVCD(readFileSync(file, 'utf8'))
  const pulse = trace.signals.find((s) => s.name === 'pwm_out')!
  assert.deepEqual(cycleAt(pulse, 800), { start: 790, period: 160, high: 120, duty: 75 })
  assert.equal(frequency(160, trace.timescale), '6.25 MHz')
  assert.equal(frequency(16000, '10ps'), '6.25 MHz')
  assert.equal(frequency(1, '1ms'), '1 kHz')
  assert.equal(frequency(200, '100ms'), '0.05 Hz')
})
