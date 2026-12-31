import { test, expect } from '@playwright/test'
test('shared ALU link opens a copy, runs a batch, replays one mismatch and restores edits', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.goto('/?lab=alu')
  await expect(page.locator('.runbar')).toContainText('4/4', { timeout: 15000 })
  await expect(page.getByTestId('projects')).toContainText('Prism')
  await page.getByTestId('view-verify').click()
  const cases = 'C5,0,17\nC5,1,7\n21,2,8\nFF,0'
  await page.getByTestId('vector-cases').fill(cases)
  await page.getByTestId('run-vectors').click()
  await expect(page.locator('.vectors tbody tr')).toHaveCount(4, { timeout: 30000 })
  await expect(page.locator('.vectors td.failed')).toHaveCount(1)
  await page.locator('.vectors').getByRole('button', { name: '1 失败', exact: true }).click()
  await page.locator('.vectors').getByRole('button', { name: '复现', exact: true }).click()
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /LED 00000010/)
  await expect(page.getByTitle('点击输入时间')).toHaveText('10 ns')
  await page.getByRole('button', { name: '撤销激励' }).click()
  await expect(page.locator('.runbar')).toContainText('4/4')
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await page.reload()
  await page.getByTestId('view-verify').click()
  await expect(page.getByTestId('vector-cases')).toHaveValue(cases)
})
