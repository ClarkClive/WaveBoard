import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { formatValue, parseVCD, valueAt } from '../src/vcd.ts'

function example(name: string) {
  const file = new URL(`../public/examples/${name}.vcd`, import.meta.url)
  const trace = parseVCD(readFileSync(file, 'utf8'))
  assert.equal(trace.timescale, '1ns')
  assert.equal(trace.end, 1600)
  const signals = new Map(trace.signals.map((s) => [s.path, s]))

  return (time: number, expected: Record<string, string>) => {
    for (const [pin, hex] of Object.entries(expected)) {
      const signal = signals.get('tb.' + pin)
      assert.ok(signal, `Missing tb.${pin} in ${name}.vcd`)
      assert.equal(formatValue(valueAt(signal, time), 'hex'), hex, `${name}.${pin} at ${time} ns`)
    }
  }
}

test('clock rolls over a minute and holds for two rising edges', () => {
  const at = example('clock')
  at(0, { digits: '123440' })
  at(800, { digits: '123456', led: 'B4', sw: '25', key: '0' })
  at(925, { digits: '123459', carry: '1' })
  at(975, { digits: '123500', carry: '0', tick: '1' })
  at(1100, { digits: '123502', key: '1', enable: '0' })
  at(1125, { digits: '123502', clk: '1' })
  at(1175, { digits: '123502', clk: '1' })
  at(1225, { digits: '123503', key: '0', enable: '1' })
})

test('chaser bounces, halves its speed and resets on the next rising edge', () => {
  const at = example('chaser')
  at(325, { led: '80', at_end: '1', direction: '0' })
  at(375, { led: '40', at_end: '0', direction: '1' })
  at(600, { led: '04', steps: '12', sw: '03' })
  at(625, { led: '04', steps: '12' })
  at(675, { led: '02', steps: '13' })
  at(800, { led: '01', digits: '011401' })
  at(1300, { key: '1', digits: '032207' })
  at(1325, { key: '1', digits: '000001', led: '01' })
})

test('PWM stays high for six of eight clock cycles and supports muting', () => {
  const at = example('pwm')
  at(800, { duty: '6', led: '3F', digits: '060200' })
  for (let phase = 0; phase < 8; phase++) {
    at(790 + 20 * phase, { phase: String(phase), pwm_out: phase < 6 ? '1' : '0' })
  }
  at(950, { duty: '7', phase: '0', pwm_out: '1' })
  at(1110, { duty: '8', led: 'FF', pwm_out: '1' })
  at(1430, { key: '1', sw: '04', duty: '0', led: '00', pwm_out: '0' })
  at(1590, { key: '0', duty: '4', pwm_out: '1' })
})
