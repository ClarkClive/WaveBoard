import { mkdir, open, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { MAX_ARCHIVE_BYTES, archive, unpack } from '../src/studio/project.ts'
import { defaults } from '../src/regression/contract.ts'
import { runCampaign, summary } from '../src/regression/engine.ts'
import { meterDesign } from '../src/regression/example.ts'
import { replay } from '../src/regression/history.ts'

const help = `WaveBoard regression · Icarus Verilog
node --experimental-strip-types scripts/regress.ts demo [--fixed] [options]
node --experimental-strip-types scripts/regress.ts project.zip [options]

  --first 1        First positive seed
  --count 16       Contiguous seeds, 1..64
  --cycles 96      Cycles per seed, 1..10000
  --timeout 5000   Compile and run budget per seed in ms, 500..10000
  --out path       New directory for report.json and first failure ZIP
  --json           Print JSON instead of the summary

Exit codes: 0 all passed, 1 self-check failures, 2 incomplete or invalid run.`

async function read(path: string) {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    if (size > MAX_ARCHIVE_BYTES) throw Error('ZIP > 4 MiB')
    const bytes = Buffer.alloc(size)
    let at = 0
    while (at < size) {
      const { bytesRead } = await file.read(bytes, at, size - at, at)
      if (!bytesRead) throw Error('Incomplete ZIP')
      at += bytesRead
    }
    return unpack(bytes)
  } finally {
    await file.close()
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      first: { type: 'string' },
      count: { type: 'string' },
      cycles: { type: 'string' },
      timeout: { type: 'string' },
      fixed: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      out: { type: 'string' },
    },
  })
  if (values.help) {
    console.log(help)
    return 0
  }
  if (positionals.length !== 1) throw Error(help)
  const demo = positionals[0] === 'demo'
  if (values.fixed && !demo) throw Error('--fixed is only valid for the built-in demo')
  const draft = demo ? meterDesign(values.fixed) : await read(positionals[0])
  const config = {
    first: Number(values.first ?? defaults.first),
    count: Number(values.count ?? defaults.count),
    cycles: Number(values.cycles ?? defaults.cycles),
    timeoutMs: Number(values.timeout ?? defaults.timeoutMs),
  }
  const stop = new AbortController()
  const interrupt = () => stop.abort()
  process.once('SIGINT', interrupt)
  try {
    const report = await runCampaign(draft, config, {
      mode: demo ? (values.fixed ? 'fixed' : 'original') : 'project',
      signal: stop.signal,
    })
    const json = JSON.stringify(report, null, 2)
    const { first, pass, fail, other, pending, allPassed } = summary(report)
    if (values.json) console.log(json)
    else {
      for (const row of report.rows) console.log(row.seed, row.status, row.detail)
      console.log(
        report.status,
        '·',
        pass,
        'pass ·',
        fail,
        'fail ·',
        other,
        'unresolved ·',
        pending,
        'unfinished',
      )
      if (report.reason) console.error(report.reason)
    }
    if (values.out !== undefined) {
      await mkdir(values.out)
      await writeFile(join(values.out, 'report.json'), json + '\n', { flag: 'wx' })
      if (first) {
        const copy = replay({ source: archive(draft), report }, first.seed)
        await writeFile(join(values.out, 'seed-' + first.seed + '.zip'), archive(copy), { flag: 'wx' })
      }
    }
    return allPassed ? 0 : report.status === 'complete' && fail && !other ? 1 : 2
  } finally {
    process.removeListener('SIGINT', interrupt)
  }
}
main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : String(e))
    process.exitCode = 2
  })
