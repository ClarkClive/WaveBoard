import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ channel: process.env.PW_CHANNEL })

const ready = (page: Page) =>
  expect(page.getByTestId('pulse-status')).toHaveAttribute('data-state', 'ready', { timeout: 15000 })

async function openPulse(page: Page) {
  await page.goto('/?lab=pulse')
  await expect(page.getByTestId('pulse')).toBeVisible({ timeout: 15000 })
  await ready(page)
}

test('edit one pad, rerun the ROM, and seek to its real trigger edge', async ({ page }) => {
  await openPulse(page)
  const led = page.getByTestId('pulse-led')
  const kick = page.getByTestId('pulse-cell-0-1')
  await expect(led).toHaveText('0xD5')
  await page.getByTestId('pulse-step-1').click()
  await expect(led).toHaveText('0x00')
  await expect(kick).toHaveAttribute('aria-pressed', 'false')
  await kick.click()
  await expect(page.getByTestId('pulse-status')).toHaveAttribute('data-state', 'changed')
  await expect(page.getByTestId('pulse-wav')).toBeDisabled()
  await expect(page.getByTestId('pulse-play')).toBeDisabled()
  await page.getByTestId('pulse-apply').click()
  await ready(page)
  await expect(led).toHaveText('0x01')
  await page.getByTestId('pulse-seek').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByTitle('点击输入时间')).toHaveText('65 ns')
  await page.getByTestId('view-design').click()
  await page.getByTestId('open-pulse').click()
  await ready(page)
  await expect(kick).toHaveAttribute('aria-pressed', 'true')
})

test('play requires a gesture, tracks Web Audio time and stops on pause, hide or dismissal', async ({
  page,
}) => {
  // Observe native AudioContexts without substituting a fake clock or oscillator.
  await page.addInitScript(() => {
    const contexts: AudioContext[] = []
    Object.assign(window, { contexts })
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        contexts.push(this)
      }
    }
  })
  const states = () =>
    page.evaluate(() =>
      (window as typeof window & { contexts: AudioContext[] }).contexts.map((c) => c.state),
    )
  await openPulse(page)
  const play = page.getByTestId('pulse-play')
  expect(await states()).toEqual([])
  await play.click()
  await expect.poll(states).toEqual(['running'])
  await expect(page.getByTestId('pulse-step-0')).toHaveAttribute('aria-pressed', 'false')
  await play.click()
  await expect.poll(states).toEqual(['closed'])
  await play.click()
  await expect.poll(states).toEqual(['closed', 'running'])
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect.poll(states).toEqual(['closed', 'closed'])
  await expect(play).toHaveAttribute('aria-pressed', 'false')
  await play.click()
  await expect.poll(states).toEqual(['closed', 'closed', 'running'])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('pulse')).toBeHidden()
  await expect.poll(states).toEqual(['closed', 'closed', 'closed'])
})

test('narrow English layout supports presets, both halves, pitch, tempo and WAV export', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 804 })
  await page.addInitScript(() => localStorage.setItem('wb:lang', 'en'))
  await openPulse(page)
  const dialog = page.getByRole('dialog')
  await page.getByTestId('pulse-preset').selectOption('2')
  await dialog.getByRole('button', { name: 'Steps 09 – 16' }).click()
  await expect(page.getByTestId('pulse-step-0')).toBeHidden()
  await dialog.getByRole('combobox', { name: 'Pitch on step 16' }).selectOption('60')
  await page.getByTestId('pulse-apply').click()
  await ready(page)
  await expect(dialog.getByRole('combobox', { name: 'Pitch on step 16' })).toHaveValue('60')
  await page.getByTestId('pulse-bpm').press('ArrowRight')
  const download = page.waitForEvent('download')
  await page.getByTestId('pulse-wav').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('pulse-121bpm.wav')
  const bytes = await readFile(await file.path())
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
  expect(bytes.readUInt32LE(24)).toBe(44100)
  expect(bytes.length).toBe(44 + 2 * Math.round((44100 * 240) / 121))
  expect(bytes.subarray(44).some((n) => n !== 0)).toBe(true)
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('share a draft as data, recreate the 16 steps on the stock circuit, and keep audio stopped', async ({
  page,
}) => {
  await openPulse(page)
  await page.getByTestId('pulse-cell-0-1').click()
  await page.getByTestId('pulse-bpm').press('ArrowRight')
  await page.getByTestId('pulse-share').click()
  const href = await page.getByTestId('pulse-link').inputValue()
  expect(href).toMatch(/\?lab=pulse#p1=121-[0-9a-f]{64}$/)
  await page.goto(href)
  await ready(page)
  await expect(page.getByTestId('pulse-cell-0-1')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('pulse-bpm')).toHaveValue('121')
  await expect(page.getByTestId('pulse-play')).toHaveAttribute('aria-pressed', 'false')
})
