import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const open = '/?lab=stream&tool=trigger'
const ready = { timeout: 20000 }

test('trace trigger scans the Icarus stream, filters the timeout, exports raw ticks and opens the clip studio', async ({
  page,
}) => {
  const item = (part: string) => page.getByTestId('trigger-' + part)
  await page.goto(open)
  await expect(item('scanned')).toContainText('46', ready)
  await expect(item('filter-hit')).toContainText('4')
  await expect(item('row')).toHaveCount(5)
  await expect(item('arm')).toContainText('65 ns')
  await expect(item('stop')).toContainText('95 ns')
  await expect(item('scope')).toContainText('A102')
  await item('filter-timeout').click()
  await expect(item('row')).toHaveCount(1)
  await expect(item('arm')).toContainText('235 ns')
  await expect(item('stop')).toContainText('265 ns')
  await expect(item('late')).toContainText('275 ns')
  const waiting = page.waitForEvent('download')
  await item('json').click()
  const download = await waiting
  const report = JSON.parse(await readFile(await download.path(), 'utf8'))
  expect(report.captures).toHaveLength(5)
  expect(report.captures[3]).toEqual({
    kind: 'timeout',
    arm: 235,
    stop: 265,
    distance: 3,
    sampleA: 234,
    sampleStop: 264,
  })
  expect(report.channels.map((s: { id: string }) => s.id)).toEqual([
    'tb.clk',
    'tb.m_valid',
    'tb.m_ready',
    'tb.m_data',
  ])
  await item('clip').click()
  await expect(page.getByTestId('clip-studio')).toBeVisible(ready)
})
test('a saved trigger survives project reload and links back to the pre-edge waveform sample', async ({
  page,
}) => {
  const item = (part: string) => page.getByTestId('trigger-' + part)
  await page.goto(open)
  await expect(item('arm')).toBeVisible(ready)
  await item('window').fill('4')
  await expect(item('filter-hit')).toContainText('5')
  await item('presets').click()
  await item('name').fill('allow four cycles')
  await item('save').click()
  await expect(item('load')).toHaveText('allow four cycles')
  await item('name').fill('  allow four cycles  ')
  await expect(item('save')).toBeDisabled()
  await page.reload()
  await page.getByTestId('group-analysis').click()
  await page.getByTestId('view-trigger').click()
  await expect(item('arm')).toBeVisible(ready)
  await item('presets').click()
  await item('load').click()
  await expect(item('window')).toHaveValue('4')
  await expect(item('filter-hit')).toContainText('5')
  await item('presets').click()
  await item('delete').click()
  await item('delete-confirm').click()
  await expect(item('load')).toHaveCount(0)
  await item('sample').click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('94 ns')
})
test('narrow trigger editor handles single-stage counting and invalid values without stale results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(open)
  const item = (part: string) => page.getByTestId('trigger-' + part)
  await expect(item('scope')).toBeVisible(ready)
  await item('expand').click()
  await item('remove-b').click()
  await expect(item('filter-hit')).toContainText('11')
  await item('hold').fill('2')
  await expect(item('filter-hit')).toContainText('4')
  await item('a-0-value').fill('2')
  await expect(item('notice')).toBeVisible()
  await expect(item('json')).toHaveCount(0)
  await item('reset').click()
  await item('next').click()
  await expect(item('arm')).toContainText('115 ns')
  await expect(item('stop')).toContainText('125 ns')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('blocked data change preset distinguishes a real unstable payload from a long legal stall', async ({
  page,
}) => {
  await page.goto(open)
  const id = (k: string) => page.getByTestId(k)
  await expect(id('trigger-scanned')).toContainText('46', ready)
  await id('trigger-presets').click()
  await id('trigger-blocked-change').click()
  await expect(id('trigger-filter-hit')).toContainText('0')
  await id('view-design').click()
  await id('inject').click()
  await expect(page.locator('.runbar')).toContainText('5/6', ready)
  await id('group-analysis').click()
  await id('view-trigger').click()
  await expect(id('trigger-filter-hit')).toContainText('4', ready)
  await expect(id('trigger-arm')).toContainText('65 ns')
  await expect(id('trigger-stop')).toContainText('75 ns')
  await id('trigger-clip').click()
  await expect(page.locator('.clip-markers b')).toHaveText('Δ 10 ns')
})
