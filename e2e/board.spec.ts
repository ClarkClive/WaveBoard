import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const board = (page: Page) => page.getByRole('img', { name: /LED/ })
const timestamp = (page: Page) => page.getByTitle('点击输入时间')

async function openDemo(page: Page, title: string) {
  const menu = page.getByTitle('切换示例或下载文件')
  await menu.click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(title) })
    .click()
  await expect(menu).toContainText(title)
}

async function expectClock(page: Page, bcd: string) {
  const bits = parseInt(bcd, 16).toString(2).padStart(24, '0')
  await expect(board(page)).toHaveAttribute('aria-label', new RegExp('HEX ' + bits))
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?view=scope')
  await expect(board(page)).toBeVisible()
})

test('clock display and waveform follow direct jumps, steps and keyboard navigation', async ({
  page,
}) => {
  await expect(timestamp(page)).toHaveText('800 ns')
  await expectClock(page, '123456')
  await expect(board(page).locator('polygon.hot')).toHaveCount(27)
  await timestamp(page).click()
  const target = page.getByRole('spinbutton', { name: '跳转时间' })
  await target.fill('925')
  await target.press('Enter')
  await expectClock(page, '123459')
  await expect(page.getByTitle('tb.carry = 1')).toBeVisible()
  await button(page, /^下一个时间点/).click()
  await expect(timestamp(page)).toHaveText('950 ns')
  await page.keyboard.press('ArrowRight')
  await expectClock(page, '123500')
  await expect(page.getByTitle('tb.carry = 0')).toBeVisible()
  await page.keyboard.press('Home')
  await expectClock(page, '123440')
  await page.keyboard.press('End')
  await expect(timestamp(page)).toHaveText('1600 ns')
})

test('playback advances and can be paused', async ({ page }) => {
  await button(page, '循环播放').click()
  await expect(button(page, '循环播放')).toHaveAttribute('aria-pressed', 'false')
  await button(page, /^播放 /).click()
  await expect(timestamp(page)).not.toHaveText('800 ns')
  await button(page, /^暂停 /).click()
  await expect(button(page, /^播放 /)).toBeVisible()
})

