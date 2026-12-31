import { runYosys, type Tree } from '@yowasp/yosys'
import type { T } from '../model.ts'
import { prepare, type Module, type Sources } from '../synthesis/netlist.ts'

type Values = Record<string, string>
export type Witness = { inputs: Values; reference: Values; candidate: Values }
export type Proof = {
  reference: string
  candidate: string
  inputBits: number
  outputBits: number
  status: 'equivalent' | 'different' | 'inconclusive'
  message: string
  witness?: Witness
}
type Port = Module['ports'][string] & { offset?: number; upto?: number; signed?: number }
type Flat = Module & { ports: Record<string, Port>; memories?: object }

const identifier = (value: string) =>
  typeof value === 'string' &&
  /^[a-zA-Z_][a-zA-Z_0-9]{0,127}$/.test(value) &&
  !Object.hasOwn(Object.prototype, value) &&
  value !== 'prototype'

// Each admitted primitive is a total function for binary, defined arguments.
// In particular, no division, variable part-select, priority mux or storage.
const allowed = new Set([
  '$not',
  '$pos',
  '$neg',
  '$and',
  '$or',
  '$xor',
  '$xnor',
  '$reduce_and',
  '$reduce_or',
  '$reduce_xor',
  '$reduce_xnor',
  '$reduce_bool',
  '$shl',
  '$shr',
  '$sshl',
  '$sshr',
  '$lt',
  '$le',
  '$eq',
  '$ne',
  '$ge',
  '$gt',
  '$add',
  '$sub',
  '$mul',
  '$logic_not',
  '$logic_and',
  '$logic_or',
  '$mux',
])

// Keep only the tail. The solver runs separately on netlists, so its verdict
// cannot come from frontend messages, user attributes or an RTL display task.
async function yosys(script: string, files: Tree, t: T) {
  let log = ''
  let warnings = ''
  let diagnostic = ''
  const capture = (error: boolean) => {
    const decoder = new TextDecoder()
    let partial = ''
    return (bytes: Uint8Array | null) => {
      const part = decoder.decode(bytes ?? undefined, { stream: !!bytes })
      if (error) warnings = (warnings + part).slice(-3000)
      else {
        log = (log + part).slice(-64000)
        if (!diagnostic) {
          const lines = partial + part
          diagnostic =
            lines.match(/^(?:Warning:|Note: Assuming pure combinatorial block).+$/m)?.[0] ?? ''
          partial = lines.slice(lines.lastIndexOf('\n') + 1).slice(-1500)
        }
      }
    }
  }
  let out: Awaited<ReturnType<typeof runYosys>>
  try {
    out = await runYosys(['-Q', '-T', '-p', script], files, {
      stdout: capture(false),
      stderr: capture(true),
    })
  } catch (e) {
    throw Error(
      [diagnostic, warnings.trim()].filter(Boolean).join('\n') || log.trim().slice(-1000) || String(e),
    )
  }
  if (warnings.trim() || diagnostic)
    throw Error(
      t('Yosys 报告了警告，请先检查设计。', 'Resolve Yosys warnings before proving.') +
        '\n' +
        (diagnostic || warnings.trim()),
    )
  function json(name: string) {
    const file = out?.[name]
    if (!(typeof file === 'string' || file instanceof Uint8Array) || file.length > 8 * 1024 * 1024)
      throw Error(
        t('没有生成可用的结果文件，或结果超过 8 MiB。', 'Missing result or result exceeds 8 MiB.'),
      )
    return JSON.parse(typeof file === 'string' ? file : new TextDecoder().decode(file))
  }
  return { log, json, hasWitness: !!out && Object.hasOwn(out, 'witness.json') }
}

// Some timing constructs can disappear during elaboration. Check the source
// spans of the actual hierarchy too, including children in shared RTL files.
function checkSource(source: string | undefined, sources: Sources, lines: Map<string, string[]>, t: T) {
  const span = source?.match(/^(?:\.\/)?([\w./-]+):(\d+)\.(\d+)-(\d+)\.(\d+)$/)
  if (!span || !Object.hasOwn(sources, span[1])) return
  const [, file, first, start, last, end] = span
  const all = lines.get(file) ?? sources[file].split('\n')
  lines.set(file, all)
  const rows = all.slice(+first - 1, +last)
  if (!rows.length) return
  rows[rows.length - 1] = rows[rows.length - 1].slice(0, +end - 1)
  rows[0] = rows[0].slice(+start - 1)
  const body = rows.join('\n').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\]|\\.)*"/g, ' ')
  const token = body.match(
    /\b(?:initial|posedge|negedge|always_ff|always_latch|casez|casex|specify)\b|#\s*\w+|\b(?:assign|wire|tri|wand|wor|triand|trior|tri0|tri1|trireg|and|nand|or|nor|xor|xnor|buf|not|bufif[01]|notif[01]|[r]?[np]mos|r?cmos|r?tran(?:if[01])?)\s*(?:\([^()]*\)\s*)?#|(?:<=|=)\s*#/,
  )
  if (token)
    throw Error(
      file +
        ' · ' +
        t('仅支持无延时的组合逻辑，请检查', 'Use untimed combinational logic. Check') +
        ' ' +
        token[0],
    )
}

