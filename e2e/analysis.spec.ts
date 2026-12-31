import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/?view=scope')
  await expect(page.getByTitle('点击输入时间')).toHaveText('800 ns')
})

test('edge search, cursor pinning and cycle analysis follow the active clock', async ({ page }) => {
  await page.getByRole('button', { name: '分析 tb.clk', exact: true }).click()
  const inspector = page.getByRole('region', { name: '分析所选信号' })
  await expect(inspector).toContainText('50 ns')
  await expect(inspector).toContainText('25 ns')
  await expect(inspector).toContainText('50%')
  await inspector.getByLabel('跳转条件').selectOption('rise')
  await inspector.getByRole('button', { name: '在此设置参考游标' }).click()
  await inspector.getByRole('button', { name: '下一个匹配点' }).click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('825 ns')
  await expect(page.getByRole('button', { name: /^Δ/ })).toContainText('25 ns')
  await inspector.getByRole('button', { name: '上一个匹配点' }).click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('775 ns')
})

test('a per-channel decimal value query leaves the default radix untouched', async ({ page }) => {
  await page.getByRole('button', { name: '分析 tb.seconds', exact: true }).click()
  await page.getByLabel('独立进制').selectOption('dec')
  await expect(page.getByTitle('tb.seconds = 86')).toBeVisible()
  await expect(page.getByTitle('tb.led = B4')).toBeVisible()
  await page.getByLabel('跳转条件').selectOption('value')
  await page.getByLabel('查找数值').fill('0x59')
  await page.getByRole('button', { name: '下一个匹配点' }).click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('925 ns')
  await expect(page.getByTitle('tb.seconds = 89')).toBeVisible()
})

test('browse modules without splitting a dot inside an escaped name', async ({ page }) => {
  const trace = String.raw`$scope module tb $end
   $scope module \pipe.0 $end $var wire 8 ! word [15:8] $end $upscope $end
   $scope module pipe $end $scope module stage $end $var wire 8 " word [0:7] $end
   $upscope $end $upscope $end $upscope $end $enddefinitions $end
   #0 b0 ! b1 " #5`
  await page
    .locator('input[type=file][accept=".vcd"]')
    .setInputFiles({ name: 'nested.vcd', mimeType: 'text/plain', buffer: Buffer.from(trace) })
  await expect(page.getByTitle('切换示例或下载文件')).toContainText('nested.vcd')
  await page.getByRole('button', { name: '添加信号' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '层级' }).click()
  await dialog.getByRole('button', { name: /^tb/ }).click()
  await dialog.getByRole('button', { name: /pipe\.0/ }).click()
  await expect(dialog.getByRole('button', { name: /word/ })).toContainText('[15:8]')
})
