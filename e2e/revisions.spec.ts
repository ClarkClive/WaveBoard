import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unpack } from '../src/studio/project.ts'

const dialog = (page: Page) => page.locator('.revisions')
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true })
async function open(page: Page) {
  await page.getByTestId('options').click()
  await page.getByTestId('revisions').click()
  await expect(dialog(page)).toBeVisible()
}
async function save(page: Page, name: string) {
  await dialog(page).getByRole('textbox', { name: '快照名称' }).fill(name)
  await button(page, '保存快照').click()
  await expect(dialog(page).locator('.rv-target b')).toHaveText(name)
  await expect(dialog(page)).toContainText('两个版本一致')
}
async function edit(page: Page, text: string) {
  const editor = page.locator('.cm-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('\n// ' + text)
  await expect(editor).toContainText(text)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?lab=orbit')
  await expect(page.locator('.board')).toBeVisible({ timeout: 15000 })
  await open(page)
  await expect(dialog(page)).toContainText('还没有快照')
})

test('compare two named snapshots independently from current edits and restore a separate idle project', async ({
  page,
}) => {
  await save(page, 'Baseline')
  await page.keyboard.press('Escape')
  await edit(page, 'CHANGE ONE')
  await open(page)
  await expect(dialog(page).locator('.rv-line.add code')).toContainText(['CHANGE ONE'])
  await save(page, 'Second')
  await page.keyboard.press('Escape')
  await edit(page, 'CHANGE TWO')
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await page.reload()
  await expect(page.locator('.cm-content')).toContainText('CHANGE TWO')
  await open(page)
  await dialog(page).locator('.rv-list').getByText('Baseline').click()
  await expect(dialog(page).locator('.rv-diff')).toContainText('CHANGE TWO')
  await dialog(page).getByRole('combobox', { name: '比较目标' }).selectOption({ label: 'Second' })
  await expect(dialog(page).locator('.rv-diff')).toContainText('CHANGE ONE')
  await expect(dialog(page).locator('.rv-diff')).not.toContainText('CHANGE TWO')
  const download = page.waitForEvent('download')
  await button(page, '下载 ZIP').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Baseline.zip')
  const draft = unpack(await readFile(await file.path()))
  expect(draft.top).toBe('orbit')
  expect(draft.files[0].text).not.toContain('CHANGE')
  await button(page, '恢复为新工程').click()
  await expect(dialog(page)).toBeHidden()
  await expect(page.locator('.cm-content')).toContainText('module orbit')
  await expect(page.locator('.cm-content')).not.toContainText('CHANGE')
  await expect(page.locator('.empty-screen')).toBeVisible()
  await open(page)
  await expect(dialog(page)).toContainText('还没有快照')
})

test('duplicate titles and delete confirmation preserve other snapshots on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await save(page, 'Before')
  const field = dialog(page).getByRole('textbox', { name: '快照名称' })
  await field.fill('  Before  ')
  await button(page, '保存快照').click()
  await expect(dialog(page).getByRole('alert')).toContainText('同名快照')
  await save(page, 'After')
  const width = await page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(width).toBeLessThanOrEqual(1)
  await button(page, '删除快照').click()
  await expect(dialog(page).locator('.rv-confirm')).toContainText('After')
  await button(page, '取消').click()
  await expect(dialog(page).locator('.rv-list button')).toHaveCount(2)
  await button(page, '删除快照').click()
  await button(page, '确认删除').click()
  await expect(dialog(page).locator('.rv-list button')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await open(page)
  await expect(dialog(page).locator('.rv-list button')).toHaveCount(1)
  await expect(dialog(page).locator('.rv-target b')).toHaveText('Before')
})