async function flatten(read: string, files: Tree, name: string, sources: Sources, t: T) {
  // Elaborate each top independently. Inspect before optimizations can remove
  // unobservable registers, merge constants or turn X into a don't-care.
  const { json } = await yosys(
    [
      read,
      'hierarchy -simcheck -top ' + name,
      'proc -norom -noopt',
      'flatten',
      'check -assert -noinit',
      'write_json flat.json',
    ].join('; '),
    files,
    t,
  )
  const modules: Record<string, Flat> = json('flat.json').modules
  const mod = modules[name]
  if (
    !Object.hasOwn(modules, name) ||
    (mod.attributes && ('blackbox' in mod.attributes || 'whitebox' in mod.attributes)) ||
    Object.keys(mod.memories ?? {}).length
  )
    throw Error(
      name +
        ' · ' +
        t('顶层含黑盒、白盒或存储器。', 'Black box, white box or memory in the selected design.'),
    )
  const spans = new Set([mod.attributes.src])
  for (const [key, cell] of Object.entries(mod.cells)) {
    if (cell.type !== '$scopeinfo' || Object.keys(cell.connections).length) continue
    if ('module_src' in cell.attributes && typeof cell.attributes.module_src === 'string')
      spans.add(cell.attributes.module_src)
    // Scope metadata has no connections or SAT semantics.
    delete mod.cells[key]
  }
  const lines = new Map<string, string[]>()
  for (const span of spans) checkSource(span, sources, lines, t)
  const ports = Object.entries(mod.ports)
  const cells = Object.values(mod.cells)
  if (ports.length > 64 || cells.length > 8192)
    throw Error(
      t(
        '每个模块最多支持 64 个端口和 8192 个逻辑单元。',
        'Limit each module to 64 ports and 8,192 cells.',
      ),
    )
  function checkBits(bits: (number | string)[]) {
    if (!bits.length || bits.some((b) => typeof b !== 'number' && b !== '0' && b !== '1'))
      throw Error(
        name +
          ' · ' +
          t('网表中有 X/Z 或空连接，无法证明。', 'X/Z or empty connections in the netlist.'),
      )
    if (bits.length > 2048)
      throw Error(t('内部连接超过 2048 位。', 'Internal connection exceeds 2,048 bits.'))
  }
  const inputs = new Set<number>()
  let outputBits = 0
  for (const [key, port] of ports) {
    if (!identifier(key) || !['input', 'output'].includes(port.direction))
      throw Error(
        name +
          '.' +
          key +
          ' · ' +
          t('仅支持名称简单的单向端口。', 'Use simple input/output port names and no inouts.'),
      )
    checkBits(port.bits)
    if (port.direction === 'output') outputBits += port.bits.length
    else
      for (const bit of port.bits) {
        if (typeof bit !== 'number' || inputs.has(bit))
          throw Error(t('输入位必须相互独立。', 'Each input bit must be independent.'))
        inputs.add(bit)
      }
  }
  if (!inputs.size || !outputBits || inputs.size > 256 || outputBits > 256)
    throw Error(
      t(
        '总输入位数与总输出位数需各在 1 到 256 之间。',
        'Require 1–256 input bits and 1–256 output bits in total.',
      ),
    )
  for (const cell of cells) {
    if (!allowed.has(cell.type))
      throw Error(
        name +
          ' · ' +
          t('仅支持组合逻辑，此单元不在验证范围内', 'Combinational logic only. Unsupported cell') +
          ' · ' +
          cell.type,
      )
    for (const bits of Object.values(cell.connections)) checkBits(bits)
  }
  delete mod.attributes.top
  return { mod, inputBits: inputs.size, outputBits }
}

function samePort(a: Port, b: Port) {
  return (
    a.direction === b.direction &&
    a.bits.length === b.bits.length &&
    (a.offset ?? 0) === (b.offset ?? 0) &&
    (a.upto ?? 0) === (b.upto ?? 0) &&
    (a.signed ?? 0) === (b.signed ?? 0)
  )
}

