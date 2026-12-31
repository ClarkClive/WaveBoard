import { runYosys } from '@yowasp/yosys'
import type { T } from '../model.ts'
import { synthesize } from '../synthesis/engine.ts'
import type { Design, Sources } from '../synthesis/netlist.ts'
import { buildGraph, type PathReport } from './graph.ts'

export { backtrace, type PathReport } from './graph.ts'

// Limit hierarchical replication before asking techmap to expand wide operators.
function preflight(design: Design, top: string, t: T) {
  const cache = new Map<string, number>()
  function estimate(name: string): number {
    const old = cache.get(name)
    if (old !== undefined) return old
    cache.set(name, Infinity)
    let cost = 1
    for (const cell of Object.values(design.modules[name].cells)) {
      if (Object.hasOwn(design.modules, cell.type)) cost += estimate(cell.type)
      else {
        const width = Math.max(1, ...Object.values(cell.connections).map((bits) => bits.length))
        cost += /^\$(mul|div|divfloor|mod|modfloor|pow)$/.test(cell.type) ? width * width * 6 : width
      }
      if (cost > 80000)
        throw Error(
          t(
            '展开成本过高，请缩小顶层或运算位宽。',
            'Expansion budget exceeded. Reduce hierarchy or operator widths.',
          ),
        )
    }
    cache.set(name, cost)
    return cost
  }
  estimate(top)
}

export async function analyzePaths(
  sources: Sources,
  top: string,
  t: T = (_, en) => en,
): Promise<PathReport> {
  const { design, result } = await synthesize(sources, top, t)
  preflight(design, result.root, t)
  const warnings = new Set<string>()
  function record(text: string) {
    for (const line of text.split(/\r?\n/))
      if (line.startsWith('Warning:') && warnings.size < 12) warnings.add(line.slice(0, 320))
  }
  record(result.log)
  if (result.warnings.trim()) warnings.add(result.warnings.trim().slice(-600))
  // Use the same Yosys RTL netlist as the schematic, then map combinational
  // logic to single-bit generic gates. No architecture-specific timing model.
  // Drop scope metadata only at export. Dropping it at flatten time can
  // replace the gate's expression location with the parent instantiation.
  const script =
    'read_json rtl.json; flatten; opt_clean; check; techmap; opt; check; write_json -noscopeinfo gates.json'
  let log = '',
    partial = ''
  const decoder = new TextDecoder()
  const capture = (bytes: Uint8Array | null) => {
    const chunk = decoder.decode(bytes ?? undefined, { stream: !!bytes })
    log = (log + chunk).slice(-2400)
    const text = partial + chunk
    record(text)
    partial = text.slice(text.lastIndexOf('\n') + 1).slice(-1000)
  }
  let out
  try {
    out = await runYosys(
      ['-Q', '-T', '-p', script],
      { 'rtl.json': result.raw },
      { stdout: capture, stderr: capture },
    )
  } catch (err) {
    throw Error(log.trim() || String(err))
  }
  const file = out?.['gates.json']
  if (typeof file !== 'string' && !(file instanceof Uint8Array))
    throw Error(t('未生成门级网表。', 'Missing mapped netlist.'))
  if (file.length > 20 * 1024 * 1024)
    throw Error(t('门级网表超过 20 MiB。', 'Mapped netlist exceeds 20 MiB.'))
  const mapped: Design = JSON.parse(typeof file === 'string' ? file : new TextDecoder().decode(file))
  if (!Object.hasOwn(mapped.modules, result.root))
    throw Error(t('找不到顶层模块。', 'Top module not found.'))
  const root = mapped.modules[result.root]
  if (root.attributes && ('blackbox' in root.attributes || 'whitebox' in root.attributes))
    throw Error(t('顶层为黑盒或白盒。', 'Black-box or white-box top.'))
  return buildGraph(root, result.root, sources, [...warnings], t)
}
