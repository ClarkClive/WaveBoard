import { prove } from './engine.ts'
import type { Sources } from '../synthesis/netlist.ts'

export type Request = {
  sources: Sources
  reference: string
  candidate: string
  zh: boolean
}
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { sources, reference, candidate, zh } = data
  self.postMessage(await prove(sources, reference, candidate, (a, b) => (zh ? a : b)))
}
