import { test, expect } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

test('single-file build works offline including VGA and VCD import', async ({ page, context }) => {
  const requests: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url())
  })
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('dist/WaveBoard.html')).href)
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /LED 10110100/)
  await page.getByTitle('切换示例或下载文件').click()
  await page.getByRole('button', { name: /VGA 彩条/ }).click()
  await expect(page.getByText('48 × 30 帧 2/3')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles('public/examples/pwm.vcd')
  await expect(page.locator('.current')).toContainText('pwm.vcd')
  await expect(page.locator('.board')).toBeVisible()
  expect(requests).toEqual([])
})
