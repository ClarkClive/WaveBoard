import { view } from './navigate.ts'
import { expect, test, type Page } from '@playwright/test'
const ready = async (page: Page) =>
  expect(page.getByTestId('monitor')).toContainText('54.55', { timeout: 25000 })
test('the default workspace links a reproducible failure to the correct clock and source line', async ({
  page,
}) => {
  await page.goto('/?view=studio')
  await ready(page)
  await expect(page.locator('.runbar')).toContainText('6/6')
  await page.getByRole('button', { name: '项目文件', exact: true }).click()
  await expect(page.getByTestId('watches')).toContainText('tb.m_data')
  await page.getByTestId('inject').click()
  await expect(page.locator('.runbar')).toContainText('5/6', { timeout: 15000 })
  await expect(page.locator('.cm-activeLine')).toContainText('advance || mid_valid')
  await expect(page.getByTitle('点击输入时间')).toHaveText('74 ns')
  await expect(page.locator('.tx-row[aria-current=true]')).toContainText('0xA103')
  await expect(page.getByTestId('watches')).toContainText('A103')
  await expect(page.getByTestId('stream-band').locator('.level-3').first()).toBeVisible()
  await page.getByTestId('stream-band').locator('.level-3').nth(1).click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('94 ns')
  await page.getByTestId('inject').click()
  await expect(page.locator('.runbar')).toContainText('6/6', { timeout: 15000 })
  await expect(page.getByTestId('stream-band').locator('.level-3')).toHaveCount(0)
})
test('probe from the editor requires explicit net selection and remembers the watch list', async ({
  page,
}) => {
  await page.goto('/?view=studio')
  await ready(page)
  await page.getByRole('button', { name: '项目文件', exact: true }).click()
  const source = page.locator('.cm-content')
  // CodeMirror leaves plain identifiers in text nodes, sometimes alongside punctuation.
  const point = await source
    .locator('.cm-line')
    .filter({ hasText: /\bs_data\b/ })
    .first()
    .evaluate((line) => {
      const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      while (text.nextNode()) {
        const node = text.currentNode
        const i = node.textContent?.indexOf('s_data') ?? -1
        if (i === -1) continue
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 6)
        const { x, y, width, height } = range.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      }
      throw new Error('Missing identifier in port declaration')
    })
  await page.keyboard.down('Alt')
  await page.mouse.click(point.x, point.y)
  await page.keyboard.up('Alt')
  const pane = page.getByTestId('probe-panel')
  await expect(pane.getByRole('textbox')).toHaveValue('s_data')
  await expect(pane.locator('.trace-list')).toContainText('tb.dut.s_data')
  await expect(pane.locator('.trace-list')).toContainText('tb.s_data')
  await expect(pane.locator('.probe-selected')).toHaveCount(0)
  await pane.locator('.trace-list button').filter({ hasText: 'tb.dut.s_data' }).first().click()
  await pane.getByRole('button', { name: '监视', exact: true }).click()
  await expect(page.getByTestId('watches')).toContainText('tb.dut.s_data')
  await expect(page.locator('.wb-signal').first()).toHaveAttribute('aria-label', '分析 tb.dut.s_data')
  await page.reload()
  await ready(page)
  await expect(page.getByTestId('watches')).toContainText('tb.dut.s_data')
})
test('keyboard splitters persist proportions and can be reset', async ({ page }) => {
  await page.goto('/?view=studio')
  await ready(page)
  const splitter = page.getByRole('separator', { name: '调整编辑器宽度' })
  await splitter.press('ArrowLeft')
  await expect(splitter).toHaveAttribute('aria-valuenow', '63')
  await page.reload()
  await ready(page)
  await expect(splitter).toHaveAttribute('aria-valuenow', '63')
  await splitter.press('Home')
  await expect(splitter).toHaveAttribute('aria-valuenow', '65')
})
test('a new engineer can switch project and restore the selection from the root address', async ({
  page,
}) => {
  await page.goto('/?view=studio')
  await ready(page)
  await page.getByTestId('projects').click()
  await page.locator('.quick-find input').fill('fifo')
  await expect(page.locator('.lab-cards button')).toHaveCount(1)
  await page.getByTestId('lab-fifo').click()
  await expect(page.getByTestId('projects')).toContainText(/FIFO/i)
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await page.goto('/?view=studio')
  await expect(page.getByTestId('projects')).toContainText(/FIFO/i)
  await expect(page.locator('.runbar')).toContainText('6/6', { timeout: 15000 })
})
test('compact navigation remains reachable on a 360px wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/?view=studio')
  await ready(page)
  for (const tool of ['design', 'stream', 'properties', 'paths', 'reducer', 'design']) {
    await view(page, tool)
    await expect(page.locator('.studio')).toHaveClass(new RegExp('page-' + tool))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  }
})

test('compare runs on visible channels and brush a smaller window from the activity overview', async ({
  page,
}) => {
  await page.goto('/?view=studio')
  await ready(page)
  await page.getByTestId('inject').click()
  await expect(page.locator('.runbar')).toContainText('5/6', { timeout: 15000 })
  await page.getByTestId('view-wave').click()
  const compare = page.getByTestId('wave-compare')
  await compare.locator('select').selectOption({ index: 1 })
  await expect(compare).toContainText('10/10')
  await expect(page.getByTestId('wave-delta')).toContainText('A102 → A103')
  await expect(page.locator('.wb-signal[data-diff]').first()).toBeVisible()
  await compare.getByRole('button', { name: '首个差异' }).click()
  await expect(page.getByTitle('点击输入时间')).toHaveText('65 ns')
  await compare.getByRole('button', { name: '下一处差异' }).click()
  await expect(page.getByTitle('点击输入时间')).not.toHaveText('65 ns')
  const track = page.getByTestId('overview-track')
  const box = (await track.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * 0.1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 5 })
  await page.mouse.up()
  const view = page.getByTestId('overview-window')
  await expect(view).toHaveAttribute('data-start', /^4[56]$/)
  await expect(view).toHaveAttribute('data-span', /^13[789]$/)
  await page.getByTestId('overview-reset').click()
  await expect(view).toHaveAttribute('data-span', '460')
})

test('loading a demonstration from an analyzer stays on that tool', async ({ page }) => {
  await page.goto('/?lab=orbit')
  await view(page, 'properties')
  await page.locator('.view-heading .example-switch').click()
  await expect(page.getByTestId('property-status')).toHaveText('通过', { timeout: 15000 })
  await expect(page.getByTestId('projects')).toContainText('AXI4-Stream')
  await view(page, 'paths')
  await page.locator('.view-heading .example-switch').click()
  await expect(page.getByTestId('paths')).toBeVisible()
  await expect(page.getByTestId('projects')).toContainText('PWM')
})

test('immediate exit to the library waits for the edited draft, then restores the exact version', async ({
  page,
}) => {
  await page.goto('/?view=studio')
  await ready(page)
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await page.locator('.cm-content').press('Control+Home')
  await page.keyboard.insertText('// guard the last edit\n')
  await page.locator('.rail-last a').click()
  await expect(page.locator('.catalog a').first()).toBeVisible()
  await page.locator('.lib-top .lib-primary, a[href="./?view=studio"].lib-primary').first().click()
  await expect(page.locator('.cm-content')).toContainText('guard the last edit')
  await expect(page.locator('.runbar')).not.toContainText('6/6')
})
