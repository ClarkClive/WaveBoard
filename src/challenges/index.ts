import { defaults, type Draft, type Sample } from '../studio/project.ts'
import { newCheck } from '../studio/verification.ts'
import { circuits, type Circuit } from './circuits.ts'

const timescale = '`timescale 1ns/1ns\n'
const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0')
function makeSample(circuit: Circuit): Sample {
  const { id, title, description, level, logic, scenarios, combinational } = circuit
  const top = 'repair_' + id
  const active = top + '.v'
  const rtl =
    timescale +
    `module ${top}(
  input wire clk,
  input wire [7:0] sw,
  input wire [3:0] key,
  output wire [7:0] led
);
  // ${description[1]}
${logic}
endmodule
`
  const count = scenarios.reduce((n, [, steps]) => n + steps.length, 0)
  const checks = []
  const lines = []
  let i = 0
  for (const [[, name], steps] of scenarios) {
    lines.push('    // ' + name)
    for (const [sw, key, expected] of steps) {
      checks.push(newCheck('tb.led', i * 10 + (combinational ? 0 : 5), '0x' + hex(expected)))
      // End just before the next falling edge, including the final stable interval.
      lines.push(
        `    sw = 8'h${hex(sw)}; key = 4'h${key.toString(16).toUpperCase()}; #${++i === count ? 9 : 10};`,
      )
    }
  }
  const bench =
    timescale +
    `// Fixed challenge fixture. Edit ${active} to repair the circuit.
module tb;
  reg clk = 0;
  reg [7:0] sw;
  reg [3:0] key;
  wire [7:0] led;
  wire [23:0] digits = {sw, 4'h0, key, led};

  ${top} dut(.clk(clk), .sw(sw), .key(key), .led(led));
  always #5 clk = ~clk;

  initial begin
    $dumpfile("challenge.vcd");
    $dumpvars(0, tb);
${lines.join('\n')}
    $finish;
  end
endmodule
`
  return {
    id,
    title,
    description,
    level,
    design: {
      ...defaults,
      top,
      active,
      name: 'Debug · ' + title[1],
      duration: count * 10 - 1,
      checks,
      stimulus: [],
      pins: {},
      files: [
        { name: active, role: 'rtl', text: rtl },
        { name: 'tb.v', role: 'tb', text: bench },
      ],
    },
  }
}
export const challenges: Sample[] = circuits.map(makeSample)
export function identifyChallenge(p: Draft): Sample | undefined {
  return challenges.find((c) => c.design.top === p.top)
}

const progressKey = (id: string) => 'wb:challenge:v1:' + id
export function challengeProgress(): string[] {
  try {
    return challenges.filter((c) => localStorage.getItem(progressKey(c.id)) === '1').map((c) => c.id)
  } catch {
    return []
  }
}
export function saveCompletion(id: string): boolean {
  if (!challenges.some((c) => c.id === id)) return false
  try {
    if (localStorage.getItem(progressKey(id)) === '1') return true
    localStorage.setItem(progressKey(id), '1')
    window.dispatchEvent(new Event('wb:challenge'))
    return true
  } catch {
    return false
  }
}
