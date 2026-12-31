import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('AXI temporal checks use the real stall data and link an injected failure to the sampled waveform', async ({
  page,
}) => {
  await page.goto('/?lab=stream&tool=properties')
  const status = page.getByTestId('property-status')
  await expect(status).toHaveText('通过', { timeout: 15000 })
  await expect(page.locator('.pr-top tbody tr')).toHaveCount(6)
  await page.getByTestId('view-stream').click()
  await page.getByTestId('stream-inject').click()
  await expect(page.getByTestId('stream-first-error')).toBeVisible({ timeout: 15000 })
  await page.getByTestId('view-properties').click()
  await expect(status).toHaveText('失败', { timeout: 15000 })
  const failures = page.locator('.pr-events tbody tr')
  await expect(failures).toHaveCount(4)
  await expect(failures.first()).toContainText('0xA102')
  await expect(failures.first()).toContainText('0xA103')
  await page.getByTestId('property-seek').click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('75 ns')
  await page.getByTestId('view-properties').click()
  await page
    .locator('.pr-samples tr')
    .filter({ hasText: 'tb.m_data' })
    .getByTitle('74 ns', { exact: true })
    .click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('74 ns')
})

test('rules can be saved, reloaded and exchanged without trusting imported results', async ({
  page,
}) => {
  await page.goto('/?lab=fifo&tool=properties')
  const panel = page.getByTestId('property-panel')
  const status = page.getByTestId('property-status')
  await expect(status).toHaveText('通过', { timeout: 15000 })
  const editor = panel.getByRole('textbox', { name: '时序规则' })
  const text =
    'clock tb.clk posedge before\ndisable tb.rst=1\nAbsent: if tb.level=7 -> 1 expect tb.ready=1'
  await editor.fill(text)
  await page.getByTestId('evaluate-properties').click()
  await expect(status).toHaveText('未覆盖')
  await panel.getByRole('button', { name: '保存', exact: true }).click()
  await editor.fill('clock tb.clk negedge before')
  await page.getByTestId('evaluate-properties').click()
  await expect(panel).toContainText('至少一条规则')
  await panel.getByRole('button', { name: '加载已存' }).click()
  await expect(editor).toHaveValue(text)
  const wait = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'JSON' }).click()
  const data = JSON.parse(await readFile(await (await wait).path(), 'utf8'))
  expect(data.report.status).toBe('uncovered')
  data.source = text.replace('tb.level=7', 'tb.level=4').replace('tb.ready=1', 'tb.ready=0')
  data.report.status = 'pass'
  await panel.locator('input[type=file]').setInputFiles({
    name: 'rules.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await expect(status).toHaveText('失败')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
})
