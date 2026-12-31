import { view } from './navigate.ts'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('stream beat selection, real faulty RTL, pre-edge diagnosis and one-click repair', async ({
  page,
}) => {
  test.setTimeout(65000)
  await page.goto('/?lab=stream&focus=feature')
  const status = page.getByTestId('stream-status')
  const ledger = page.getByTestId('stream-panel')
  const row = page.getByTestId('stream-tx-2')
  await expect(status).toHaveAttribute('data-status', 'pass', { timeout: 20000 })
  await expect(ledger).toContainText('54.55%')
  await expect(ledger).toContainText('2.875')
  await expect(ledger.locator('tbody tr')).toHaveCount(24)
  await row.getByRole('button').first().click()
  await expect(page.getByTestId('stream-inspector')).toContainText('0xA102')
  await page.getByTestId('stream-output').click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('94 ns')
  await view(page, 'stream')
  await page.getByTestId('stream-inject').click()
  await expect(status).toHaveAttribute('data-status', 'fail', { timeout: 15000 })
  await expect(row).toHaveAttribute('data-error', 'true')
  await expect(row).toContainText('0xA102')
  await expect(row).toContainText('0xA103')
  const downloaded = page.waitForEvent('download')
  await page.getByTestId('stream-csv').click()
  const csv = await readFile(await (await downloaded).path(), 'utf8')
  expect(csv.trim().split(/\r?\n/)).toHaveLength(25)
  expect(csv).toContain('2,1,2,45,44,0xA102,0,1,7,95,94,0xA103,0,,0,1,1ns,fail')
  await page.getByTestId('stream-first-error').click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('74 ns')
  await view(page, 'stream')
  await page.getByTestId('stream-repair').click()
  await expect(status).toHaveAttribute('data-status', 'pass', { timeout: 15000 })
  await expect(page.getByTestId('stream-first-error')).toHaveCount(0)
  await expect(row).toHaveAttribute('data-error', 'false')
})

test('stream timeline and ledger scroll independently on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lab=stream&focus=feature')
  await expect(page.getByTestId('stream-status')).toHaveAttribute('data-status', 'pass', {
    timeout: 20000,
  })
  const panel = page.getByTestId('stream-panel')
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  expect(await page.getByTestId('stream-timing').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  )
  await panel.getByRole('button', { name: 'TLAST', exact: true }).click()
  await expect(panel.locator('tbody tr')).toHaveCount(4)
  await expect(page.getByTestId('stream-tx-23')).toBeVisible()
})
