import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { inspectBackup, makeBackup } from '../src/backup/format.ts'
import { labs } from '../src/labs/index.ts'

const ready = { timeout: 20000 }
async function backup(page: Page) {
  await page.getByTestId('projects').click()
  await page.getByTestId('backup').click()
  await expect(page.getByTestId('backup-panel')).toBeVisible()
}
async function revisions(page: Page) {
  await page.getByTestId('options').click()
  await page.getByTestId('revisions').click()
}
async function select(page: Page, bytes: Uint8Array) {
  await page.getByTestId('backup-file').setInputFiles({
    name: 'design.wbbackup',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(bytes),
  })
}
test('migrate live edits, a named snapshot and a saved VCD to a fresh browser without auto-running', async ({
  page,
  browser,
}) => {
  test.setTimeout(70000)
  await page.goto('/?lab=orbit')
  await expect(page.locator('.runbar')).toContainText('6/6', ready)
  await page.getByTestId('runs').click()
  await page.getByTestId('golden-name').fill('original ring')
  await page.getByTestId('golden-note').fill('direction check')
  await page.getByTestId('golden-save').click()
  await expect(page.getByTestId('golden-entry')).toContainText('original ring')
  await page.keyboard.press('Escape')
  await revisions(page)
  await page.getByRole('textbox', { name: '快照名称' }).fill('first pass')
  await page.getByRole('button', { name: '保存快照', exact: true }).click()
  await expect(page.locator('.rv-target b')).toHaveText('first pass')
  await page.keyboard.press('Escape')
  await page.locator('.cm-content').press('Control+Home')
  await page.keyboard.insertText('// after the snapshot\n')
  await backup(page)
  const download = page.waitForEvent('download')
  await page.getByTestId('backup-download').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.wbbackup$/)
  const data = await readFile(await file.path())
  const verified = await inspectBackup(data)
  expect(verified.snapshots[0].title).toBe('first pass')
  expect(verified.baselines[0].metadata.name).toBe('original ring')

  const target = await browser.newContext({ viewport: { width: 390, height: 844 } })
  try {
    const desktop = await target.newPage()
    await desktop.goto(new URL('/?lab=stream', page.url()).toString())
    await expect(desktop.locator('.runbar')).toContainText('6/6', ready)
    await backup(desktop)
    await desktop.getByTestId('backup-import').click()
    await select(desktop, data)
    const preview = desktop.getByTestId('backup-preview')
    await expect(preview).toBeVisible(ready)
    await expect(preview).toContainText('first pass')
    await expect(preview).toContainText('direction check')
    expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await desktop.getByTestId('backup-restore').click()
    await expect(desktop.getByTestId('projects')).toContainText('恢复')
    await expect(desktop.locator('.cm-content')).toContainText('after the snapshot')
    await expect(desktop.locator('.empty-screen')).toBeVisible()
    await desktop.setViewportSize({ width: 1440, height: 940 })
    await desktop.reload()
    await expect(desktop.locator('.cm-content')).toContainText('after the snapshot')
    await revisions(desktop)
    await expect(desktop.locator('.rv-list')).toContainText('first pass')
    await expect(desktop.locator('.rv-diff')).toContainText('after the snapshot')
    await desktop.keyboard.press('Escape')
    await desktop.keyboard.press('Control+Enter')
    await expect(desktop.locator('.runbar')).toContainText('6/6', ready)
    await desktop.getByTestId('runs').click()
    await expect(desktop.getByTestId('golden-entry')).toContainText('direction check')
    await desktop.getByTestId('golden-compare').click()
    await expect(desktop.getByTestId('wave-compare').locator('option:checked')).toContainText(
      'original ring',
    )
    await desktop.getByTestId('projects').click()
    await expect(desktop.locator('.my-project')).toHaveCount(2)
  } finally {
    await target.close()
  }
})

test('new file selection invalidates verified data immediately and damaged payloads cannot create a project', async ({
  page,
}) => {
  const data = await makeBackup({ current: labs[0].design, snapshots: [], baselines: [] })
  const corrupt = zipSync({ ...unzipSync(data), 'current.zip': strToU8('changed') }, { level: 0 })
  await page.goto('/?lab=stream')
  await backup(page)
  await page.getByTestId('backup-import').click()
  await select(page, data)
  await expect(page.getByTestId('backup-restore')).toBeEnabled()
  await select(page, corrupt)
  await expect(page.getByTestId('backup-panel').getByRole('alert')).toContainText('完整性')
  await expect(page.getByTestId('backup-restore')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('projects').click()
  await expect(page.locator('.my-project')).toHaveCount(1)
})

test('another tab changes the inventory while backup is open, requiring refresh before export', async ({
  page,
  context,
}) => {
  await page.goto('/?lab=orbit')
  await expect(page.locator('.save-state')).toContainText('本地已保存', ready)
  await backup(page)
  const panel = page.getByTestId('backup-panel')
  const save = page.getByTestId('backup-download')
  await expect(save).toBeEnabled()

  const other = await context.newPage()
  await other.goto('/?view=studio')
  await expect(other.getByTestId('projects')).toContainText('Orbit')
  await revisions(other)
  await other.getByRole('textbox', { name: '快照名称' }).fill('new in another tab')
  await other.getByRole('button', { name: '保存快照', exact: true }).click()
  await expect(other.locator('.rv-target b')).toHaveText('new in another tab')
  await other.close()

  await save.click()
  await expect(panel.getByRole('alert')).toContainText('刷新清单')
  await panel.getByRole('button', { name: '刷新清单' }).click()
  await expect(panel).toContainText('new in another tab')
  const download = page.waitForEvent('download')
  await save.click()
  const data = await readFile(await (await download).path())
  expect((await inspectBackup(data)).snapshots[0].title).toBe('new in another tab')
})
