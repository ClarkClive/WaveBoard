import { defaults, runInputs, type Draft } from '../../studio/project.ts'
import { newCheck, type Check } from '../../studio/verification.ts'
import { parseVCD, valueAt, type Trace } from '../../vcd.ts'
import { levels, simulate, matches, type Level, type Schedule } from './model.ts'

const qNames = (level: Level) => Array.from({ length: level.stages }, (_, index) => 'q' + (index + 1))

// Generate the actual number of stations. A separate assignment for each
// flip-flop keeps the simultaneous nonblocking updates visible to beginners.
export function courierDraft(level: Level, plan: Schedule): Draft {
  const frames = simulate(level, plan)
  const names = qNames(level)
  const width = level.stages
  const bus = '[' + (width - 1) + ':0]'
  const ports = names.join(', ')
  const digits = ['d', 'en', 'rst', ...names]
  while (digits.length < 6) digits.push("1'b0")
  const rtl = `\`timescale 1ns/1ns
module courier(
  input wire clk, rst, en, d,
  output reg ${ports},
  output wire ${bus} stations,
  output wire [7:0] led,
  output wire [23:0] digits
);
  // Each register reads the previous value of its neighbour.
  always @(posedge clk) begin
    if (rst) begin
${names.map((q) => '      ' + q + " <= 1'b0;").join('\n')}
    end else if (en) begin
${names.map((q, i) => '      ' + q + ' <= ' + (i ? names[i - 1] : 'd') + ';').join('\n')}
    end
    // With en low and rst low, all stations keep their parcels.
  end

  // Read stations left to right. The last station drives LED0.
  assign stations = {${ports}};
  assign led = {${8 - width}'b0, stations};
  assign digits = {${digits.map((x) => "3'b000, " + x).join(', ')}};
endmodule
`
  const late = level.lanes.includes('late')
  const bench = `\`timescale 1ns/1ns
module tb;
  reg clk = 0, rst = 1, en = 0, d = 0;
  wire ${ports};
  wire ${bus} stations;
  wire [7:0] led;
  wire [23:0] digits;
  courier dut(
    .clk(clk), .rst(rst), .en(en), .d(d),
    ${names.map((q) => '.' + q + '(' + q + ')').join(', ')},
    .stations(stations), .led(led), .digits(digits)
  );
  always #5 clk = ~clk;

  // Settle inputs 5 ns before the rising edge.
  task beat;
    input parcel, enable, clear${late ? ', late_parcel' : ''};
    begin
      d = parcel;
      en = enable;
      rst = clear;
      ${late ? '#7 d = late_parcel; // Arrives 2 ns after the edge.\n      #3;' : '#10;'}
    end
  endtask

  initial begin
    $dumpfile("trace.vcd");
    $dumpvars(0, tb);
    #10; // Reset at 5 ns, first delivery at 15 ns.
    //   D  EN RST${late ? '  LATE' : ''}
${frames.map((f, i) => '    beat(' + [f.data, +f.enable, +f.reset, ...(late ? [f.late] : [])].join(', ') + '); // ' + (i + 1) + ' @ ' + f.edge + ' ns').join('\n')}
    $finish;
  end
endmodule
`
  const checks: Check[] = frames.flatMap((f, i) => [
    newCheck('tb.q' + width, f.edge, level.target[i]),
    { kind: 'stable', signal: 'tb.stations', at: f.edge, until: f.edge + 4, expected: '' } as Check,
  ])
  if (level.final) checks.push(newCheck('tb.stations', frames.at(-1)!.edge, '0b' + level.final))
  return {
    ...defaults,
    name: 'Clock Courier · ' + (levels.indexOf(level) + 1),
    top: 'courier',
    active: 'courier.v',
    duration: (frames.length + 1) * 10,
    clockSignal: 'clk',
    checks,
    files: [
      { name: 'courier.v', role: 'rtl', text: rtl },
      { name: 'tb.v', role: 'tb', text: bench },
    ],
  }
}

// The animation is a preview. A delivery is accepted only if the independently
// simulated VCD contains every expected pin and matches the whole schedule.
export function checkRecording(level: Level, plan: Schedule, trace: Trace) {
  const expected = simulate(level, plan)
  if (trace.timescale !== '1ns' || trace.end !== (expected.length + 1) * 10)
    throw Error('Unexpected trace duration or timescale')
  const signals = new Map(trace.signals.map((s) => [s.id, s]))
  function read(name: string, time: number, value: string) {
    const pin = signals.get('tb.' + name)
    if (!pin || valueAt(pin, time) !== value)
      throw Error('VCD mismatch · ' + name + ' @ ' + time + ' ns')
    return valueAt(pin, time)
  }
  const names = qNames(level)
  for (let t = 0; t < 10; t++) {
    read('clk', t, t < 5 ? '0' : '1')
    read('rst', t, '1')
    read('en', t, '0')
    read('d', t, '0')
    if (t >= 5) read('stations', t, '0'.repeat(level.stages))
  }
  const frames = expected.map((f) => {
    let after = '',
      output = ''
    for (let t = f.edge - 5; t < f.edge + 5; t++) {
      const state = t < f.edge ? f.before : f.after
      read('clk', t, t < f.edge ? '0' : '1')
      const d = read('d', t, t < f.edge + 2 ? f.data : f.late)
      const rst = read('rst', t, f.reset ? '1' : '0')
      const en = read('en', t, f.enable ? '1' : '0')
      const actual = read('stations', t, state)
      const pins = names.map((name, i) => read(name, t, state[i]))
      read('led', t, state.padStart(8, '0'))
      const digits = (d + en + rst + state).padEnd(6, '0')
      read('digits', t, [...digits].map((bit) => '000' + bit).join(''))
      if (t === f.edge) {
        after = actual
        output = pins.at(-1)!
      }
    }
    return { ...f, after, output }
  })
  return { ...matches(level, frames), frames }
}

export async function verifyCourier(level: Level, plan: Schedule, signal?: AbortSignal) {
  const draft = courierDraft(level, plan)
  const { runHDL, stopHDL } = await import('../../simulator/icarus.ts')
  signal?.throwIfAborted()
  signal?.addEventListener('abort', stopHDL, { once: true })
  try {
    const result = await runHDL(runInputs(draft))
    signal?.throwIfAborted()
    if (!result.ok || !result.vcd) throw Error(result.log || 'Icarus did not return a trace')
    return { ...checkRecording(level, plan, parseVCD(result.vcd)), draft }
  } finally {
    signal?.removeEventListener('abort', stopHDL)
  }
}
