import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzePaths, backtrace } from '../src/paths/engine.ts'
import { inputFiles } from '../src/studio/project.ts'
import { core } from '../src/labs/core.ts'
import { pulseLab } from '../src/pulse/index.ts'

const analyze = (text: string) => analyzePaths({ 'top.v': text }, 'top')

test('Yosys flattens the instance, maps bit gates and cuts each path at Q and D', async () => {
  const result = await analyzePaths(
    {
      'leaf.v': 'module leaf(input a,b,output y);\n assign y=a&b;\nendmodule',
      'top.v': `module top(input a,b,c,clk,output y,output reg q);
wire w; leaf u(.a(a),.b(b),.y(w));
wire v=w^c;
always @(posedge clk) q<=v;
assign y=~q;
endmodule`,
    },
    'top',
  )
  assert.equal(result.status, 'complete')
  assert.equal(result.depth, 2)
  assert.equal(result.registers, 1)
  assert.equal(result.gates, 3)
  assert.deepEqual(
    result.endpoints.map((e) => [e.name, e.kind, e.depth]),
    [
      ['q.D', 'd', 2],
      ['y', 'output', 1],
      ['q', 'output', 0],
    ],
  )
  const path = (name: string) =>
    backtrace(result, result.endpoints.find((e) => e.name === name)!.node).map((i) => result.nodes[i])
  assert.deepEqual(
    path('q.D').map((n) => n.type),
    ['IN', 'AND', 'XOR'],
  )
  assert.deepEqual(path('q.D')[1].source, { file: 'leaf.v', line: 2 })
  assert.deepEqual(path('q.D')[2].source, { file: 'top.v', line: 3 })
  assert.deepEqual(result.endpoints[0].source, { file: 'top.v', line: 4 })
  assert.deepEqual(
    path('y').map((n) => n.kind),
    ['q', 'gate'],
  )
  assert.equal(path('y')[0].fanout, 2)
  assert.equal(path('y')[0].outputs, 1)
  assert.equal(result.nodes.find((n) => n.name === 'clk')?.controls, 1)
})

test('gate jumps resolve included expressions and never substitute a port for an invalid source span', async () => {
  const included = await analyzePaths(
    {
      'rtl/base.sv': 'module top(input a,b,output y);\n`include "expr.vh"\nendmodule',
      'include/expr.vh': '// Combinational expression\nassign y=a^b;',
    },
    'top',
  )
  const output = included.endpoints[0]
  assert.deepEqual(output.source, { file: 'rtl/base.sv', line: 1 })
  assert.deepEqual(included.nodes[output.node].source, { file: 'include/expr.vh', line: 2 })
  const remapped = await analyze(
    'module top(input a,b,output y);\n`line 100 "top.v" 0\nassign y=a^b;\nendmodule',
  )
  const end = remapped.endpoints[0]
  assert.deepEqual(end.source, { file: 'top.v', line: 1 })
  assert.equal(remapped.nodes[end.node].kind, 'gate')
  assert.equal(remapped.nodes[end.node].source, undefined)
})

test('bus indexing, slicing, alias fanout, constants and independent instances survive mapping', async () => {
  const r = await analyze(`module leaf(input a,b,output y); assign y=a&b; endmodule
module top(input [4:5] a, input b, output [7:6] y, output direct, output tied);
  leaf x(a[5],b,y[6]); leaf z(a[4],b,y[7]);
  assign direct=a[4]; assign tied=1'b1;
endmodule`)
  assert.equal(r.status, 'complete')
  assert.equal(r.gates, 2)
  assert.equal(r.depth, 1)
  const at = (name: string) => r.nodes[r.endpoints.find((e) => e.name === name)!.node]
  assert.equal(at('direct').name, 'a[4]')
  assert.equal(at('direct').depth, 0)
  assert.equal(at('direct').fanout, 2)
  assert.equal(at('tied').kind, 'constant')
  assert.equal(at('tied').depth, null)
  assert.equal(at('y[6]').depth, 1)
  assert.equal(at('y[7]').depth, 1)
  assert.equal(r.nodes.find((n) => n.name === 'a[5]')?.fanout, 1)
  assert.equal(r.nodes.find((n) => n.name === 'b')?.fanout, 2)
})

test('register feedback is a valid one-gate data path and clocks are fanout loads only', async () => {
  const r = await analyze(
    'module top(input clk,a, output reg q); always @(posedge clk) q<=q^a; endmodule',
  )
  assert.equal(r.status, 'complete')
  assert.equal(r.depth, 1)
  assert.equal(r.endpoints[0].kind, 'd')
  assert.equal(r.nodes.find((n) => n.name === 'clk')?.fanout, 1)
  assert.equal(r.endpoints.filter((e) => e.kind === 'd').length, 1)
})

test('an actual combinational loop is unresolved and cannot manufacture a global maximum', async () => {
  const r = await analyze('module top(input a,b, output y,z); assign y=~(y&b); assign z=a^b; endmodule')
  assert.equal(r.status, 'partial')
  assert.equal(r.depth, null)
  assert.equal(r.knownDepth, 1)
  assert.equal(r.endpoints.find((e) => e.name === 'y')?.depth, null)
  assert.match(r.warnings.join(' '), /loop/)
})

test('latches, floating dependencies and X are unresolved, not direct paths', async () => {
  for (const text of [
    'module top(input a,b, output reg y); always @* if(a)y=b; endmodule',
    'module top(input a, output y); wire floating; assign y=floating&a; endmodule',
    "module top(input a,output y); assign y=1'bx; endmodule",
  ]) {
    const r = await analyze(text)
    assert.equal(r.status, 'unavailable')
    assert.equal(r.depth, null)
    assert.equal(r.knownDepth, null)
    assert.ok(r.warnings.length)
  }
  await assert.rejects(analyze('module top(inout a, output y); assign y=a; endmodule'), /bidirectional/)
  await assert.rejects(
    analyze('module top(input [199:0] a,b,output [399:0] y);assign y=a*b;endmodule'),
    /budget/,
  )
  await assert.rejects(analyze('module top(??? endmodule'))
})

test('the PWM lab provides consistent predecessor chains; the Pulse ROM remains opaque', async () => {
  const pwm = core.find((l) => l.id === 'pwm')!.design
  const r = await analyzePaths(inputFiles(pwm, true), pwm.top)
  assert.equal(r.status, 'complete')
  assert.ok(r.depth !== null && r.depth > 1)
  const restored = JSON.parse(JSON.stringify(r))
  for (const end of r.endpoints) {
    if (end.depth === null) continue
    const ids = backtrace(restored, end.node)
    assert.equal(ids.length, end.depth + 1)
    assert.ok(['q', 'input'].includes(r.nodes[ids[0]].kind))
    ids.forEach((id, i) => assert.equal(r.nodes[id].depth, i))
  }
  const rom = await analyzePaths(inputFiles(pulseLab.design, true), pulseLab.design.top)
  assert.equal(rom.status, 'partial')
  assert.equal(rom.depth, null)
  assert.match(rom.warnings.join(' '), /\$mem/)
})
