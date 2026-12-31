import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'
import { labs } from '../src/labs/index.ts'
import { defaults, runInputs } from '../src/studio/project.ts'
import { parseVCD, valueAt } from '../src/vcd.ts'

test('documented demo links cover the actual lab catalog in both languages', () => {
  for (const file of ['README.md', 'docs/README.en.md', 'docs/labs.md']) {
    const text = readFileSync(file, 'utf8')
    const ids = [...text.matchAll(/\?lab=([a-z0-9_-]+)/g)].map((match) => match[1])
    assert.deepEqual(new Set(ids), new Set(labs.map((l) => l.id)), file)
  }
})

test('the quick-start HDL and timeline from the handbook produce the documented values', async () => {
  const text = readFileSync('docs/workflow.md', 'utf8')
  const files = [...text.matchAll(/`{3}verilog\s+([\s\S]*?)`{3}/g)].map(([, code]) => code)
  assert.equal(files.length, 2)
  try {
    const result = await runHDL(
      runInputs({
        ...defaults,
        files: [
          { name: 'top.v', text: files[0], role: 'rtl' },
          { name: 'tb.v', text: files[1], role: 'tb' },
        ],
        stimulus: [
          { time: 0, port: 'sw', value: 0x3c },
          { time: 12, port: 'key', value: 1 },
          { time: 22, port: 'sw', value: 0xa5 },
          { time: 32, port: 'key', value: 0 },
        ],
      }),
    )
    assert.ok(result.ok, result.log)
    const led = parseVCD(result.vcd!).signals.find((s) => s.id === 'tb.led')!
    assert.deepEqual(
      [5, 25, 35].map((t) => parseInt(valueAt(led, t), 2)),
      [0x3c, 0x3c, 0xa5],
    )
  } finally {
    stopHDL()
  }
})
