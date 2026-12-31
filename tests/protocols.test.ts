import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseVCD, type Signal } from '../src/vcd.ts'
import {
  csv,
  decodeI2c,
  decodeSpi,
  decodeUart,
  estimateBitTicks,
  hex,
  MAX_ROWS,
  type SpiConfig,
  type UartConfig,
} from '../src/protocols/decode.ts'
import { detectPins } from '../src/protocols/signals.ts'

function pin(name: string, stream: string, step = 1): Signal {
  return {
    id: name,
    path: name,
    name,
    width: 1,
    changes: [...stream]
      .map((value, n) => ({ value, time: n * step }))
      .filter((v, n) => stream[n - 1] !== v.value),
  }
}

const uart: UartConfig = { bitTicks: 40, dataBits: 8, parity: 'none', stopBits: 1 }
const spi: SpiConfig = { mode: 0, width: 8, lsbFirst: false, activeHigh: false }

test('UART lab waveform detects 40-tick 8N1 and produces two jump targets', () => {
  function frame(t: number, byte: number) {
    const bits = '0' + [...byte.toString(2).padStart(8, '0')].reverse().join('') + '1'
    return [...bits].map((v, i) => '#' + (t + i * 40) + ' ' + v + '!').join(' ')
  }
  const trace = parseVCD(`$scope module tb $end $var wire 1 ! tx $end $upscope $end
    $enddefinitions $end #0 x! #5 1! ${frame(55, 0xa5)} ${frame(505, 0x3c)} #1000`)
  const { pins, protocol } = detectPins(trace.signals)
  assert.equal(protocol, 'UART')
  assert.equal(pins.line?.path, 'tb.tx')
  assert.equal(estimateBitTicks(pins.line!), 40)
  const { rows } = decodeUart(pins.line!, trace.end, uart)
  assert.deepEqual(
    rows.map((r) => [r.start, r.end, hex(r.value), r.issues]),
    [
      [55, 455, '0xA5', []],
      [505, 905, '0x3C', []],
    ],
  )
  const output = csv('UART', trace.timescale, rows)
  assert.match(output, /UART,1ns,505,905,FRAME,00111100,0x3C/)
  assert.equal(output.trim().split('\r\n').length, 3)
})

test('UART checks parity, both stop bits, line uncertainty and capture boundaries', () => {
  const line = pin('tx', '1' + '010010' + '1' + '10' + '1', 10)
  const config: UartConfig = { bitTicks: 10, dataBits: 5, parity: 'even', stopBits: 2 }
  const row = decodeUart(line, 110, config).rows[0]
  assert.equal(row.value, '01001')
  assert.deepEqual(row.issues, ['parity', 'stop'])
  const odd = decodeUart(line, 110, { ...config, parity: 'odd', stopBits: 1 })
  assert.deepEqual(odd.rows[0].issues, [])
  const truncated = decodeUart(pin('rx', '10x1', 10), 35, config).rows[0]
  assert.equal(truncated.end, 35)
  assert.deepEqual(truncated.issues, ['partial', 'unknown'])
  assert.deepEqual(decodeUart(pin('rx', '101'), 30, config).rows[0].issues, ['start'])
  assert.throws(() => decodeUart(line, 110, { ...config, bitTicks: 0 }), /Invalid UART/)
  assert.equal(estimateBitTicks(pin('tx', '111')), undefined)
  assert.equal(estimateBitTicks(pin('tx', 'x100001111')), 4)
})

test('SPI selects the correct sampling edge in all four modes, including data changes on the edge', () => {
  const rising = '01101000',
    falling = '10010111'
  const samples = '0' + [...rising].map((v, i) => v + falling[i]).join('')
  const clock = pin('sclk', '0' + '10'.repeat(8))
  const mosi = pin('mosi', samples)
  const miso = pin('miso', '1')
  for (const mode of [0, 1, 2, 3]) {
    const positive = mode === 0 || mode === 3
    const { rows } = decodeSpi({ clock, mosi, miso }, 16, { ...spi, mode })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].start, positive ? 1 : 2)
    assert.equal(rows[0].value, positive ? rising : falling)
    assert.equal(hex(rows[0].reply), '0xFF')
  }
  const reversed = decodeSpi({ clock, mosi }, 16, { ...spi, lsbFirst: true })
  assert.equal(reversed.rows[0].value, '00010110')
  assert.throws(() => decodeSpi({ clock }, 16, spi), /MOSI/)
})

