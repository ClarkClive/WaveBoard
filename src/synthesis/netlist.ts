import type { Tree } from '@yowasp/yosys'
import type { T } from '../model.ts'

export type Sources = Record<string, string>
export type Origin = { file: string; line: number }
type Bits = (number | '0' | '1' | 'x' | 'z')[]
type Direction = 'input' | 'output' | 'inout'
type Attributes = { src?: string; top?: string; hdlname?: string }
type Cell = {
  type: string
  hide_name: number
  attributes: Attributes
  port_directions?: Record<string, Direction>
  connections: Record<string, Bits>
}
export type Module = {
  ports: Record<string, { direction: Direction; bits: Bits }>
  cells: Record<string, Cell>
  netnames: Record<string, { hide_name: number; bits: Bits; attributes: Attributes }>
  attributes: Attributes
}
export type Design = { modules: Record<string, Module> }

export function origin(text: string | undefined, files: Sources): Origin | undefined {
  if (!text) return
  for (const match of text.matchAll(/(?:^|[|\s(])(?:\.\/)?([\w./-]+):(\d+)/g)) {
    const [, file, line] = match
    if (Object.hasOwn(files, file) && Number(line) > 0) return { file, line: Number(line) }
  }
}

// Source text only enters the virtual filesystem. Never interpolate arbitrary
// user strings into a Yosys command or expose the host filesystem.
export function prepare(sources: Sources, top: string, t: T) {
  if (top && !/^[a-z_]\w{0,127}$/i.test(top))
    throw Error(
      t(
        '顶层名称仅支持字母、数字和下划线，不能以数字开头。',
        'Use a simple Verilog identifier for the top module.',
      ),
    )
  const entries = Object.entries(sources)
  if (entries.length > 100) throw Error(t('最多支持 100 个文件。', 'Limit the project to 100 files.'))
  const files: Tree = Object.create(null)
  const rtl: string[] = []
  const includes = new Set<string>()
  let bytes = 0
  for (const [path, source] of entries) {
    const parts = path.split('/')
    if (
      path.length > 160 ||
      parts.length > 10 ||
      parts.some(
        (part) =>
          !/^[a-z0-9_][a-z0-9_.-]*$/i.test(part) ||
          Object.hasOwn(Object.prototype, part) ||
          part === 'prototype',
      ) ||
      !/\.(svh?|vh?|vl|hex|mem|bin|dat|txt|mif|rom)$/i.test(path)
    ) {
      throw Error(
        t('请检查文件名、路径或后缀', 'Check filename, path or extension') + ' · ' + path.slice(0, 160),
      )
    }
    bytes += new TextEncoder().encode(source).byteLength
    if (bytes > 2 * 1024 * 1024)
      throw Error(t('源文件总大小限制为 2 MiB。', 'Source files must total at most 2 MiB.'))
    const name = parts.pop()!
    let dir = files
    for (const segment of parts) {
      const entry = (dir[segment] ??= Object.create(null))
      if (typeof entry === 'string' || entry instanceof Uint8Array)
        throw Error(t('文件路径冲突', 'Conflicting file paths'))
      dir = entry
    }
    if (Object.hasOwn(dir, name)) throw Error(t('文件路径冲突', 'Conflicting file paths'))
    dir[name] = source
    if (/\.(s?v|vl)$/i.test(name)) rtl.push(path)
    if (parts.length && /\.(s?vh?|vl)$/i.test(name)) includes.add('-I' + parts.join('/'))
  }
  if (!rtl.length)
    throw Error(t('请添加可综合的 .v 或 .sv 源文件。', 'Add synthesizable .v or .sv sources.'))
  const script = [
    ['read_verilog', '-sv', '-defer', ...includes, ...rtl].join(' '),
    'hierarchy -check ' + (top ? '-top ' + top : '-auto-top'),
    'proc',
    'opt',
    'memory_collect',
    'wreduce',
    'opt_clean',
    'check',
    'write_json -noscopeinfo netlist.json',
  ].join('; ')
  return { files, script }
}

export function summarize(design: Design, top: string) {
  const names = Object.keys(design.modules)
  const root =
    names.find((name) => /1$/.test(design.modules[name].attributes.top ?? '')) ?? (top || names[0])
  const modules = names.map((name) => {
    const mod = design.modules[name]
    const types = new Map<string, number>()
    let registerBits = 0
    for (const cell of Object.values(mod.cells)) {
      const type = design.modules[cell.type]?.attributes?.hdlname ?? cell.type
      types.set(type, (types.get(type) ?? 0) + 1)
      if (/^\$[a-z]*dff/.test(cell.type)) registerBits += cell.connections.Q?.length ?? 0
    }
    return {
      name,
      label: mod.attributes.hdlname || name,
      ports: Object.keys(mod.ports).length,
      cells: Object.keys(mod.cells).length,
      registerBits,
      types: [...types].sort((a, b) => b[1] - a[1]),
    }
  })
  return { modules, root }
}

export type NodeKind = Direction | 'constant' | 'register' | 'logic' | 'module' | 'memory' | 'mux'
export type Pin = { id: string; label: string; width: number; out: boolean; y: number; net: string }
export type Block = {
  id: string
  name: string
  title: string
  kind: NodeKind
  pins: Pin[]
  source?: Origin
  target?: string
  x: number
  y: number
  width: number
  height: number
}
export type Link = {
  id: string
  from: string
  to: string
  a: string
  b: string
  count: number
  path: string
}
export type Diagram = { nodes: Block[]; links: Link[]; width: number; height: number }

function kindOf(type: string): NodeKind {
  if (/dff|latch/.test(type)) return 'register'
  if (/mux/.test(type)) return 'mux'
  if (/^\$mem/.test(type)) return 'memory'
  return 'logic'
}

/** Match by bit IDs, never by signal names. Fold parallel wires only when
 * both endpoints agree, so bus slices, aliases and branched nets survive. */
export function diagramOf(design: Design, name: string, files: Sources, t: T): Diagram {
  const mod = design.modules[name]
  const nodes: Block[] = []
  const links = new Map<string, Link>()
  const labels = new Map<string, string>()
  for (const [name, net] of Object.entries(mod.netnames)) {
    if (!net.hide_name) labels.set(net.bits.join(','), name)
  }
  const limit = () => {
    throw Error(
      t(
        '此模块过大，无法显示电路图。可选择较小的子模块或下载网表。',
        'Module too large to draw. Select a smaller module or download the netlist.',
      ),
    )
  }
  function node(kind: NodeKind, title: string, name: string, source?: Origin, target?: string) {
    if (nodes.length >= 160) limit()
    const item: Block = {
      kind,
      id: 'n' + nodes.length,
      title,
      name,
      pins: [],
      source,
      target,
      x: 0,
      y: 0,
      width: 128,
      height: 46,
    }
    nodes.push(item)
    return item
  }
  type Endpoint = { node: Block; pin: Pin; bits: Bits }
  const drivers = new Map<number, Endpoint[]>()
  const sinks: Endpoint[] = []
  let totalBits = 0
  let pinCount = 0
  function pin(node: Block, label: string, bits: Bits, out: boolean, bidirectional = false) {
    totalBits += bits.length
    if (totalBits > 65536 || ++pinCount > 650 || node.pins.length >= 64) limit()
    const net = labels.get(bits.join(',')) ?? ''
    const pin: Pin = { id: 'p' + pinCount, label, width: bits.length, out, y: 23, net }
    const end = { node, pin, bits }
    node.pins.push(pin)
    if (out || bidirectional)
      for (const bit of new Set(bits)) {
        if (typeof bit !== 'number') continue
        const list = drivers.get(bit) ?? []
        if (list.length >= 8) limit()
        list.push(end)
        drivers.set(bit, list)
      }
    if (!out || bidirectional) sinks.push(end)
    return end
  }
  for (const [name, port] of Object.entries(mod.ports)) {
    const n = node(port.direction, name, name, origin(mod.netnames[name]?.attributes?.src, files))
    pin(n, name, port.bits, port.direction !== 'output', port.direction === 'inout')
  }
  for (const [id, cell] of Object.entries(mod.cells)) {
    const target = Object.hasOwn(design.modules, cell.type) ? cell.type : undefined
    const type = target ? (design.modules[target].attributes.hdlname ?? target) : cell.type
    const n = node(
      target ? 'module' : kindOf(type),
      type.replace(/^\$/, '').toUpperCase(),
      id,
      origin(cell.attributes.src, files),
      target,
    )
    let ins = 0,
      outs = 0
    for (const [name, bits] of Object.entries(cell.connections)) {
      const direction =
        cell.port_directions?.[name] ?? (target && design.modules[target].ports[name]?.direction)
      if (!direction && bits.length)
        throw Error(t('无法确定端口方向', 'Unknown port direction') + ' · ' + type + '.' + name)
      const end = pin(n, name, bits, direction === 'output', direction === 'inout')
      end.pin.y = 48 + (end.pin.out ? outs++ : ins++) * 22
    }
    n.width = 180
    n.height = 42 + Math.max(ins, outs, 1) * 22
  }

  function connect(driver: Endpoint, sink: Endpoint, count = 1) {
    if (driver.pin === sink.pin) return
    const id = driver.pin.id + '-' + sink.pin.id
    const existing = links.get(id)
    if (existing) {
      existing.count += count
      return
    }
    if (links.size >= 450) limit()
    links.set(id, {
      id,
      from: driver.node.id,
      to: sink.node.id,
      a: driver.pin.id,
      b: sink.pin.id,
      count,
      path: '',
    })
  }
  const constants = new Map<string, Endpoint>()
  for (const sink of sinks) {
    const literal: Bits = []
    for (const bit of sink.bits) {
      if (typeof bit !== 'number') literal.push(bit)
      else for (const driver of drivers.get(bit) ?? []) connect(driver, sink)
    }
    if (literal.length) {
      const value = literal.reverse().join('')
      const title = literal.length + "'b" + value
      let driver = constants.get(title)
      if (!driver) {
        driver = pin(node('constant', title, title), title, literal, true)
        constants.set(title, driver)
      }
      connect(driver, sink, literal.length)
    }
  }
  return { nodes, links: [...links.values()], width: 0, height: 0 }
}