function counterexample(
  signals: { name: string; wave: string; data?: string[] }[],
  ports: Flat['ports'],
  t: T,
): Witness {
  const invalid = t('求解器没有给出完整的二值反例。', 'No complete binary counterexample was returned.')
  const bits = new Map<string, string>()
  for (const signal of signals) {
    if (bits.has(signal.name)) throw Error(invalid)
    bits.set(signal.name, signal.wave.startsWith('=') ? (signal.data?.[0] ?? '') : signal.wave[0])
  }
  function value(key: string, width: number) {
    const v = bits.get(key)
    if (!v || v.length !== width || !/^[01]+$/.test(v)) throw Error(invalid)
    return v
  }
  const inputs: Values = {}
  const reference: Values = {}
  const candidate: Values = {}
  for (const [key, port] of Object.entries(ports)) {
    const width = port.bits.length
    if (port.direction === 'input') inputs[key] = value('in_' + key, width)
    else {
      reference[key] = value('gold_' + key, width)
      candidate[key] = value('gate_' + key, width)
    }
  }
  if (value('trigger', 1) !== '1' || !Object.keys(reference).some((k) => reference[k] !== candidate[k]))
    throw Error(invalid)
  return { inputs, reference, candidate }
}

/** Compare two default-parameter tops in a shared set of RTL files.
 * Use a disposable Worker to enforce a hard wall-clock limit on compilation. */
export async function prove(
  sources: Sources,
  reference: string,
  candidate: string,
  t: T = (_, en) => en,
): Promise<Proof> {
  const summary = { reference, candidate, inputBits: 0, outputBits: 0 }
  try {
    if (!identifier(reference) || !identifier(candidate) || reference === candidate)
      throw Error(
        t(
          '请选择两个不同的模块，名称仅含字母、数字和下划线，不能以数字开头。',
          'Choose two different modules with simple Verilog identifiers.',
        ),
      )
    // Reuse the synthesis sandbox's path checks and include directories.
    const { files, script } = prepare(sources, reference, t)
    const read = script
      .split(';', 1)[0]
      .replace('read_verilog ', 'read_verilog -noautowire -noopt -nodisplay -nodpi ')
    const gold = await flatten(read, files, reference, sources, t)
    const gate = await flatten(read, files, candidate, sources, t)
    const a = gold.mod.ports
    const b = gate.mod.ports
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!Object.hasOwn(a, key) || !Object.hasOwn(b, key) || !samePort(a[key], b[key]))
        throw Error(
          t(
            '端口不匹配，请检查名称、方向、位宽、下标和符号。',
            'Port mismatch. Check names, directions, widths, indices and signedness.',
          ) +
            ' · ' +
            key,
        )
    }
    summary.inputBits = gold.inputBits
    summary.outputBits = gold.outputBits
    const sat = await yosys(
      [
        'read_json designs.json',
        'miter -equiv -make_outputs gold gate compare',
        'hierarchy -simcheck -top compare',
        'flatten -noscopeinfo',
        'check -assert -noinit',
        'sat -set-def-inputs -show-ports -prove trigger 0 -timeout 15 -dump_json witness.json compare',
      ].join('; '),
      { 'designs.json': JSON.stringify({ modules: { gold: gold.mod, gate: gate.mod } }) },
      t,
    )
    const verdicts = sat.log.split(/\r?\n/).filter((line) => line.startsWith('SAT proof finished'))
    if (
      verdicts.length === 1 &&
      verdicts[0] === 'SAT proof finished - no model found: SUCCESS!' &&
      !sat.hasWitness
    )
      return {
        ...summary,
        status: 'equivalent',
        message: t(
          '所有 0/1 输入组合下，两端的输出均一致。',
          'Outputs match for every binary input combination.',
        ),
      }
    if (
      verdicts.length === 1 &&
      verdicts[0] === 'SAT proof finished - model found: FAIL!' &&
      sat.hasWitness
    )
      return {
        ...summary,
        status: 'different',
        witness: counterexample(sat.json('witness.json').signal, a, t),
        message: t('找到一组使输出不同的输入。', 'One input assignment produces different outputs.'),
      }
    throw Error(t('求解超时或未收到明确结论。', 'Solver timed out or returned no conclusive verdict.'))
  } catch (err) {
    return {
      ...summary,
      status: 'inconclusive',
      message: (err instanceof Error ? err.message : String(err)).slice(0, 3200),
    }
  }
}