test('SPI restarts on chip-select boundaries and flags partial or unknown words', () => {
  const clock = pin('sck', '01'.repeat(8))
  const cs = pin('cs_n', '0000111100000000')
  const miso = pin('miso', '1111111111x')
  const { rows } = decodeSpi({ clock, cs, miso }, 15, { ...spi, width: 4 })
  assert.deepEqual(
    rows.map((r) => [r.start, r.reply, r.issues]),
    [
      [1, '11', ['partial']],
      [9, '1xxx', ['unknown']],
    ],
  )
  const activeHigh = decodeSpi({ clock, cs, miso }, 15, { ...spi, width: 2, activeHigh: true })
  assert.deepEqual(
    activeHigh.rows.map((r) => r.start),
    [5],
  )
})

function i2cBus() {
  let clock = '11',
    data = '10' // idle, then START
  const bits = (values: string) => {
    for (const bit of values) {
      clock += '01'
      data += bit + bit
    }
  }
  return {
    bits,
    restart: () => {
      bits('1')
      clock += '1'
      data += '0'
    },
    stop: () => {
      bits('0')
      clock += '1'
      data += '1'
    },
    decode: (openDrain = false) =>
      decodeI2c(
        pin('scl', openDrain ? clock.replaceAll('1', 'z') : clock),
        pin('sda', openDrain ? data.replaceAll('1', 'z') : data),
        clock.length - 1,
        openDrain,
      ).rows,
  }
}

test('I²C recognizes repeated START, address direction, data ACK/NACK and optional pull-ups', () => {
  const bus = i2cBus()
  bus.bits('10100000' + '0' + '00110011' + '0')
  bus.restart()
  bus.bits('10100001' + '0' + '00001111' + '1')
  bus.stop()
  const rows = bus.decode()
  assert.deepEqual(rows, bus.decode(true))
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['START', 'ADDRESS', 'DATA', 'RESTART', 'ADDRESS', 'DATA', 'STOP'],
  )
  assert.deepEqual(
    rows.filter((r) => r.value).map((r) => [hex(r.value), r.direction, r.ack]),
    [
      ['0x50', 'W', 'ACK'],
      ['0x33', undefined, 'ACK'],
      ['0x50', 'R', 'ACK'],
      ['0x0F', undefined, 'NACK'],
    ],
  )
  assert.ok(rows.every((r) => !r.issues.length))
})

test('I²C distinguishes unknown ACK, a 10-bit prefix and truncated data', () => {
  const bus = i2cBus()
  bus.bits('11110010' + 'x' + '010')
  const rows = bus.decode()
  assert.equal(rows[1].ack, '?')
  assert.deepEqual(rows[1].issues, ['unknown', 'address10'])
  assert.deepEqual(rows[2].issues, ['partial', 'missingStop'])
  const missedClock = decodeI2c(pin('scl', '1101x101'), pin('sda', '10000001'), 7)
  assert.deepEqual(missedClock.rows[1].issues, ['partial', 'unknown', 'missingStop'])
})

test('bus detection uses scalar signals from a single instance and output is bounded', () => {
  const trace = parseVCD(String.raw`
    $scope module first $end $var wire 1 ! cs_n $end $var wire 1 & sclk $end $upscope $end
    $scope module dut $end $var wire 8 # tx [7:0] $end
    $var wire 1 ? \spi_clk $end $var wire 1 @ mosi $end $upscope $end $enddefinitions $end`)
  const { pins, protocol } = detectPins(trace.signals)
  assert.equal(protocol, 'SPI')
  assert.equal(pins.clock?.path, 'dut.\\spi_clk')
  assert.equal(pins.cs, undefined)
  const clock = pin('sck', '01'.repeat(MAX_ROWS + 2))
  const result = decodeSpi({ clock, mosi: pin('mosi', '1') }, 2 * MAX_ROWS + 3, { ...spi, width: 1 })
  assert.equal(result.rows.length, MAX_ROWS)
  assert.equal(result.limited, true)
})
