// Release step. Download source archives only, without unpacking or executing them.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { artifacts, target, writeNotices } from './notices.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
async function stage({ name, url, sha256: expected }) {
  const path = join(target, name)
  if (existsSync(path) && sha256(readFileSync(path)) === expected) return
  let bytes
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60_000) })
      if (!response.ok) throw Error(`HTTP ${response.status} for ${url}`)
      bytes = new Uint8Array(await response.arrayBuffer())
      break
    } catch (err) {
      if (attempt === 3) throw err
      await wait(1000 * attempt)
    }
  }
  if (sha256(bytes) !== expected) throw Error('Source checksum mismatch. Review upstream: ' + url)
  writeFileSync(path, bytes)
  console.log('Verified ' + name)
}

if (!existsSync('dist/index.html')) throw Error('Build WaveBoard before collecting release sources.')
mkdirSync(target, { recursive: true })
for (let i = 0; i < artifacts.length; i += 3) await Promise.all(artifacts.slice(i, i + 3).map(stage))
const manifest = artifacts.map(({ name, sha256 }) => `${sha256}  ${name}`)

// Only include the tracked, built revision in the official release workflow.
// Never add local project data, browser storage, credentials or untracked files.
let revision = ''
if (process.env.GITHUB_ACTIONS === 'true') {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const name = 'WaveBoard-source.tar.gz'
  const archive = join(target, name)
  execFileSync('git', [
    'archive',
    '--format=tar.gz',
    '--prefix=WaveBoard/',
    '--output=' + archive,
    revision,
    '--',
    'LICENSE',
    'README.md',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    '.github',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'playwright.config.ts',
    'index.html',
    'viewer.html',
    'scripts',
    'src',
    'tests',
    'e2e',
    'public',
    'docs',
  ])
  manifest.push(sha256(readFileSync(archive)) + '  ' + name)
}
writeFileSync(join(target, 'SHA256SUMS.txt'), manifest.join('\n') + '\n')
writeNotices(true, revision)
