import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { inspectBundle, compareReplay, readTrace } from '../src/review/bundle.ts'
import { runInputs } from '../src/studio/project.ts'
import { runHDL, stopHDL } from '../src/simulator/icarus.ts'

const ready = async (page: Page) =>
  expect(page.locator('.runbar')).toContainText('6/6', { timeout: 18000 })
async function change(page: Page, text: string) {
  const editor = page.locator('.cm-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('\n// ' + text)
}

test('pick a real pixel, share just its coordinates, and trace it in Icarus', async ({ page }) => {
  await page.goto('/?view=explore')
  const bay = page.getByTestId('bay')
  await expect(bay).toBeVisible()
  const sample = async () =>
    bay.evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(16, 14, 1, 1).data])
  const off = await sample()
  await page.getByTestId('beacon').click()
  await expect.poll(sample).not.toEqual(off)
  await expect(page.getByTestId('pixel-info')).toContainText('FFE')
  await bay.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  const anchor = page.getByTestId('open-scene')
  await expect(anchor).toHaveAttribute('href', './?lab=video&scene=3,1,17,15')
  const time = await page.getByTestId('pixel-info').innerText()
  await anchor.click()
  await ready(page)
  await expect(page.locator('.screen canvas')).toBeVisible()
  const now = await page.getByTitle('点击输入时间').innerText()
  expect(time).toContain(now)
  expect(now).toBe(995 + 53350 + (15 * 97 + 17) * 10 + ' ns')
  await expect(page.locator('.file-tabs [aria-pressed=true]')).toHaveText('beacon.v')
})

test('catalog filters, language, new projects and navigation fit narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/?view=library')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.keyboard.press('Control+k')
  await expect(page.locator('#find-lab')).toBeFocused()
  await page.keyboard.insertText('uart')
  await expect(page.locator('.catalog a')).toHaveCount(1)
  await page.getByRole('button', { name: /Debug challenges/ }).click()
  await expect(page.locator('.catalog a')).toHaveCount(6)
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page.getByRole('link', { name: 'New project', exact: true }).click()
  await expect(page.getByTestId('projects')).toContainText('Untitled')
  await expect(page.locator('.save-state')).toContainText('Saved locally')
  await page.getByTestId('options').click()
  await page.getByRole('link', { name: 'My projects', exact: true }).click()
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(page.locator('.catalog')).toContainText('Untitled')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('export an independently replayable report, inspect it without executing and block stale exports', async ({
  page,
}) => {
  await page.goto('/?lab=orbit')
  await ready(page)
  await page.getByTestId('options').click()
  await page.getByTestId('review').click()
  const pending = page.waitForEvent('download')
  await page.getByTestId('export-review').click()
  const data = await readFile(await (await pending).path())
  const bundle = await inspectBundle(data)
  expect(bundle.checks.filter((c) => c.passed)).toHaveLength(6)
  try {
    const sim = await runHDL(runInputs(bundle.project))
    expect(sim.ok).toBeTruthy()
    expect(compareReplay(bundle, readTrace(sim.vcd!)).matches).toBeTruthy()
  } finally {
    stopHDL()
  }
  const report = unzipSync(data)
  expect(strFromU8(report['report.html'])).toContain('波形验证报告')
  expect(strFromU8(report['report.html'])).not.toContain('<script')
  await page
    .locator('.review input[type=file]')
    .setInputFiles({ name: 'review.zip', mimeType: 'application/zip', buffer: data })
  await expect(page.getByTestId('review-ok')).toBeVisible()
  await page.keyboard.press('Escape')
  await change(page, 'no export')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: '搜索命令' }).fill('review')
  await page.keyboard.press('Enter')
  await expect(page.locator('.review')).toBeVisible()
  await expect(page.getByTestId('export-review')).toHaveCount(0)
  await page
    .locator('.review input[type=file]')
    .setInputFiles({ name: 'review.zip', mimeType: 'application/zip', buffer: data })
  await page.locator('.review-inspect button').click()
  await expect(page.locator('.empty-screen')).toBeVisible()
  await expect(page.getByTestId('projects')).toContainText('(2)')
})

test('two tabs preserve conflicting edits and keep the original project intact', async ({
  page,
  context,
}) => {
  await page.goto('/?lab=orbit')
  await ready(page)
  const original = await page.getByTestId('projects').innerText()
  const second = await context.newPage()
  await second.goto('/?view=studio')
  await ready(second)
  await change(page, 'first writer')
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await change(second, 'second writer')
  await expect(second.getByTestId('save-copy')).toBeVisible()
  // A switch must not silently discard the conflicted tab's draft.
  await second.getByTestId('projects').click()
  await second.getByTestId('lab-uart').click()
  await expect(second.getByTestId('save-copy')).toBeVisible()
  await expect(second.locator('.cm-content')).toContainText('second writer')
  await second.getByTestId('save-copy').click()
  await expect(second.locator('.save-state')).toContainText('本地已保存')
  await expect(second.getByTestId('projects')).toContainText('副本')
  await second.getByTestId('projects').click()
  await second.locator('.my-project').getByText(original.trim(), { exact: true }).first().click()
  await expect(second.locator('.cm-content')).toContainText('first writer')
  await second.getByTestId('projects').click()
  await second.locator('.my-project b').filter({ hasText: '副本' }).first().click()
  await expect(second.locator('.save-state')).toContainText('本地已保存')
  await second.reload()
  await expect(second.locator('.cm-content')).toContainText('second writer')
  await second.getByTestId('projects').click()
  await second.locator('.my-project').getByText(original.trim(), { exact: true }).first().click()
  await expect(second.locator('.cm-content')).toContainText('first writer')
  await expect(second.locator('.cm-content')).not.toContainText('second writer')
})

test('replay the SAT witness through Icarus and undo it', async ({ page }) => {
  test.setTimeout(80000)
  await page.goto('/?lab=equiv&focus=feature')
  await page.getByTestId('formal-run').click()
  await page.getByTestId('formal-replay').click({ timeout: 55000 })
  await expect(page.getByTitle('点击输入时间')).toHaveText('10 ns')
  await expect(page.locator('.runbar')).toContainText('3/4')
  await page.getByRole('button', { name: '撤销激励' }).click()
  await expect(page.locator('.runbar')).toContainText('4/4')
})
