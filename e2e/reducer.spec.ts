import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
const panel = (page: Page) => page.getByTestId('reducer-panel')
const ready = { timeout: 15000 }
const results = (page: Page) => page.getByTestId('reduction-status')

test('reduce an actual stream hold violation, inspect the one-deletion trial and open the ZIP candidate', async ({
  page,
}) => {
  await page.goto('/?lab=stream')
  await page.getByTestId('view-reducer').click()
  await page.getByTestId('reducer-inject').click(ready)
  await expect(page.getByTestId('reduce-run')).toBeEnabled(ready)
  await expect(panel(page)).toContainText('0xA102 / 0')
  await page.getByTestId('reduce-run').click()
  await expect(results(page)).toHaveText('已验证 1-minimal', ready)
  await expect(panel(page).locator('.rd-table').first().locator('tbody tr')).toHaveCount(5)
  await expect(panel(page).locator('.rd-kept')).toHaveCount(1)
  await expect(panel(page).locator('.rd-kept td').first()).toHaveText('4')
  await panel(page).locator('.rd-kept button').click()
  await expect(panel(page).locator('.rd-kept')).toHaveCount(0)
  await panel(page).getByRole('button', { name: '返回结果' }).click()
  const download = page.waitForEvent('download')
  await page.getByTestId('reduction-zip').click()
  const zip = unzipSync(await readFile(await (await download).path()))
  const report = JSON.parse(strFromU8(zip['reduction.json']))
  expect(report.kept).toEqual([4])
  expect(report.target.time).toBe(75)
  expect(strFromU8(zip['tb.v'])).toMatch(/^ +4: m_ready = 0;/m)
  await page.getByTestId('open-reduction').click()
  await expect(page.locator('.empty-screen')).toBeVisible()
  await page.locator('.file-tabs').getByRole('button', { name: 'tb.v', exact: true }).click()
  await page.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await expect(page.locator('.cm-content')).toContainText('4: m_ready = 0;')
})

test('orbit uses a failed waveform check, distinguishes a capped search and then finds a single event', async ({
  page,
}) => {
  await page.goto('/?lab=orbit')
  await expect(page.locator('.board')).toBeVisible(ready)
  await page.keyboard.press('Home')
  await expect(page.getByTitle('点击输入时间')).toHaveText('0 ns')
  await page.getByRole('button', { name: 'SW0', exact: true }).click()
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /SW 00110100/, ready)
  await page.getByTestId('view-reducer').click()
  await expect(panel(page).getByRole('combobox')).toHaveValue('0')
  const budget = panel(page).getByRole('spinbutton', { name: '试验上限' })
  await budget.fill('2')
  await page.getByTestId('reduce-run').click()
  await expect(results(page)).toHaveText('预算用尽', ready)
  await budget.fill('64')
  await page.getByTestId('reduce-run').click()
  await expect(results(page)).toHaveText('已验证 1-minimal', ready)
  await expect(panel(page).locator('.rd-kept')).toContainText('SW = 0x34')
  await expect(panel(page)).toContainText('结果不同')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
})
