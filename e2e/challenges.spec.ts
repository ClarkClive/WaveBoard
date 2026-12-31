import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const panel = (page: Page) => page.locator('.challenge')
const action = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const score = (page: Page) => panel(page).getByRole('status')
const ready = { timeout: 15000 }

test.beforeEach(async ({ page }) => {
  await page.goto('/?challenge=carry')
  await expect(score(page)).toHaveText('已通过 3/5', ready)
})

test('inspect the failure, repair the carry in CodeMirror and remember completion on a fresh copy', async ({
  page,
}) => {
  await action(page, '提示').click()
  await expect(panel(page).locator('.ch-clue')).toContainText('SW=88')
  await action(page, '下一条提示').click()
  await expect(panel(page).locator('.ch-clue')).toContainText('tb.dut.sum')
  await panel(page)
    .getByRole('button', { name: /刚好溢出.*0x0F.*0x00.*60 ns/ })
    .click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('60 ns')
  await page.getByTestId('view-design').click()

  const toggle = panel(page).locator('.ch-toggler')
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  await action(page, '定位源码').click()
  const editor = page.locator('.cm-content')
  await expect(editor).toBeFocused()
  await expect(editor.locator('.cm-activeLine')).toContainText('wire [3:0] sum')
  await page.keyboard.press('Shift+End')
  await page.keyboard.insertText('  wire [4:0] sum = sw[7:4] + sw[3:0];')
  await expect(score(page)).toHaveText('待仿真')
  await action(page, '运行判题').click()
  await expect(score(page)).toHaveText('已修复 5/5', ready)
  await expect(panel(page).locator('.ch-links')).toContainText('已修复 1/6')
  await expect(action(page, '下一题')).toBeVisible()

  const downloaded = page.waitForEvent('download')
  await page.locator('.runbar').getByRole('button', { name: '导出波形', exact: true }).click()
  const solved = await (await downloaded).path()
  // A new document must read the completion from storage. The new circuit itself is still broken.
  await page.goto('/?challenge=carry')
  await expect(score(page)).toHaveText('已通过 3/5', ready)
  await toggle.click()
  await expect(panel(page).locator('.ch-links')).toContainText('已修复 1/6')
  await page.locator('input[type=file][accept=".vcd"]').setInputFiles({
    name: 'solution.vcd',
    mimeType: 'text/plain',
    buffer: await readFile(solved),
  })
  await expect(page.locator('.notice')).toContainText('外部 VCD')
  await page.getByTestId('view-design').click()
  await expect(score(page)).toHaveText('待仿真')
  await action(page, '运行判题').click()
  await expect(score(page)).toHaveText('已通过 3/5', ready)
})

test('changing the bench blocks grading and a fresh copy restores the original fixture', async ({
  page,
}) => {
  await page.locator('.file-tabs').getByRole('button', { name: 'tb.v', exact: true }).click()
  const editor = page.locator('.cm-content')
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('\n// Modified fixture')
  await expect(score(page)).toHaveText('请恢复原测试文件')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('.run-status')).toContainText('仿真完成', ready)
  await expect(score(page)).toHaveText('请恢复原测试文件')
  await panel(page).locator('.ch-tools').getByRole('button', { name: '新建原题副本' }).click()
  await expect(score(page)).toHaveText('已通过 3/5', ready)
  await expect(editor).toContainText('wire [3:0] sum')
  await panel(page).locator('.ch-toggler').click()
  await expect(panel(page).locator('.ch-links')).toContainText('已修复 0/6')
})
