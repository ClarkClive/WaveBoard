import { strToU8, zipSync } from 'fflate'
import type { T } from '../model.ts'
import { definitions, pinErrors, pinList, quartus, type Definition } from '../studio/hdl.ts'
import { validIdentifier, validName, type Draft } from '../studio/project.ts'

type Pins = Record<string, string>
const simpleSignal = /^[a-z_]\w*(?:\[\d+\])?$/i
export const cleanPin = (raw: string) => raw.trim().toUpperCase().replace(/^PIN_/, '')
const location = /^(?:PIN_)?[A-Z0-9]{1,24}$/i
export const importLimit = 1024 * 1024

/** Read literal location assignments only. Never execute imported Tcl. */
function qsfPair(line: string) {
  if (!/^set_location_assignment\s+/i.test(line)) return
  const tokens = line
    .replace(/\s+#.*$/, '')
    .trim()
    .split(/\s+/)
  if (tokens.length !== 4) return []
  const [signal, pin] =
    tokens[1].toLowerCase() === '-to' ? [tokens[2], tokens[3]] : [tokens[3], tokens[1]]
  if (tokens[1].toLowerCase() !== '-to' && tokens[2].toLowerCase() !== '-to') return []
  const unquote = (v: string) => (/^\{[^{}]+\}$|^"[^"]+"$/.test(v) ? v.slice(1, -1) : v)
  if (!/^PIN_/i.test(unquote(pin))) return []
  return [unquote(signal), unquote(pin)]
}

// Quartus headings can have spaces and quoted columns. Pin mappings are
// single-line records. Discard malformed quotes instead of shifting columns.
function csvRow(line: string) {
  const row: string[] = []
  let field = '',
    quoted = false,
    closed = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted && c === '"') {
      if (line[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (!quoted && c === ',') {
      row.push(field.trim())
      field = ''
      closed = false
    } else if (!quoted && c === '"') {
      if (field.trim() || closed) return []
      quoted = true
    } else if (closed && c.trim()) return []
    else field += c
  }
  return quoted ? [] : [...row, field.trim()]
}

export function readAssignments(text: string, format: 'qsf' | 'csv', allowed: Set<string>, t: T) {
  if (text.length > importLimit) throw Error(t('文件超过 1 MiB。', 'File exceeds 1 MiB.'))
  const entries = new Map<string, string>(),
    conflicts = new Set<string>()
  let skipped = 0,
    unknown = 0,
    signalIndex = 0,
    pinIndex = 1
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  if (lines.length > 25000) throw Error(t('最多导入 25,000 行。', 'Import at most 25,000 lines.'))
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.length > 4096) {
      skipped++
      continue
    }
    let signal: string, pin: string
    if (format === 'qsf') {
      const pair = qsfPair(line)
      if (!pair) continue
      ;[signal, pin] = pair
    } else {
      const row = csvRow(line)
      const headers = row.map((c) => c.toLowerCase().replace(/[ _-]/g, ''))
      const sig = headers.findIndex((k) =>
        ['signal', 'signalname', 'nodename', 'name', 'to', 'port', 'portname'].includes(k),
      )
      const loc = headers.findIndex((k) => ['location', 'pin', 'pinnumber', 'pinname'].includes(k))
      if (sig !== -1 && loc !== -1) {
        signalIndex = sig
        pinIndex = loc
        continue
      }
      signal = row[signalIndex]
      pin = row[pinIndex]
    }
    if (!signal || !pin || !simpleSignal.test(signal) || !location.test(pin)) {
      skipped++
      continue
    }
    if (!allowed.has(signal)) {
      unknown++
      continue
    }
    const value = cleanPin(pin)
    if (entries.has(signal) && entries.get(signal) !== value) conflicts.add(signal)
    entries.set(signal, value)
  }
  for (const signal of conflicts) entries.delete(signal)
  return { entries, skipped, unknown, conflicts: [...conflicts] }
}

export function mergeAssignments(current: Pins, entries: Map<string, string>, replace: boolean) {
  const pins = { ...current }
  const changes: { signal: string; before: string; after: string }[] = []
  let existing = 0
  for (const [signal, after] of entries) {
    const before = Object.hasOwn(current, signal) ? cleanPin(current[signal]) : ''
    if (before === after) continue
    if (before && !replace) {
      existing++
      continue
    }
    Object.defineProperty(pins, signal, {
      value: after,
      enumerable: true,
      configurable: true,
      writable: true,
    })
    changes.push({ signal, before, after })
  }
  return { pins, changes, existing }
}

/** Only use unambiguous, bounded ANSI declarations for pin numbering. */
export function portsFor(p: Draft) {
  const matches = p.files
    .filter((f) => f.role === 'rtl')
    .flatMap((f) => definitions(f.name, f.text))
    .filter((d) => d.module === p.top)
  if (matches.length !== 1) return
  const d = matches[0]
  const bits = d.ports.reduce((n, v) => n + Math.abs(v.left - v.right) + 1, 0)
  if (
    d.unsupported ||
    bits > 4096 ||
    !bits ||
    new Set(d.ports.map((v) => v.name)).size !== d.ports.length
  )
    return
  return d
}

