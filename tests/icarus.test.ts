import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'

after(stopHDL)

function example(name: string) {
  return readFileSync(new URL('../public/examples/' + name, import.meta.url), 'utf8')
}

for (const name of ['clock', 'chaser', 'pwm', 'raster']) {
  test(`Icarus reproduces the ModelSim ${name} trace`, async () => {
    const files = { [name + '.v']: example(name + '.v') }
    const result = await runHDL({ files, top: 'tb' })
    assert.equal(result.ok, true, result.log)
    assert.equal(result.stage, 'run')
    assert.equal(result.diagnostics.length, 0)
    assert.ok(result.vcd)
    const actual = parseVCD(result.vcd)
    const expected = parseVCD(example(name + '.vcd'))
    assert.equal(actual.timescale, expected.timescale)
    assert.equal(actual.end, expected.end)
    // Different simulators may use different VCD identifiers or delta cycles.
    const times = new Set([...expected.times, ...actual.times])
    for (const signal of expected.signals) {
      const found = actual.signals.find((s) => s.path === signal.path)
      assert.ok(found, signal.path)
      assert.equal(found.width, signal.width)
      for (const t of times) {
        assert.equal(valueAt(found, t), valueAt(signal, t), `${signal.path} at ${t}`)
      }
    }
  })
}

test('handles headers, defines, memory files, plusargs and file output across isolated jobs', async () => {
  const files = {
    'include/width.vh': '`define WIDTH 8',
    'rom.hex': '2a\n',
    'unused.v': 'this source is deliberately omitted',
    'dut.v': '`include "width.vh"\nmodule dut(output [`WIDTH-1:0] y); assign y = `VALUE; endmodule',
    'bench.sv': `module tb;
      wire [7:0] y;
      reg [7:0] rom [0:0];
      integer fd;
      dut u(y);
      initial begin
        $readmemh("rom.hex", rom);
        fd = $fopen("result.txt", "w");
        #1;
        if ($test$plusargs("check")) $fdisplay(fd, "%d", y + rom[0]);
        $fclose(fd);
      end
    endmodule`,
  }
  const request = {
    top: 'tb',
    files,
    flags: ['-Iinclude', '-DVALUE=5'],
    sources: ['dut.v', 'bench.sv'],
    plusargs: ['+check'],
  }
  const compiled = await runHDL({ ...request, compileOnly: true })
  assert.equal(compiled.ok, true, compiled.log)
  assert.equal(compiled.stage, 'compile')
  assert.deepEqual(Object.keys(compiled.outputs), [])

  const result = await runHDL(request)
  assert.equal(result.ok, true, result.log)
  assert.equal(result.vcd, undefined)
  assert.equal(new TextDecoder().decode(result.outputs['result.txt']).trim(), '47')
  const next = await runHDL({ top: '', files: { 'other.v': 'module other; endmodule' } })
  assert.equal(next.ok, true)
  assert.deepEqual(Object.keys(next.outputs), [])
})

test('distinguishes compilation errors and warnings from runtime diagnostics', async () => {
  const compile = await runHDL({ top: 'tb', files: { 'bad.v': 'module tb;\n bad syntax;\nendmodule' } })
  assert.equal(compile.ok, false)
  assert.equal(compile.stage, 'compile')
  assert.deepEqual(compile.diagnostics[0], {
    file: 'bad.v',
    line: 2,
    severity: 'error',
    message: 'syntax error',
  })

  const warning = await runHDL({
    top: 'tb',
    files: { 'src/unit.v': "module tb;\nassign foo = 1'b1;\nendmodule" },
    flags: ['-Wall'],
  })
  assert.equal(warning.ok, true, warning.log)
  assert.equal(warning.diagnostics[0].severity, 'warning')
  assert.equal(warning.diagnostics[0].file, 'src/unit.v')

  const runtime = await runHDL({
    top: 'tb',
    files: { 'tb.sv': 'module tb;\ninitial $error("check failed");\nendmodule' },
  })
  assert.equal(runtime.ok, false)
  assert.equal(runtime.stage, 'run')
  assert.deepEqual(runtime.diagnostics[0], {
    file: 'tb.sv',
    line: 2,
    severity: 'error',
    message: 'check failed',
  })
})

test('stops runaway simulations, rejects concurrent jobs and recovers after cancellation', async () => {
  const request = { top: 'tb', files: { 'tb.v': 'module tb; reg x; always #1 x = ~x; endmodule' } }
  const timeout = await runHDL({ ...request, timeoutMs: 250 })
  assert.equal(timeout.ok, false)
  assert.equal(timeout.timedOut, true)
  assert.match(timeout.log, /timed out/i)
  const pending = runHDL(request)
  await assert.rejects(runHDL(request), /already running/)
  stopHDL()
  const recovery = runHDL({ top: 'tb', files: { 'tb.v': 'module tb; endmodule' } })
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal((await recovery).ok, true)
})

test('rejects invalid virtual paths and limits the returned log', async () => {
  await assert.rejects(runHDL({ top: '', files: { '../bad.v': '' } }), /Invalid project path/)
  const result = await runHDL({
    top: 'tb',
    files: { 'tb.v': 'module tb; initial repeat (5000) $display("abcdefghijklmnop"); endmodule' },
  })
  assert.equal(result.ok, true)
  assert.ok(result.log.length <= 65536)
  assert.match(result.log, /truncated/)
})

test('accepts custom dump filenames and non-fatal SystemVerilog notices', async () => {
  const result = await runHDL({
    top: 'tb',
    files: {
      'bench.sv': `module tb;
        logic [7:0] x, y;
        always_comb y = x[3:0];
        initial begin
          $dumpfile("capture.dat");
          $dumpvars(1, tb);
          x = 8'h21;
          #10 x = 8'h53;
        end
      endmodule`,
    },
  })
  assert.equal(result.ok, true, result.log)
  assert.ok(result.diagnostics.every((d) => d.severity === 'warning'))
  assert.ok(result.vcd)
  const y = parseVCD(result.vcd).signals.find((s) => s.name === 'y')
  assert.ok(y)
  assert.equal(valueAt(y, 10), '00000011')
})

test('reports an excessive number of output files without keeping them all', async () => {
  const result = await runHDL({
    top: 'tb',
    files: {
      'bench.sv': `module tb;
        integer fd, i;
        reg [255:0] name;
        initial for (i=0; i<130; i=i+1) begin
          $sformat(name, "data_%0d.txt", i);
          fd = $fopen(name, "w");
          $fdisplay(fd, "%0d", i);
          $fclose(fd);
        end
      endmodule`,
    },
  })
  assert.equal(result.ok, false)
  assert.match(result.log, /Output limit/)
  assert.equal(Object.keys(result.outputs).length, 128)
})
