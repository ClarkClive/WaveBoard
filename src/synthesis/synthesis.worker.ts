import { synthesize, type Result } from './engine.ts'
import { diagramOf, type Sources, type Design, type Diagram } from './netlist.ts'
import type { T } from '../model.ts'

export type Request = { zh: boolean } & ({ sources: Sources; top: string } | { name: string })
export type Response =
  { result: Result } | { name: string; diagram?: Diagram; notice?: string } | { error: string }
let compiled: { design: Design; sources: Sources } | undefined
const message = (data: Response) => self.postMessage(data)
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const t: T = (zh, en) => (data.zh ? zh : en)
  try {
    let name: string
    if ('sources' in data) {
      compiled = undefined
      const { design, result } = await synthesize(data.sources, data.top, t)
      compiled = { design, sources: data.sources }
      name = result.root
      message({ result })
    } else name = data.name
    if (!compiled || !Object.hasOwn(compiled.design.modules, name))
      throw Error(t('请重新综合。', 'Synthesize the design again.'))
    try {
      const scene = diagramOf(compiled.design, name, compiled.sources, t)
      const { place } = await import('./layout.ts')
      message({ name, diagram: await place(scene) })
    } catch (err) {
      message({ name, notice: err instanceof Error ? err.message : String(err) })
    }
  } catch (err) {
    message({ error: err instanceof Error ? err.message : String(err) })
  }
}