export function checkPins(def: Definition, pins: Pins) {
  const rows = pinList(def)
  const pinMap: Pins = Object.create(null)
  for (const row of rows)
    pinMap[row.signal] = Object.hasOwn(pins, row.signal) ? pins[row.signal].trim() : ''
  const invalid = pinErrors(def, pinMap)
  for (const [name, value] of Object.entries(pinMap)) {
    if (value && !location.test(value)) invalid.add(name)
  }
  const missing = rows.filter(({ signal }) => !pinMap[signal]).length
  return { rows, pinMap, invalid, missing }
}

export function pinCSV(rows: ReturnType<typeof pinList>, pins: Pins) {
  return (
    [
      'Signal,Direction,Location',
      ...rows.map(({ signal, direction }) => {
        const value = Object.hasOwn(pins, signal) ? pins[signal].trim() : ''
        return [signal, direction, location.test(value) ? 'PIN_' + cleanPin(value) : ''].join(',')
      }),
    ].join('\r\n') + '\r\n'
  )
}

/** A missing/unsupported declaration only permits a project skeleton, never
 * inferred pin assignments. Draft exports require explicit acknowledgement. */
export function previewQuartus(p: Draft, t: T) {
  if (!validIdentifier(p.top)) throw Error(t('请在项目中设置顶层模块。', 'Set the project top module.'))
  const files = p.files.filter((f) => f.role !== 'tb')
  if (!files.some((f) => f.role === 'rtl')) throw Error(t('请添加 RTL 文件。', 'Add RTL sources first.'))
  if (!/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(p.device))
    throw Error(t('请输入板上 FPGA 的完整型号。', 'Enter the full FPGA part number.'))
  const paths = new Set<string>()
  for (const file of files) {
    const key = file.name.toLowerCase()
    if (
      !validName(file.name) ||
      paths.has(key) ||
      key.split('/').some((s) => s === '__proto__' || s === 'constructor' || s === 'prototype')
    )
      throw Error(t('文件路径无效或重复。', 'Invalid or conflicting project path.'))
    paths.add(key)
  }
  const def = portsFor(p)
  const skeleton: Definition = { file: '', module: p.top, line: 1, ports: [], unsupported: false }
  const { rows, pinMap, missing, invalid } = checkPins(def ?? skeleton, p.pins)
  if (invalid.size)
    throw Error(t('请先修正位置格式或重复的引脚。', 'Fix malformed or duplicate pin locations.'))
  const signal = def ? (p.clockSignal ?? '') : ''
  const period = signal ? (p.hardwarePeriod ?? 0) : 1
  if (signal && !def?.ports.some((v) => v.name === signal && v.direction === 'input' && !v.range))
    throw Error(
      t('请选择当前顶层模块中的单比特时钟输入。', 'Select a scalar input from the current module.'),
    )
  if (!Number.isFinite(period) || period < 0.001 || period > 1e9)
    throw Error(t('时钟周期范围为 0.001 至 10⁹ ns。', 'Enter a period between 0.001 and 10⁹ ns.'))
  const constraints = quartus({ ...p, clock: period, pins: pinMap }, def ?? skeleton, signal)
  const draft = !!missing || !def
  return { files, constraints, draft, missing, rows, pinMap }
}
export function hardwareZip(p: Draft, allowDraft: boolean, t: T) {
  const { files, constraints, draft, missing, rows, pinMap } = previewQuartus(p, t)
  if (draft && !allowDraft) throw Error(t('请先确认导出草稿。', 'Confirm draft export first.'))
  const bytes: Record<string, Uint8Array> = {}
  for (const f of files) bytes[f.name] = strToU8(f.text)
  for (const [name, source] of Object.entries(constraints)) bytes[name] = strToU8(source)
  if (rows.length) bytes['pins.csv'] = strToU8(pinCSV(rows, pinMap))
  bytes['WaveBoard.md'] = strToU8(
    [
      '# WaveBoard · ' + p.top,
      '',
      ...(draft
        ? [
            '**' + t('约束草稿', 'Constraint draft') + '**',
            missing
              ? t('未分配的引脚数量', 'Unassigned pins') + ' · ' + missing
              : t(
                  '无法完整识别顶层端口，未写入引脚和时钟约束。',
                  'Top-level ports unavailable. No location or clock constraints exported.',
                ),
            '',
          ]
        : []),
      t('在 Quartus 中打开', 'Open in Quartus') + ' `' + p.top + '.qpf`',
      t(
        '请按原理图核对器件、引脚、I/O 标准和所有时钟约束，然后编译并检查时序。',
        'Verify the device, pins, I/O standards and all clocks against the board schematic. Compile and review timing.',
      ),
      '',
    ].join('\n'),
  )
  return zipSync(bytes, { level: 6 })
}
