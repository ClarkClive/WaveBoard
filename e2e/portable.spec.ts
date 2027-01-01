import { view } from './navigate.ts'
import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'

test.use({ serviceWorkers: 'block', channel: process.env.PW_CHANNEL })

test('portable ZIP serves simulation and synthesis on loopback without an internet connection', async ({
  page,
  context,
}, info) => {
  test.setTimeout(100000)
  const dir = info.outputPath('WaveBoard Studio')
  const files = unzipSync(await readFile('dist/WaveBoard-Studio.zip'))
  const names = Object.keys(files)
  expect(names.some((name) => /\.(zip|gz|map)$/i.test(name))).toBe(false)
  expect(strFromU8(files['README.md'])).toContain('https://clarkclive.github.io/WaveBoard/third-party/')
  expect(files['app/THIRD-PARTY.txt'].length).toBeGreaterThan(1000)
  for (const name of names) {
    expect(name.split('/').every((segment) => /^[a-z0-9_][a-z0-9_.-]*$/i.test(segment))).toBe(true)
    const path = join(dir, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, files[name])
  }
  await writeFile(join(dir, 'app/assets/unlisted.js'), 'private')
  const server = spawn(process.execPath, ['start.mjs', '0'], {
    cwd: dir,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  server.stdout.on('data', (text) => {
    output += text
  })
  server.stderr.on('data', (text) => {
    output += text
  })
  try {
    await expect.poll(() => output, { timeout: 10000 }).toMatch(/http:\/\/127\.0\.0\.1:\d+\//)
    const base = output.match(/http:\/\/127\.0\.0\.1:\d+\//)![0]
    const blocked: string[] = []
    const failures: string[] = []
    await context.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith(base)) return route.continue()
      blocked.push(url)
      return route.abort()
    })
    page.on('pageerror', (e) => failures.push(e.message))
    for (const path of ['start.mjs', 'files.json', 'assets/unlisted.js', 'assets/%2e%2e%2fstart.mjs']) {
      expect((await page.request.get(base + path)).status()).toBe(404)
    }
    expect((await page.request.post(base)).status()).toBe(405)
    expect((await page.request.get(base + 'third-party/')).status()).toBe(200)
    expect((await page.request.get(base + 'examples/clock.vcd')).status()).toBe(200)
    const wasm = names.find((name) => name.endsWith('.wasm'))!
    expect((await page.request.head(base + wasm.slice(4))).headers()['content-type']).toBe(
      'application/wasm',
    )
    await page.goto(base)
    await expect(page.getByTestId('offline-licenses')).toBeVisible()
    await expect(page.locator('a[download]')).toHaveCount(0)
    await page.getByTestId('quick-guide').click()
    await expect(page.getByTestId('first-guide')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.goto(base + '?lab=orbit')
    await expect(page.locator('meta[name="waveboard-portable"]')).toHaveCount(1)
    await expect(page.locator('.board')).toBeVisible({ timeout: 25000 })
    await expect(page.locator('.runbar')).toContainText('6/6')
    await view(page, 'synthesis')
    await page.getByTestId('synthesize').click()
    await expect(page.getByTestId('schematic')).toBeVisible({ timeout: 60000 })
    const download = page.waitForEvent('download')
    await page.getByTestId('netlist-download').click()
    const netlist = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    expect(netlist.modules.orbit.ports.led.bits).toHaveLength(8)
    expect(Object.keys(netlist.modules.orbit.cells).length).toBeGreaterThan(3)
    await page.goto(base + '?lab=pulse')
    await expect(page.getByTestId('pulse-status')).toHaveAttribute('data-state', 'ready', {
      timeout: 20000,
    })
    await page.getByTestId('pulse-share').click()
    const link = await page.getByTestId('pulse-link').inputValue()
    expect(link.startsWith('https://clarkclive.github.io/WaveBoard/?lab=pulse#p1=')).toBe(true)
    expect(blocked).toEqual([])
    expect(failures).toEqual([])
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
  }
})
