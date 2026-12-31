import type { T } from '../model.ts'
import { origin, type Module, type Origin, type Sources } from '../synthesis/netlist.ts'

type Bit = Module['ports'][string]['bits'][number]
export type PathNode = {
  bit: Bit
  name: string
  kind: 'input' | 'q' | 'gate' | 'constant' | 'unknown'
  type: string
  source?: Origin
  // Index of the chosen longest predecessor and the driven pin on this gate.
  previous?: number
  pin?: string
  start?: number
  depth: number | null
  unknown: boolean
  fanout: number
  controls: number
  outputs: number
}
export type Endpoint = {
  name: string
  kind: 'd' | 'output'
  source?: Origin
  type: string
  node: number
  depth: number | null
}
export type PathReport = {
  format: 'waveboard/paths/1'
  top: string
  status: 'complete' | 'partial' | 'unavailable'
  depth: number | null
  knownDepth: number | null
  registers: number
  gates: number
  endpoints: Endpoint[]
  nodes: PathNode[]
  warnings: string[]
}

type Bus = { bits: Bit[]; offset?: number; upto?: number }
function label(name: string, bus: Bus, i: number) {
  if (bus.bits.length === 1 && !bus.offset) return name
  return name + '[' + ((bus.offset ?? 0) + (bus.upto ? bus.bits.length - 1 - i : i)) + ']'
}

const gate =
  /^\$_(?:BUF|NOT|AND|NAND|OR|NOR|XOR|XNOR|ANDNOT|ORNOT|MUX|NMUX|MUX4|MUX8|MUX16|AOI3|OAI3|AOI4|OAI4)_$/
const flipFlop = /^\$_(?:DFF|DFFE|DFFSR|DFFSRE|SDFF|SDFFE|SDFFCE)_[NP01]+_$/

