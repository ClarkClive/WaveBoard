import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { formalLab } from '../src/formal/index.ts'
import { prove } from '../src/formal/engine.ts'
import { replayInputs } from '../src/formal/replay.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { inputFiles, runInputs, archive, unpack } from '../src/studio/project.ts'
import { parseVCD } from '../src/vcd.ts'
import { checkTrace } from '../src/studio/verification.ts'

after(stopHDL)

test('the ordinary trace passes, a SAT witness replays in Icarus, and the repair is equivalent', async () => {
  const design = unpack(archive(formalLab.design))
  const simulation = await runHDL(runInputs(design))
  assert.ok(simulation.ok && simulation.vcd, simulation.log)
  const trace = parseVCD(simulation.vcd)
  assert.equal(trace.end, 80)
  assert.equal(design.checks.length, 4)
  for (const check of design.checks) assert.ok(checkTrace(trace, check).passed)
  const sources = inputFiles(design, true)
  assert.ok(!Object.hasOwn(sources, 'tb.v'))
  const result = await prove(sources, 'sat_ref', 'sat_add')
  assert.equal(result.status, 'different', result.message)
  assert.equal(result.inputBits, 12)
  assert.equal(result.outputBits, 9)
  const witness = result.witness!
  const sw = parseInt(witness.inputs.sw, 2)
  const key = parseInt(witness.inputs.key, 2)
  assert.deepEqual(replayInputs(design, result), { sw, key })
  assert.equal(sw + key, 256)
  assert.deepEqual(witness.reference, { led: '11111111', clipped: '1' })
  assert.deepEqual(witness.candidate, { led: '00000000', clipped: '0' })

  const replay = await runHDL(
    runInputs({
      ...design,
      stimulus: [
        { time: 0, port: 'sw', value: sw },
        { time: 0, port: 'key', value: key },
        ...design.stimulus.filter((e) => e.time > 0),
      ],
    }),
  )
  assert.ok(replay.ok && replay.vcd, replay.log)
  const mismatch = checkTrace(parseVCD(replay.vcd), design.checks[0])
  assert.equal(mismatch.reason, 'mismatch')
  assert.equal(mismatch.actual, '0x1')
  for (const check of design.checks.slice(1)) assert.ok(checkTrace(parseVCD(replay.vcd), check).passed)
  sources['sat_add.v'] = sources['sat_add.v'].replace('sum > ', 'sum >= ')
  const fixed = await prove(sources, 'sat_ref', 'sat_add')
  assert.equal(fixed.status, 'equivalent', fixed.message)
  assert.equal(fixed.witness, undefined)
})

test('replay refuses changed positional wiring, superseded stimuli and malformed input bits', async () => {
  const p = formalLab.design
  const result = await prove(inputFiles(p, true), 'sat_ref', 'sat_add')
  assert.ok(replayInputs(p, result))
  assert.equal(replayInputs(p, { ...result, candidate: 'other' }), undefined)
  assert.equal(replayInputs({ ...p, bench: 'other' }, result), undefined)
  assert.equal(
    replayInputs({ ...p, stimulus: [{ time: 10, port: 'key', value: 7 }] }, result),
    undefined,
  )
  for (const [source, replacement] of [
    ['sw, key, led', 'key, sw, led'],
    ['[7:0] sw', '[6:0] sw'],
    ['wb_stim.vh', 'manual.vh'],
  ]) {
    const files = p.files.map((f) => ({ ...f, text: f.text.replace(source, replacement) }))
    assert.equal(replayInputs({ ...p, files }, result), undefined)
  }
  for (const inputs of [
    { sw: '1111111x', key: '0010' },
    { sw: '11111111', key: '00101' },
    { sw: '0', key: '0001' },
  ]) {
    assert.equal(replayInputs(p, { ...result, witness: { ...result.witness!, inputs } }), undefined)
  }
})

test('nested combinational logic, include directories, default parameters and reordered ports', async () => {
  const design = {
    'defs/width.vh': '\x60define WIDTH 8',
    'ops.sv':
      '\x60include "width.vh"\nmodule add #(parameter W=\x60WIDTH) (input [W-1:0] x, y, output [W-1:0] z); assign z=x+y; endmodule',
    'rtl/gold.sv':
      'module model(input [7:0] a, b, input en, output reg [7:0] result); always @* if(en) result=a+b; else result=0; endmodule',
    'rtl/dut.sv':
      'module actual(output [7:0] result, input en, input [7:0] b, a); wire [7:0] sum; add u(a,b,sum); assign result=en?sum:0; endmodule',
  }
  const proof = await prove(design, 'model', 'actual')
  assert.equal(proof.status, 'equivalent', proof.message)
  assert.equal(proof.inputBits, 17)
  assert.equal(proof.outputBits, 8)
})

