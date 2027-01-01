import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { parseVCD, valueAt } from '../src/vcd.ts'

test('publish a selected interval as editable SVG, high-resolution PNG and a replayable trace', async ({
  page,
}) => {
  await page.goto('/?lab=stream')
  await expect(page.locator('.runbar')).toContainText('6/6', { timeout: 20000 })
  await page.getByTestId('view-wave').click()
  await page.getByTestId('open-clip').click()
  const clip = page.getByTestId('clip-studio')
  const from = clip.getByTestId('clip-from')
  await from.fill('65')
  await clip.getByTestId('clip-to').fill('95')
  await clip.getByTestId('clip-title').fill('AXI <hold> & replay')
  await clip.getByTestId('clip-note').fill('Stable across stalls')
  const nudge = clip.getByTestId('clip-fine')
  await nudge.press('End')
  await nudge.press('Home')
  await clip.getByTestId('clip-marker-B').click()
  await nudge.press('End')
  await expect(clip.locator('.clip-markers b')).toHaveText('Δ 30 ns')
  const take = async (format: string) => {
    const download = page.waitForEvent('download')
    await clip.getByTestId('clip-' + format).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('waveboard-65-95ns.' + format)
    return readFile(await file.path())
  }
  const svg = (await take('svg')).toString()
  expect(svg).toContain('AXI &lt;hold&gt; &amp; replay')
  expect(svg).toContain('Stable across stalls')
  expect(svg).toContain('Δ 30 ns')
  const png = await take('png')
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  expect(png.readUInt32BE(16)).toBe(2520)
  await clip.getByTestId('clip-channels').click()
  const channels = clip.locator('.clip-channels button')
  await channels.filter({ hasText: 's_data' }).first().click()
  const vcd = parseVCD((await take('vcd')).toString())
  expect(vcd.end).toBe(30)
  expect(vcd.signals.some((s) => s.name === 's_data')).toBeFalsy()
  expect(
    parseInt(
      valueAt(
        vcd.signals.find((s) => s.name === 'm_data')!,
        0,
      ),
      2,
    ),
  ).toBe(0xa102)
  await from.fill('95')
  await expect(clip.getByTestId('clip-svg')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(clip).toHaveCount(0)
})

test('an export is usable on a narrow screen without spilling beyond the dialog', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/?lab=stream&tool=wave')
  await page.getByTestId('open-clip').click()
  const panel = page.getByTestId('clip-studio')
  await panel.getByTestId('clip-channels').click()
  await expect(panel.getByTestId('clip-svg')).toBeEnabled()
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})
