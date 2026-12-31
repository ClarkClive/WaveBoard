import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { parseVCD, valueAt } from '../src/vcd.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const cursor = (page: Page) => page.getByTitle('点击输入时间')

async function openLab(page: Page, id: string) {
  await page.getByTestId('projects').click()
  await page.getByTestId('lab-' + id).click()
  await expect(page.locator('.runbar .run-status')).toContainText('仿真完成', { timeout: 15000 })
}

test.use({ channel: process.env.PW_CHANNEL })
test.beforeEach(async ({ page }) => {
  await page.goto('/?view=studio')
  await expect(page.locator('.board')).toBeVisible({ timeout: 15000 })
})

test('CPU follows a taken branch through the trace and jumps back to its waveform', async ({ page }) => {
  await openLab(page, 'cpu')
  await page.getByTestId('open-cpu').click()
  const history = page.locator('.cpu-history')
  const current = history.locator('[aria-current=true]')
  await expect(history.getByRole('button')).toHaveCount(43)
  await history.getByText('75 ns', { exact: true }).click()
  await expect(current).toContainText('JNZ 0x02')
  await expect(page.locator('.cpu-trace-status')).toContainText('执行后 PC 02')
  await button(page, '下一条指令').click()
  await expect(current).toContainText('85 ns')
  await expect(current).toContainText('ADD B')
  await button(page, '上一条指令').click()
  await button(page, '在波形中查看').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(cursor(page)).toHaveText('75 ns')
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /LED 00001010/)
})

test('assembler rejects an unresolved label and runs a corrected ROM in Icarus', async ({ page }) => {
  await openLab(page, 'cpu')
  await page.getByTestId('open-cpu').click()
  const source = page.getByRole('textbox', { name: '汇编源码' })
  await source.fill('LDA 1\nJNZ missing')
  await expect(page.locator('.cpu-validation')).toContainText('未定义标签')
  await expect(button(page, '写入并运行')).toBeDisabled()

  // Start at two, add 4+3+2+1, and output the result once.
  const program = 'LDA 2\nLDB 4\nloop: ADD B\nDEC B\nJNZ loop\nOUT\nHALT'
  await source.fill(program)
  await page.getByTitle('04 · JNZ 0x02').click()
  const selected = await source.evaluate((el: HTMLTextAreaElement) =>
    el.value.slice(el.selectionStart, el.selectionEnd),
  )
  expect(selected).toBe('JNZ loop')
  await button(page, '写入并运行').click()
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /LED 00001100/, { timeout: 15000 })
  await page.getByTestId('open-cpu').click()
  await expect(source).toHaveValue(program)
  await button(page, '首条指令').click()
  await button(page, '末条指令').click()
  await expect(page.locator('.cpu-history [aria-current=true]')).toContainText('HALT')
  await page.getByTitle('切换寄存器进制').click()
  await expect(page.locator('.cpu-registers > div').filter({ hasText: 'LED' }).locator('b')).toHaveText(
    '12',
  )
})

test('VGA canvas renders the three simulated skies, moving boat and beacon', async ({ page }) => {
  await openLab(page, 'video')
  const canvas = page.locator('.screen canvas')
  const frame = page.locator('.screen code')
  const pixel = (x: number, y: number) =>
    canvas.evaluate(
      (el: HTMLCanvasElement, [px, py]) => {
        return Array.from(el.getContext('2d')!.getImageData(px, py, 1, 1).data)
      },
      [x, y],
    )

  await expect(canvas).toBeVisible()
  await expect(frame).toHaveText('96 × 54 帧 2/3')
  expect(await pixel(0, 0)).toEqual([17, 17, 51, 255])
  expect(await pixel(16, 14)).toEqual([68, 119, 153, 255])
  expect(await pixel(51, 26)).toEqual([255, 51, 68, 255])
  await page.keyboard.press('Home')
  await expect(frame).toHaveText('96 × 54 帧 1/3')
  expect(await pixel(0, 0)).toEqual([102, 68, 153, 255])
  expect(await pixel(39, 26)).toEqual([255, 51, 68, 255])
  await page.keyboard.press('End')
  await expect(frame).toHaveText('96 × 54 帧 3/3')
  expect(await pixel(16, 14)).toEqual([255, 255, 238, 255])
  expect(await pixel(63, 26)).toEqual([255, 51, 68, 255])
})

test('SPI decodes both directions, reverses the bit order and seeks the selected word', async ({
  page,
}) => {
  await openLab(page, 'spi')
  await page.getByTestId('view-protocols').click()
  await expect(button(page, 'SPI')).toHaveAttribute('aria-pressed', 'true')
  const words = page.locator('.wb-packets tbody tr')
  await expect(words).toHaveCount(2)
  await expect(words.first()).toContainText(/0xA6.*0x96/)
  await expect(words.last()).toContainText(/0x3D.*0xA6/)
  await page.getByLabel('位序').selectOption({ label: 'LSB' })
  await expect(words.last()).toContainText(/0xBC.*0x65/)
  await words.last().click()
  await expect(cursor(page)).toHaveText('265 ns')
  await page.getByTestId('view-protocols').click()
  await expect(page.getByLabel('位序')).toHaveValue('1')
})

test('I²C recognizes both address phases and links the rejected write to the trace', async ({
  page,
}) => {
  await openLab(page, 'i2c')
  await page.getByTestId('view-protocols').click()
  await expect(button(page, 'I²C')).toHaveAttribute('aria-pressed', 'true')
  const rows = page.locator('.wb-packets tbody tr')
  await expect(rows.filter({ hasText: /ADDRESS.*0x50.*W.*ACK/ })).toHaveCount(2)
  await expect(rows.filter({ hasText: '0x5A' })).toContainText('ACK')
  const rejected = rows.filter({ hasText: '0xC3' })
  await expect(rejected).toContainText('NACK')
  await rejected.click()
  await expect(cursor(page)).toHaveText('755 ns')
  await page.keyboard.press('End')
  await expect(page.locator('.board')).toHaveAttribute('aria-label', /LED 01011010/)
})

test('generated testbench retains the original file and produces the requested clock in the VCD', async ({
  page,
}) => {
  const tree = button(page, '项目文件')
  if ((await tree.getAttribute('aria-pressed')) === 'false') await tree.click()
  await button(page, '生成测试平台').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('时钟周期 (ns)').fill('20')
  await dialog.getByLabel('总时长 (ns)').fill('240')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  const tabs = page.locator('.file-tabs')
  await expect(tabs.getByRole('button', { name: 'tb.v', exact: true })).toBeVisible()
  await expect(tabs.getByRole('button', { name: 'generated_tb.v' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await button(page, '运行仿真').click()
  await expect(page.locator('.timestamp')).toContainText('240 ns', { timeout: 15000 })
  const download = page.waitForEvent('download')
  await button(page, '导出波形').click()
  const trace = parseVCD(await readFile(await (await download).path(), 'utf8'))
  expect(trace.end).toBe(240)
  const clock = trace.signals.find((s) => s.path === 'tb.clk')!
  const reset = trace.signals.find((s) => s.path === 'tb.rst')!
  expect(clock.changes.slice(0, 4).map((c) => c.time)).toEqual([0, 10, 20, 30])
  expect(valueAt(reset, 20)).toBe('1')
  expect(valueAt(reset, 21)).toBe('0')
})
