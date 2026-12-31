import { test } from 'node:test'
import assert from 'node:assert/strict'
import { definitions, makeBench, pinErrors, pinList, quartus } from '../src/studio/hdl.ts'
import { core } from '../src/labs/core.ts'
const sample = core[0].design
const def = definitions(sample.active, sample.files[0].text)[0]
test('ANSI ports give deterministic stimulus and full pin list', () => {
  assert.equal(def.ports.length, 6)
  assert.equal(pinList(def).length, 46)
  const source = makeBench(def, 10, 300)
  assert.match(source, /always #5 clk/)
  assert.match(source, /wb_stim.vh/)
  assert.match(source, /initial #11 rst = 0/)
  assert.throws(() => makeBench(def, 5, 300))
})
test('ignore comments and reject unresolved port dimensions in generator', () => {
  const [d] = definitions(
    'top.v',
    '/*module e();*/ module test #(parameter W=4)(input [W-1:0] d, output o); endmodule',
  )
  assert.equal(d.module, 'test')
  assert.equal(d.unsupported, true)
  assert.throws(() => makeBench(d, 10, 100))
})
test('safe Quartus pin export handles buses and refuses duplicates', () => {
  const pins = { 'led[2]': 'PIN_F1', clk: 'f1' }
  assert.equal(pinErrors(def, pins).size, 2)
  const p = { ...sample, pins, device: 'EP1C3T144C8' }
  assert.throws(() => quartus(p, def, 'clk'))
  const files = quartus({ ...p, pins: { clk: '16', 'led[2]': 'F1' } }, def, 'clk')
  assert.match(files['orbit.qsf'], /PIN_F1 -to \{led\[2\]\}/)
  assert.match(files['orbit.sdc'], /period 10/)
  assert.throws(() => quartus({ ...p, pins: { clk: '1;bad' } }, def, 'clk'))
})
