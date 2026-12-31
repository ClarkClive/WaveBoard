import { test } from 'node:test'
import assert from 'node:assert/strict'
import { synthesize } from '../src/synthesis/engine.ts'
import { diagramOf, origin, prepare } from '../src/synthesis/netlist.ts'
const t = (_: string, en: string) => en

test('the command only receives safe paths and simple module identifiers', () => {
  for (const path of [
    '../top.v',
    'C:/rtl.v',
    '-script.v',
    'a;echo.v',
    'dir/constructor/a.v',
    'rtl/a $.sv',
    'foo\n.v',
    'a//b.v',
    'rtl/../../file.v',
  ]) {
    assert.throws(() => prepare({ [path]: '' }, 'top', t), /filename/)
  }
  assert.throws(() => prepare({ 'top.v': '' }, 'top; proc', t), /identifier/)
  assert.throws(() => prepare({ 'defs.vh': '' }, 'top', t), /sources/)
  assert.throws(() => prepare({ 'huge.v': 'x'.repeat(2 * 1024 * 1024 + 1) }, 'top', t), /2 MiB/)
  const { script } = prepare({ 'top.vl': '', 'inc/header.vh': '', 'data.mem': '' }, 'top', t)
  assert.match(script, /read_verilog -sv -defer -Iinc top.vl;/)
  assert.doesNotMatch(script, /\.vh|\.mem/)
})

test('source jumps only resolve to loaded files', () => {
  const files = { 'rtl/core.sv': '' }
  assert.deepEqual(origin('other.v:1.2|rtl/core.sv:42.4-45.3', files), { file: 'rtl/core.sv', line: 42 })
  assert.equal(origin('foo.v:3: error', files), undefined)
})

test('real Yosys synthesis keeps hierarchy, buses, flip-flops and line references', async () => {
  const sources = {
    'defs/bus.vh': '`define W 4',
    'inc.sv':
      '`include "bus.vh"\nmodule inc(input [`W-1:0] d,output [`W-1:0] y); assign y=d+1; endmodule',
    'top.v':
      'module top(input clk,input [3:0] a,output reg [3:0] q);\n wire [3:0] sum;\n inc u(.d(a),.y(sum));\n always @(posedge clk) q<=sum;\nendmodule',
  }
  const { design, result } = await synthesize(sources, 'top', t)
  assert.equal(result.root, 'top')
  assert.equal(result.modules.length, 2)
  assert.equal(result.modules.find((m) => m.name === 'top')?.registerBits, 4)
  assert.ok(JSON.parse(result.raw).modules.inc)
  const graph = diagramOf(design, 'top', sources, t)
  const register = graph.nodes.find((n) => n.kind === 'register')
  const sub = graph.nodes.find((n) => n.target === 'inc')
  assert.deepEqual(register?.source, { file: 'top.v', line: 4 })
  assert.deepEqual(sub?.source, { file: 'top.v', line: 3 })
  assert.equal(graph.links.find((l) => l.from === sub?.id && l.to === register?.id)?.count, 4)
  assert.ok(diagramOf(design, 'inc', sources, t).nodes.some((n) => n.kind === 'constant'))
})

test('bit indexing survives constants, slices and direct port connections', async () => {
  const sources = {
    'bus.v':
      "module taps(input [7:0] d, output [3:0] a, output b); assign a = {1'b1,d[4:2]}; assign b=d[2]; endmodule",
  }
  const { design, result } = await synthesize(sources, '', t)
  assert.equal(result.root, 'taps')
  const graph = diagramOf(design, result.root, sources, t)
  assert.deepEqual(graph.links.map((l) => l.count).sort(), [1, 1, 3])
})

test('diagnostics preserve filename and line for broken RTL', async () => {
  await assert.rejects(
    synthesize({ 'broken.v': 'module broken(input a);\nassign z = a & ;\nendmodule' }, 'broken', t),
    /broken\.v:2:.*syntax error/i,
  )
})
