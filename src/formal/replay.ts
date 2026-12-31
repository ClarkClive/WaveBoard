import { formalLab } from './index.ts'
import type { Proof } from './engine.ts'
import type { Draft } from '../studio/project.ts'
import { definitions } from '../studio/hdl.ts'

const clean = (text: string) => text.replaceAll('\r\n', '\n').trim()

// The lab's bench connects ports by position. Matching their names alone does
// not ensure the solver inputs would be driven on the same Verilog signals.
export function replayInputs(p: Draft, proof?: Proof) {
  const expected = formalLab.design
  if (
    !proof?.witness ||
    proof.status !== 'different' ||
    proof.reference !== 'sat_ref' ||
    proof.candidate !== 'sat_add' ||
    p.top !== expected.top ||
    p.bench !== expected.bench ||
    p.stimulus.some((e) => e.time > 0 && e.time <= 10)
  )
    return
  const { inputs, reference, candidate } = proof.witness
  if (Object.keys(inputs).length !== 2 || !/^[01]{8}$/.test(inputs.sw) || !/^[01]{4}$/.test(inputs.key))
    return
  for (const outputs of [reference, candidate]) {
    if (
      Object.keys(outputs).length !== 2 ||
      !/^[01]{8}$/.test(outputs.led) ||
      !/^[01]$/.test(outputs.clipped)
    )
      return
  }
  if (reference.led === candidate.led && reference.clipped === candidate.clipped) return
  for (const file of expected.files) {
    const current = p.files.find((f) => f.role === file.role && f.name === file.name)
    if (!current) return
    if (file.role === 'tb') {
      if (clean(current.text) !== clean(file.text)) return
      continue
    }
    const fixture = definitions(file.name, file.text)[0]
    const def = definitions(current.name, current.text).find((d) => d.module === fixture.module)
    if (!def || def.unsupported || JSON.stringify(def.ports) !== JSON.stringify(fixture.ports)) return
  }
  return { sw: parseInt(inputs.sw, 2), key: parseInt(inputs.key, 2) }
}
