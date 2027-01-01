import { parseVCD, valueAt, type Trace } from '../../vcd.ts'
import { defaults, runInputs, type Draft } from '../../studio/project.ts'
import { newCheck, type Check } from '../../studio/verification.ts'
import {
  encode,
  isWiring,
  levels,
  mismatch,
  output,
  preview,
  transition,
  validDemo,
  witnesses,
  type Bit,
  type Counterexample,
  type Level,
  type State,
  type Wiring,
} from './model.ts'

function trials(level: Level, wiring: Wiring, demo: string) {
  if (!isWiring(level, wiring) || !validDemo(level, demo)) throw Error('Invalid crossing configuration')
  return [demo, ...witnesses(level)].map((word) => ({ word, frames: preview(level, wiring, word) }))
}
function lamps(wiring: Wiring, state: State) {
  const { down, lamp } = output(wiring, state)
  return '0000' + encode(state) + lamp + down
}

// The lesson shows the very same lines that go into the Icarus run.
export function transitionLine(level: Level, wiring: Wiring, state: State) {
  return `${(state + ':').padEnd(7)} next_state = sensor ? ${transition(level, wiring, state, 1)} : ${transition(level, wiring, state, 0)};`
}
export function gateLine(level: Level, wiring: Wiring) {
  const terms = level.states.filter((s) => output(wiring, s).down).map((s) => '(state == ' + s + ')')
  return `assign gate_down = ${terms.join(' || ') || "1'b0"};`
}

export function crossingDraft(level: Level, wiring: Wiring, demo: string): Draft {
  const runs = trials(level, wiring, demo)
  const rtl = `\`timescale 1ns/1ns
// Firefly Crossing · synchronous, active-high reset.
// One beat samples the sensor and updates the two state bits.
module crossing(
  input wire clk, rst, sensor,
  output reg [1:0] state,
  output wire gate_down, lamp,
  output wire [7:0] led
);
${level.states.map((s) => '  localparam [1:0] ' + s + " = 2'b" + encode(s) + ';').join('\n')}
  reg [1:0] next_state;

  always @* begin
    case (state)
      // Sensor 1 selects the train branch, 0 selects clear.
${level.states.map((s) => '      ' + transitionLine(level, wiring, s)).join('\n')}
      default: next_state = OPEN;
    endcase
  end

  always @(posedge clk) begin
    if (rst) state <= OPEN;
    else     state <= next_state;
  end

  // Moore outputs depend only on the stored state.
  ${gateLine(level, wiring)}
  assign lamp = (state != OPEN);
  assign led = {4'b0000, state, lamp, gate_down};
endmodule
`
  const steps: string[] = []
  const checks: Check[] = []
  let time = 0
  const add = (rst: Bit, sensor: Bit, state: State) => {
    const edge = time + 5
    steps.push(`    beat(${rst}, ${sensor}); // ${edge} ns, expected ${state}`)
    checks.push(newCheck('tb.led', edge, '0b' + lamps({}, state)))
    time += 10
  }
  for (const [idx, run] of runs.entries()) {
    steps.push('', '    // ' + (idx === 0 ? 'Your trip' : 'Transition ' + idx) + ' · ' + run.word)
    add(1, 0, 'OPEN')
    let state: State = 'OPEN'
    for (const frame of run.frames) {
      state = transition(level, {}, state, frame.sensor)
      add(0, frame.sensor, state)
    }
  }
  const tb = `\`timescale 1ns/1ns
module tb;
  reg clk = 0;
  reg rst, sensor;
  wire [1:0] state;
  wire gate_down, lamp;
  wire [7:0] led;
  crossing dut(
    .clk(clk), .rst(rst), .sensor(sensor),
    .state(state), .gate_down(gate_down), .lamp(lamp), .led(led)
  );

  always #5 clk = ~clk;
  task beat;
    input reset, train;
    begin
      rst = reset;
      sensor = train;
      #10;
    end
  endtask

  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    // Arguments are reset, sensor. Inputs settle 5 ns before the edge.
${steps.join('\n')}
    $finish;
  end
endmodule
`
  return {
    ...defaults,
    name: 'Firefly Crossing · ' + (levels.indexOf(level) + 1),
    top: 'crossing',
    active: 'crossing.v',
    duration: time,
    clockSignal: 'clk',
    files: [
      { name: 'crossing.v', role: 'rtl', text: rtl },
      { name: 'tb.v', role: 'tb', text: tb },
    ],
    checks,
  }
}

// A preview alone cannot clear a level. Reject partial recordings, wrong pins,
// unknown values, unexpected transitions or any disagreement with the preview.
// Compare the verified trace to the puzzle rule separately from that cross-check.
export function readCrossing(level: Level, wiring: Wiring, demo: string, trace: Trace) {
  const runs = trials(level, wiring, demo)
  const duration = runs.reduce((n, r) => n + r.frames.length + 1, 0) * 10
  if (trace.timescale !== '1ns' || trace.end !== duration) throw Error('Unexpected recording duration')
  const wires = new Map(trace.signals.map((s) => [s.id, s]))
  const pin = (name: string, at: number, expected: string) => {
    const s = wires.get('tb.' + name)
    if (!s || s.width !== expected.length || valueAt(s, at) !== expected)
      throw Error(`Unexpected ${name} at ${at} ns`)
  }
  let time = 0
  let prev: State | undefined
  function tick(sensor: Bit, rst: Bit, next: State) {
    for (let dt = 0; dt < 10; dt++) {
      const at = time + dt
      pin('clk', at, dt < 5 ? '0' : '1')
      pin('rst', at, String(rst))
      pin('sensor', at, String(sensor))
      const state = dt < 5 ? prev : next
      if (state) {
        const { down, lamp } = output(wiring, state)
        pin('state', at, encode(state))
        pin('gate_down', at, String(down))
        pin('lamp', at, String(lamp))
        pin('led', at, lamps(wiring, state))
      }
    }
    prev = next
    time += 10
  }
  let first: Counterexample | undefined
  for (const run of runs) {
    tick(0, 1, 'OPEN')
    let divergent = false
    for (const [i, frame] of run.frames.entries()) {
      tick(frame.sensor, 0, frame.state)
      if (divergent) continue
      const error = mismatch(level, frame, run.word.slice(0, i + 1))
      if (error) {
        divergent = true
        if (!first || error.inputs.length < first.inputs.length) first = error
      }
    }
  }
  return first
}

export async function verifyCrossing(level: Level, wiring: Wiring, demo: string, signal?: AbortSignal) {
  const draft = crossingDraft(level, wiring, demo)
  const { runHDL, stopHDL } = await import('../../simulator/icarus.ts')
  signal?.throwIfAborted()
  signal?.addEventListener('abort', stopHDL, { once: true })
  try {
    const result = await runHDL(runInputs(draft))
    signal?.throwIfAborted()
    if (!result.ok || !result.vcd) throw Error(result.log || 'Simulation unavailable')
    return { draft, first: readCrossing(level, wiring, demo, parseVCD(result.vcd)) }
  } finally {
    signal?.removeEventListener('abort', stopHDL)
  }
}