test('guide links to a real testbench and language survives a refresh', async ({ page }) => {
  await button(page, '使用指南').click()
  const guide = page.getByRole('dialog')
  await expect(guide).toContainText('$dumpvars(0, tb)')
  const download = page.waitForEvent('download')
  await guide.getByRole('link', { name: '下载数字钟测试文件' }).click()
  expect((await download).suggestedFilename()).toBe('clock.v')
  await page.keyboard.press('Escape')
  await expect(guide).toBeHidden()
  await button(page, 'English').click()
  await expect(page.getByRole('heading', { name: 'Virtual board' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Waveforms' })).toBeVisible()
  await button(page, '中文').click()
  await expect(page.getByRole('heading', { name: '引脚映射' })).toBeVisible()
})

test('remaps LEDs to the inverted middle byte of the clock, then resets', async ({ page }) => {
  const led = button(page, 'LED 灯 信号映射')
  await led.click()
  const picker = page.getByRole('dialog')
  await picker.getByRole('textbox').fill('tb.digits')
  await picker.getByRole('button', { name: /tb\.digits/ }).click()
  await picker.getByLabel('起始位').fill('8')
  await picker.getByLabel('低电平有效').check()
  await button(page, '应用映射').click()
  await expect(led).toContainText('~digits[15:8]')
  // The middle BCD byte is 0x34. Active-low LEDs should read 0xCB.
  await expect(board(page)).toHaveAttribute('aria-label', /LED 11001011/)
  await button(page, '重置').click()
  await expect(board(page)).toHaveAttribute('aria-label', /LED 10110100/)
})

test('signal picker and radix change the waveform readouts', async ({ page }) => {
  await button(page, '添加信号').click()
  const picker = page.getByRole('dialog')
  await picker.getByRole('textbox').fill('minutes')
  await picker.getByRole('button', { name: /tb\.minutes/ }).click()
  await button(page, '完成').click()
  await expect(page.getByTitle('tb.minutes = 34')).toBeAttached()
  await page.getByLabel('显示进制').selectOption('bin')
  await expect(page.getByTitle('tb.minutes = 00110100')).toBeAttached()
})

test('zoom, shift-click measurement and fit use the same time axis', async ({ page }) => {
  await button(page, '放大').click()
  const pan = page.getByRole('slider', { name: '移动视窗' })
  await expect(pan).toHaveAttribute('max', '800')
  // The zoomed trace spans 400–1200 ns. Anchor near its left edge.
  await page.locator('.plot').click({ modifiers: ['Shift'], position: { x: 2, y: 12 } })
  const delta = button(page, /^Δ/)
  await expect(delta).toHaveText(/Δ 39\d ns/)
  await expect(timestamp(page)).toHaveText('800 ns')
  await page.keyboard.press('ArrowRight')
  await expect(delta).toHaveText(/Δ 42\d ns/)
  await delta.click()
  await expect(delta).toBeHidden()
  await button(page, '适应窗口').click()
  await expect(pan).toBeHidden()
})

test('examples switch devices, reconstruct VGA frames and support cropping', async ({ page }) => {
  await openDemo(page, '流水灯')
  await expect(board(page)).toHaveAttribute('aria-label', /LED 00000001/)
  await openDemo(page, 'PWM 调光')
  await expect(board(page)).toHaveAttribute('aria-label', /LED 00111111/)
  await openDemo(page, 'VGA 彩条')
  await expect(page.getByText('48 × 30 帧 2/3')).toBeVisible()
  await page.keyboard.press('Home')
  await expect(page.getByText('48 × 30 帧 1/3')).toBeVisible()
  await button(page, '裁剪').click()
  await page.getByLabel('width', { exact: true }).fill('24')
  await button(page, '应用').click()
  await expect(page.getByText('24 × 30 帧 1/3')).toBeVisible()
  await button(page, '切回开发板').click()
  await expect(board(page)).toBeVisible()
})

test('local import groups split pins, respects timescale and keeps the last valid trace on error', async ({
  page,
}) => {
  const input = page.locator('input[type=file]')
  const vcd = `$timescale 10 ps $end
    $var wire 1 ! led [0] $end
    $var wire 1 ? led [1] $end
    $enddefinitions $end
    #0 1! 0? #3 0! 1? #9`
  await input.setInputFiles({ name: 'pins.vcd', mimeType: 'text/plain', buffer: Buffer.from(vcd) })
  await expect(page.getByTitle('切换示例或下载文件')).toContainText('pins.vcd')
  await expect(board(page)).toHaveAttribute('aria-label', /LED 01 /)
  await button(page, /^下一个时间点/).click()
  await expect(timestamp(page)).toHaveText('30 ps')
  await expect(board(page)).toHaveAttribute('aria-label', /LED 10 /)
  await input.setInputFiles({ name: 'broken.vcd', mimeType: 'text/plain', buffer: Buffer.from('#bad') })
  await expect(page.getByRole('alert')).toContainText('未能打开文件')
  await expect(timestamp(page)).toHaveText('30 ps')
  await expect(board(page)).toHaveAttribute('aria-label', /LED 10 /)
})

test.describe('phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('navigation and pin editor are touch accessible without horizontal page scrolling', async ({
    page,
  }) => {
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await expect.poll(overflow).toBeLessThanOrEqual(0)
    await button(page, /^下一个时间点/).tap()
    await expect(timestamp(page)).toHaveText('825 ns')
    await button(page, 'LED 灯 信号映射').tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect.poll(overflow).toBeLessThanOrEqual(0)
    await button(page, '应用映射').tap()
    await expect(page.getByRole('dialog')).toBeHidden()
  })
})
