import { type Draft, validIdentifier } from './project.ts'
export type Port = {
  name: string
  direction: 'input' | 'output' | 'inout'
  left: number
  right: number
  range: string
}
export type Definition = {
  module: string
  file: string
  line: number
  ports: Port[]
  unsupported: boolean
}
function balanced(text: string, from: number) {
  let depth = 0
  for (let i = from; i < text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] === ')' && --depth === 0) return i
  }
  return -1
}
// Conservative ANSI header reader for scaffolding. The actual HDL parser is Icarus.
export function definitions(file: string, text: string) {
  const source = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\]|\\.)*"/g, (s) =>
    s.replace(/[^\n]/g, ' '),
  )
  const entries: Definition[] = []
  for (const m of source.matchAll(/\bmodule\s+([A-Za-z_]\w*)\s*(#\s*)?\(/g)) {
    let open = m.index + m[0].length - 1
    if (m[2]) {
      const close = balanced(source, open)
      if (close < 0) continue
      open = source.indexOf('(', close + 1)
    }
    const end = balanced(source, open)
    if (open < 0 || end < 0) continue
    const def: Definition = {
      file,
      module: m[1],
      line: source.slice(0, m.index).split('\n').length,
      ports: [],
      unsupported: false,
    }
    let last: Port | undefined
    for (const segment of source.slice(open + 1, end).split(',')) {
      const match =
        /^\s*(?:(input|output|inout)\s+(?:(?:logic|reg|wire|signed|unsigned)\s+)*(\[\s*\d+\s*:\s*\d+\s*\])?\s*)?([A-Za-z_]\w*)\s*$/.exec(
          segment,
        )
      if (!match || (!match[1] && !last)) {
        def.unsupported = true
        continue
      }
      const dir: Port['direction'] = (match[1] as Port['direction']) || last!.direction
      const range: string = match[1] ? (match[2] ?? '').replaceAll(/\s/g, '') : last!.range
      const [left = 0, right = 0] = range.slice(1, -1).split(':').map(Number)
      if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right) || Math.abs(left - right) > 1023) {
        def.unsupported = true
        continue
      }
      last = { name: match[3], direction: dir, left, right, range }
      def.ports.push(last)
    }
    entries.push(def)
    if (entries.length >= 128) break
  }
  return entries
}
export function makeBench(def: Definition, period: number, duration: number) {
  if (
    def.unsupported ||
    !def.ports.length ||
    !Number.isInteger(period) ||
    period < 2 ||
    period % 2 ||
    !Number.isSafeInteger(duration) ||
    duration < period * 2
  )
    throw Error('Check ANSI ports, an even clock period and a duration of at least two periods.')
  const inputs = def.ports.filter((p) => p.direction === 'input')
  const clock = inputs.find((p) => /^(clk|clock|clk_in|clk_?\d+m(hz)?)$/i.test(p.name))
  const reset = inputs.find((p) => /^(rst|reset)(?:_?n)?$/i.test(p.name))
  const live =
    inputs.some((p) => p.name === 'sw' && p.range === '[7:0]') &&
    inputs.some((p) => p.name === 'key' && p.range === '[3:0]')
  const active = reset?.name.toLowerCase().endsWith('n') ? 0 : 1
  const lines = ['\x60timescale 1ns/1ns', 'module tb;']
  for (const p of def.ports) {
    const init = p === reset ? active : 0
    lines.push(
      '  ' +
        (p.direction === 'input' ? 'reg ' : 'wire ') +
        (p.range ? p.range + ' ' : '') +
        p.name +
        (p.direction === 'input' && !(live && ['sw', 'key'].includes(p.name)) ? ' = ' + init : '') +
        ';',
    )
  }
  lines.push(
    '',
    '  ' + def.module + ' dut (',
    def.ports.map((p) => '    .' + p.name + '(' + p.name + ')').join(',\n'),
    '  );',
    '',
  )
  if (clock) lines.push('  always #' + period / 2 + ' ' + clock.name + ' = ~' + clock.name + ';')
  if (reset) lines.push('  initial #' + (period + 1) + ' ' + reset.name + ' = ' + (1 - active) + ';')
  if (live) lines.push('  \x60include "wb_stim.vh"')
  lines.push(
    '  initial begin',
    '    $dumpfile("trace.vcd");',
    '    $dumpvars(0, tb);',
    '    // Add stimulus here.',
    '    #' + duration + ';',
    '    $finish;',
    '  end',
    'endmodule',
    '',
  )
  return lines.join('\n')
}
export function pinList(def: Definition) {
  return def.ports.flatMap((p) =>
    Array.from({ length: Math.abs(p.left - p.right) + 1 }, (_, i) => ({
      signal: p.name + (p.range ? '[' + (p.left + Math.sign(p.right - p.left) * i) + ']' : ''),
      direction: p.direction,
    })),
  )
}
export function pinErrors(d: Definition, pins: Record<string, string>) {
  const result = new Set<string>(),
    used = new Map<string, string>()
  for (const { signal } of pinList(d)) {
    const v = pins[signal]?.trim().toUpperCase().replace(/^PIN_/, '')
    if (!v) continue
    if (!/^[A-Z0-9]+$/.test(v)) result.add(signal)
    if (used.has(v)) {
      result.add(signal)
      result.add(used.get(v)!)
    }
    used.set(v, signal)
  }
  return result
}
export function quartus(project: Draft, d: Definition, clock: string) {
  if (
    !validIdentifier(project.top) ||
    project.top !== d.module ||
    !/^[a-z0-9_-]+$/i.test(project.device) ||
    pinErrors(d, project.pins).size ||
    d.unsupported ||
    !Number.isFinite(project.clock) ||
    project.clock <= 0
  )
    throw Error('Invalid pin constraints or target')
  const files = project.files.filter((f) => f.role === 'rtl')
  const qsf = [
    'set_global_assignment -name TOP_LEVEL_ENTITY ' + project.top,
    'set_global_assignment -name DEVICE ' + project.device,
  ]
  for (const f of files) {
    if (!/^[\w./-]+$/.test(f.name) || f.name.includes('..')) throw Error('Invalid filename')
    qsf.push(
      'set_global_assignment -name ' +
        (f.name.toLowerCase().endsWith('.sv') ? 'SYSTEMVERILOG' : 'VERILOG') +
        '_FILE {' +
        f.name +
        '}',
    )
  }
  if (clock) {
    if (!d.ports.some((p) => p.name === clock && p.direction === 'input' && !p.range))
      throw Error('Invalid clock')
    qsf.push('set_global_assignment -name SDC_FILE {' + project.top + '.sdc}')
  }
  for (const { signal } of pinList(d)) {
    const pin = project.pins[signal]?.trim().toUpperCase().replace(/^PIN_/, '')
    if (pin) qsf.push('set_location_assignment PIN_' + pin + ' -to {' + signal + '}')
  }
  const out: Record<string, string> = {
    [project.top + '.qsf']: qsf.join('\n') + '\n',
    [project.top + '.qpf']: 'PROJECT_REVISION = "' + project.top + '"\n',
  }
  if (clock)
    out[project.top + '.sdc'] =
      'create_clock -name ' + clock + ' -period ' + project.clock + ' [get_ports {' + clock + '}]\n'
  return out
}