test('a 96-bit witness preserves every bit, including unused inputs and constant outputs', async () => {
  const header = '(input [95:0] a, input spare, output [95:0] y, output z); assign z=1; '
  const words =
    'module gold' +
    header +
    'assign y=a; endmodule module gate' +
    header +
    "assign y=a ^ (96'b1 << 84); endmodule"
  const proof = await prove({ 'test.v': words }, 'gold', 'gate')
  assert.equal(proof.status, 'different', proof.message)
  const w = proof.witness!
  assert.equal(w.inputs.a.length, 96)
  assert.match(w.inputs.spare, /^[01]$/)
  assert.equal(w.reference.y, w.inputs.a)
  assert.equal(w.reference.z, w.candidate.z)
  assert.equal(BigInt('0b' + w.reference.y) ^ BigInt('0b' + w.candidate.y), 1n << 84n)
})

const same = async (body: string, ports = 'input a,b, output y', other = '') => {
  const source = '(' + ports + '); ' + body + ' endmodule\n'
  const result = await prove(
    { 'logic.v': 'module first' + source + 'module second' + source + other },
    'first',
    'second',
  )
  assert.equal(result.status, 'inconclusive', body + ' · ' + result.message)
  assert.equal(result.witness, undefined)
}

test('even matching sequential circuits, inferred latches and hidden state must be inconclusive', async () => {
  await same('always @(posedge a) y<=b;', 'input a,b, output reg y')
  await same('always @(negedge a or posedge b) if(b) y<=0; else y<=!y;', 'input a,b, output reg y')
  await same('always @* if(a) y=b;', 'input a,b, output reg y')
  await same('reg unused; always @(posedge a) unused<=b; assign y=b;')
  await same(
    'nested u(a,b,y);',
    undefined,
    'module nested(input c,d,output reg q); always @(posedge c) q<=d; endmodule',
  )
  await same('reg bank[0:1]; always @(posedge a) bank[b]<=b; assign y=bank[b];')
})

test('ignored simulation constructs do not count as combinational proofs', async () => {
  await same('initial y=0;', 'input a,b, output reg y')
  await same('always @(a) y=b;', 'input a,b, output reg y')
  await same('always @* y<=#2 b;', 'input a,b, output reg y')
  await same('assign #1 y=a;')
  await same('buf #(5) u(y,a);')
  await same('xor /* delay */ #(2,3) u(y,a,b);')
  await same('wire #(4) temp = a; assign y=temp;')
  await same('assign y=a; always @(posedge b) begin end')
  await same('child u(a,y);', undefined, 'module child(input a, output reg q); initial q=0; endmodule')
})

test('unsupported cells, black boxes, missing drivers and ambiguous X/Z results never pass', async () => {
  for (const body of [
    "assign y=1'bx;",
    "assign y=a?1'bz:b;",
    "assign y=a & 1'bx;",
    "assign y=(a===1'bx);",
    'assign y=a/b;',
    'assign y=a%b;',
    "wire [2:0] word={b,a,1'b0}; assign y=word[a];",
    'assign y=~y;',
    'assign y=a; assign y=b;',
    'wire floating; assign y=floating | b;',
    'missing sub(a,b,y);',
    'assign y=a & ;',
    'assign y=a; initial $display("SAT proof finished - no model found: SUCCESS!");',
  ])
    await same(body)
  await same('opaque u(a,y);', undefined, '(* blackbox *) module opaque(input x, output o); endmodule')
  await same('assign y=a;', 'input a, inout b, output y')
  await same('assign y=a;', 'input [256:0] a, output [256:0] y')
})

test('interface mismatches include signedness, direction, width, range and indexing order', async () => {
  const ref = 'module ref_top(input [3:0] x, output [3:0] y); assign y=x; endmodule\n'
  for (const list of [
    'input signed [3:0] x, output [3:0] y',
    'input [0:3] x, output [3:0] y',
    'input [4:1] x, output [3:0] y',
    'input [4:0] x, output [3:0] y',
    'input [3:0] x, output [3:0] other',
    'output [3:0] x, input [3:0] y',
  ]) {
    const assignment = list.startsWith('output') ? 'x=y' : list.includes('other') ? 'other=x' : 'y=x'
    const proof = await prove(
      { 'dut.v': ref + 'module dut(' + list + '); assign ' + assignment + '; endmodule' },
      'ref_top',
      'dut',
    )
    assert.equal(proof.status, 'inconclusive', list)
    assert.match(proof.message, /Port mismatch/)
  }
})

test('no raw module names or paths reach the interpreter; missing modules are inconclusive', async () => {
  const files = { 'simple.v': 'module a(input d,output q); assign q=d; endmodule' }
  for (const name of [
    '',
    'a',
    '1a',
    '__proto__',
    'prototype',
    '$_AND_',
    'x; proc',
    'bad\nname',
    'a.b',
    'x'.repeat(129),
  ]) {
    const result = await prove(files, 'a', name)
    assert.equal(result.status, 'inconclusive')
    assert.match(result.message, /identifiers/)
  }
  for (const name of ['../f.v', '-opt.v', 'a ; proc.v', 'rtl/__proto__/f.v']) {
    const result = await prove({ [name]: '' }, 'a', 'b')
    assert.equal(result.status, 'inconclusive')
    assert.match(result.message, /filename/)
  }
  assert.equal((await prove(files, 'a', 'missing')).status, 'inconclusive')
})
