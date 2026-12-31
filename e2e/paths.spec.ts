import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { PathReport } from '../src/paths/engine.ts'

async function analyze(page: Page) {
  await page.goto('/?lab=pwm&tool=paths')
  await expect(page.getByTestId('paths')).toBeVisible()
  await expect(page.getByTestId('paths-result')).toHaveCount(0)
  await page.getByTestId('run-paths').click()
  await expect(page.getByTestId('paths-result')).toHaveAttribute('data-state', 'complete', {
    timeout: 65000,
  })
}

test('map PWM, inspect generic gates and fanout, download results, then jump to RTL', async ({
  page,
}) => {
  test.setTimeout(85000)
  await analyze(page)
  const table = page.getByTestId('paths-table')
  const download = page.waitForEvent('download')
  await page.getByTestId('download-paths').click()
  const file = await download
  const result: PathReport = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(result.top).toBe('pwm8')
  expect(result.depth).toBeGreaterThan(1)
  await expect(page.getByTestId('paths-depth')).toHaveText(String(result.depth))
  await page.getByTestId('paths-fanout').click()
  await page.getByTestId('paths-search').fill('clk')
  await expect(table.locator('tbody')).toContainText('clk')
  await page.getByTestId('paths-endpoints').click()
  await page.getByTestId('paths-search').fill('led[0]')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await table.locator('tbody button').click()
  await expect(page.getByTestId('paths-graph')).toBeVisible()
  await page.getByTestId('paths-next').click()
  await expect(page.getByTestId('paths-source')).toContainText('pwm8.v:')
  await page.getByTestId('paths-source').click()
  await expect(page.getByTestId('view-design')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cm-content')).toContainText('module pwm8')
})

test('the path diagram and table scroll locally on narrow screens', async ({ page }) => {
  test.setTimeout(85000)
  await page.setViewportSize({ width: 390, height: 844 })
  await analyze(page)
  await page.getByTestId('paths-next').click()
  await page.getByTestId('paths-fanout').click()
  await expect(page.getByTestId('paths-table')).toBeVisible()
  expect(await page.getByTestId('paths').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
