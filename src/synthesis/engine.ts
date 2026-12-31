import { runYosys } from '@yowasp/yosys'
import type { T } from '../model.ts'
import { prepare, summarize, type Sources, type Design } from './netlist.ts'

/** Run a technology-independent, hierarchical RTL synthesis. */
export async function synthesize(sources: Sources, top: string, t: T) {
  const { files, script } = prepare(sources, top, t)
  let log = ''
  let warnings = ''
  const capture = (error: boolean) => {
    const decoder = new TextDecoder()
    return (bytes: Uint8Array | null) => {
      const part = decoder.decode(bytes ?? undefined, { stream: !!bytes })
      if (error) warnings = (warnings + part).slice(-24000)
      if (log.length < 100000) log += part.slice(0, 100000 - log.length)
    }
  }
  let out
  try {
    out = await runYosys(['-Q', '-T', '-p', script], files, {
      stdout: capture(false),
      stderr: capture(true),
    })
  } catch (err) {
    throw Error(warnings.trim() || log.slice(-1000).trim() || String(err))
  }
  const netlist = out?.['netlist.json']
  if (typeof netlist !== 'string' && !(netlist instanceof Uint8Array))
    throw Error(t('未生成 JSON 网表。', 'No JSON netlist was generated.'))
  if (netlist.length > 12 * 1024 * 1024)
    throw Error(
      t(
        '网表超过 12 MiB。请使用较小的顶层模块。',
        'Netlist exceeds 12 MiB. Choose a smaller top module.',
      ),
    )
  const raw = typeof netlist === 'string' ? netlist : new TextDecoder().decode(netlist)
  const design: Design = JSON.parse(raw)
  const stats = summarize(design, top)
  if (!stats.modules.length) throw Error(t('未找到可综合的模块。', 'No synthesizable module found.'))
  if (stats.modules.length > 300)
    throw Error(t('模块数超过 300，请缩小设计规模。', 'More than 300 modules. Choose a smaller design.'))
  return { design, result: { ...stats, raw, log, warnings } }
}
export type Result = Awaited<ReturnType<typeof synthesize>>['result']