// One vertex per driven bit. A shared net name is never evidence of connectivity.
// Only bit IDs join cells. Register Q and D deliberately have no internal edge.
export function buildGraph(
  mod: Module,
  top: string,
  sources: Sources,
  warnings: string[],
  t: T,
): PathReport {
  const nodes: PathNode[] = []
  const endpoints: Endpoint[] = []
  const ids = new Map<Bit, number>()
  const drivers = new Set<number>()
  const inputs: { from: number; pin: string }[][] = []
  const fan: number[][] = []
  const unsupported = new Set<string>()
  const lineCounts = new Map<string, number>()
  let gates = 0,
    registers = 0,
    pins = 0,
    duplicates = 0
  const tooLarge = () =>
    Error(
      t('连接图过大。请改用较小的顶层模块。', 'Connectivity limit exceeded. Choose a smaller module.'),
    )
  function locate(src?: string) {
    const pos = origin(src, sources)
    if (!pos) return
    let count = lineCounts.get(pos.file)
    if (count === undefined) {
      count = sources[pos.file].split('\n').length
      lineCounts.set(pos.file, count)
    }
    if (pos.line <= count) return pos
  }

  const named = new Map<number, { name: string; source?: Origin }>()
  let labels = 0
  for (const [name, net] of Object.entries(mod.netnames)) {
    if (net.hide_name) continue
    if ((labels += net.bits.length) > 400000 || name.length > 1024) throw tooLarge()
    const source = locate(net.attributes.src)
    net.bits.forEach((bit, i) => {
      if (typeof bit !== 'number') return
      const candidate = label(name, net, i)
      const old = named.get(bit)
      if (!old || old.name.length > candidate.length) named.set(bit, { name: candidate, source })
    })
  }
  function index(bit: Bit) {
    const old = ids.get(bit)
    if (old !== undefined) return old
    const id = nodes.length
    if (id >= 50000) throw tooLarge()
    const literal = typeof bit === 'string'
    const known = bit === '0' || bit === '1'
    const net = literal ? undefined : named.get(bit)
    nodes.push({
      bit,
      name: literal ? "1'b" + bit : (net?.name ?? 'n' + bit),
      kind: known ? 'constant' : 'unknown',
      type: literal ? 'CONST' : '?',
      source: net?.source,
      depth: null,
      unknown: !known,
      fanout: 0,
      controls: 0,
      outputs: 0,
    })
    ids.set(bit, id)
    fan.push([])
    inputs.push([])
    return id
  }
  function drive(bit: Bit, kind: PathNode['kind'], type: string, source?: Origin, name?: string) {
    if (typeof bit !== 'number') throw Error(t('驱动端连接到常量。', 'A driver is tied to a literal.'))
    const id = index(bit)
    const node = nodes[id]
    if (drivers.has(id)) {
      duplicates++
      Object.assign(node, {
        kind: 'unknown',
        type: '?',
        depth: null,
        unknown: true,
        start: undefined,
        source: undefined,
      })
      inputs[id] = []
      return
    }
    drivers.add(id)
    node.kind = kind
    node.type = type
    // A net may alias a top-level port. Its declaration is not a source
    // location for the driver when Yosys has no usable expression span.
    node.source = source
    node.unknown = kind === 'unknown'
    if (name) node.name = name
    if (kind === 'q' || kind === 'input') {
      node.depth = 0
      node.start = id
    }
    return id
  }
  function addEndpoint(bit: Bit, kind: Endpoint['kind'], name: string, type: string, source?: Origin) {
    if (endpoints.length >= 32768) throw tooLarge()
    const id = index(bit)
    endpoints.push({ node: id, name, kind, type, source, depth: null })
    if (kind === 'output') {
      nodes[id].fanout++
      nodes[id].outputs++
    }
  }
  const bidirectional = () =>
    Error(
      t(
        '双向或方向不明的引脚无法确定驱动关系。',
        'Cannot resolve bidirectional or undirected connections.',
      ),
    )
  for (const [name, port] of Object.entries(mod.ports)) {
    if (name.length > 1024) throw tooLarge()
    const net = Object.hasOwn(mod.netnames, name) ? mod.netnames[name] : undefined
    const source = locate(net?.attributes.src)
    port.bits.forEach((bit, i) => {
      const key = label(name, port, i)
      if (port.direction === 'input') drive(bit, 'input', 'IN', source, key)
      else if (port.direction === 'output') addEndpoint(bit, 'output', key, 'OUT', source)
      else throw bidirectional()
    })
  }

  for (const cell of Object.values(mod.cells)) {
    const c = cell.connections
    const dirs = cell.port_directions
    const type = cell.type
    const source = locate(cell.attributes.src)
    const short = type.replace(/^\$_|_$/g, '')
    const ff =
      flipFlop.test(type) &&
      c.D?.length === 1 &&
      c.Q?.length === 1 &&
      dirs?.D === 'input' &&
      dirs.Q === 'output'
    const logic = gate.test(type) && c.Y?.length === 1 && dirs?.Y === 'output'
    if (!ff && !logic) unsupported.add(type.slice(0, 120))
    const deps: { from: number; pin: string }[] = []
    for (const [pin, bits] of Object.entries(c)) {
      if ((pins += bits.length) > 250000) throw tooLarge()
      if (dirs?.[pin] === 'output') {
        if (!ff && !logic) for (const bit of bits) drive(bit, 'unknown', type, source)
        continue
      }
      if (dirs?.[pin] !== 'input') throw bidirectional()
      for (const bit of bits) {
        const from = index(bit)
        const n = nodes[from]
        n.fanout++
        if (ff && pin !== 'D') n.controls++
        if (logic) deps.push({ from, pin })
      }
    }
    if (ff) {
      registers++
      const id = drive(c.Q[0], 'q', short, source)
      const name = id === undefined ? '?' : nodes[id].name
      addEndpoint(c.D[0], 'd', name + '.D', short, source)
    } else if (logic) {
      gates++
      const id = drive(c.Y[0], 'gate', short, source)
      if (id !== undefined) inputs[id] = deps
    }
  }

  // Kahn traversal avoids recursion on long chains. Never infer a longest
  // path from a subset of a gate's inputs if another dependency is unresolved.
  const pending = inputs.map((deps) => deps.length)
  const queue: number[] = []
  let missing = 0,
    undefinedBits = 0
  nodes.forEach((n, i) => {
    if (n.kind === 'unknown') {
      if (typeof n.bit === 'string') undefinedBits++
      else if (!drivers.has(i)) missing++
    }
    if (!pending[i]) queue.push(i)
    for (const dep of inputs[i]) fan[dep.from].push(i)
  })
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const i = queue[cursor]
    const n = nodes[i]
    if (n.kind === 'gate') {
      n.unknown = !inputs[i].length || inputs[i].some((d) => nodes[d.from].unknown)
      if (!n.unknown)
        for (const { from, pin } of inputs[i]) {
          const prev = nodes[from]
          if (prev.depth !== null && (n.depth === null || n.depth < prev.depth + 1)) {
            n.depth = prev.depth + 1
            n.previous = from
            n.pin = pin
            n.start = prev.start
          }
        }
    }
    for (const j of fan[i]) if (--pending[j] === 0) queue.push(j)
  }
  const blocked = nodes.length - queue.length
  if (blocked) {
    nodes.forEach((n, i) => {
      if (pending[i]) n.unknown = true
    })
    warnings.push(
      t('组合环及其下游的未解析节点数', 'Unresolved gates on or downstream of combinational loops') +
        ' · ' +
        blocked,
    )
  }
  if (duplicates) warnings.push(t('多重驱动', 'Multiple drivers') + ' · ' + duplicates)
  if (missing) warnings.push(t('未驱动信号', 'Undriven signals') + ' · ' + missing)
  if (undefinedBits)
    warnings.push(t('存在 X/Z，相关路径不可判定。', 'X/Z detected. Affected paths are unresolved.'))
  if (unsupported.size)
    warnings.push(
      t('未分析的单元类型', 'Unsupported cells') + ' · ' + [...unsupported].slice(0, 12).join(', '),
    )
  for (const endpoint of endpoints) endpoint.depth = nodes[endpoint.node].depth
  endpoints.sort((a, b) => (b.depth ?? -1) - (a.depth ?? -1))
  const knownDepth = endpoints[0]?.depth ?? null
  if (knownDepth === null)
    warnings.push(t('没有可解析的输入或 Q 到输出或 D 的路径。', 'No resolved input/Q → output/D path.'))
  const status = knownDepth === null ? 'unavailable' : warnings.length ? 'partial' : 'complete'
  return {
    format: 'waveboard/paths/1',
    top,
    status,
    knownDepth,
    depth: status === 'complete' ? knownDepth : null,
    gates,
    registers,
    endpoints,
    nodes,
    warnings,
  }
}

export function backtrace(report: PathReport, id: number) {
  const chain: number[] = []
  let cursor: number | undefined = id
  while (cursor !== undefined && report.nodes[cursor]) {
    if (chain.length >= report.nodes.length) throw Error('Invalid predecessor chain')
    chain.push(cursor)
    cursor = report.nodes[cursor].previous
  }
  return chain.reverse()
}
