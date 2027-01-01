import { expect, test } from '@playwright/test'

test('workspace choice is opt-in, reversible and does not override direct links', async ({ page }) => {
  await page.goto('/')
  const game = page.getByTestId('game-beacon')
  const learn = page.getByTestId('enter-learn')
  const preference = page.getByRole('checkbox')
  await expect(preference).not.toBeChecked()
  await learn.click()
  await expect(game).toBeVisible()
  await page.goto('/')
  await preference.check()
  await learn.click()
  await expect(game).toBeVisible()
  await page.goto('/')
  await expect(game).toBeVisible()
  await page.goto('/?lab=stream')
  await expect(page.getByTestId('monitor')).toBeVisible({ timeout: 20000 })
  await page.locator('.studio-mast .brand').click()
  await expect(preference).toBeChecked()
  await preference.uncheck()
  await page.goto('/')
  await page.getByTestId('enter-studio').click()
  await expect(page.getByTestId('monitor')).toBeVisible({ timeout: 20000 })
})

test('small-screen bilingual portal, interactive hints and all six binary targets', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/?view=home')
  await page.getByTitle('English').click()
  await expect(page.getByTestId('enter-studio')).toContainText('FPGA Studio')
  await page.getByTestId('enter-learn').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.locator('a[href*="game=bits"]').click()
  await page.getByRole('button', { name: 'Hint' }).click()
  await expect(page.getByRole('status')).toContainText('turn on 4')
  for (const target of [5, 12, 42, 85, 160, 237]) {
    await expect(page.locator('.bit-score b').first()).toHaveText(String(target))
    for (const n of [1, 2, 4, 8, 16, 32, 64, 128])
      if (target & n) await page.getByTestId('bit-' + n).click()
    await expect(page.locator('.bit-score code')).toHaveText("8'b" + target.toString(2).padStart(8, '0'))
    await page.getByRole('button', { name: target === 237 ? 'Play again' : 'Next', exact: true }).click()
  }
  await expect(page.getByTestId('bit-4')).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('focus, persisted appearance and line wrapping survive a fresh editor instance', async ({
  page,
}) => {
  await page.goto('/?lab=stream')
  const focus = page.getByTestId('focus-editor')
  await focus.click()
  await expect(focus).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(focus).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('options').click()
  await page.getByTestId('reading').click()
  await page.getByTestId('paper').click()
  await page.getByRole('slider').press('End')
  await page.locator('.read-prefs input[type=checkbox]').check()
  await page.getByRole('button', { name: '完成', exact: true }).click()
  const editor = page.locator('.code-paper .cm-editor')
  await expect(editor).toHaveCSS('font-size', '22px')
  await expect(editor).toHaveCSS('background-color', 'rgb(249, 250, 251)')
  await page.reload()
  await expect(editor.locator('.cm-lineWrapping')).toBeVisible()
  await expect(editor).toHaveCSS('font-size', '22px')
})

test('keyboard navigation skips mobile-only entries and returns to the correct trigger', async ({
  page,
}) => {
  await page.goto('/?lab=stream')
  const menu = page.getByTestId('options')
  await menu.press('ArrowDown')
  await expect(page.getByTestId('find')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.drop-options .nav-pop a').last()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByTestId('find')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.setViewportSize({ width: 375, height: 780 })
  await menu.press('ArrowDown')
  await expect(page.getByRole('button', { name: '命令面板', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByTestId('group-verify').press('ArrowDown')
  await expect(page.getByTestId('view-verify')).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByTestId('view-reducer')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('group-verify')).toBeFocused()
})

test('the in-app guide leads to the real trigger and project-aware backup, without a blank state', async ({
  page,
}) => {
  const id = (k: string) => page.getByTestId(k)
  await page.goto('/?view=home')
  await id('quick-guide').click()
  await id('guide-topic-1').click()
  await id('guide-open').click()
  await expect(id('trigger-scanned')).toContainText('46', { timeout: 20000 })
  await expect(page.locator('.save-state')).toContainText('本地已保存')
  await page.locator('.studio-mast .brand').click()
  await expect(id('enter-studio')).toContainText('AXI4-Stream')
  await page.setViewportSize({ width: 375, height: 780 })
  await id('quick-guide').click()
  await id('guide-topic-2').click()
  await id('guide-open').click()
  await expect(id('backup-panel')).toBeVisible({ timeout: 15000 })
  await expect(id('backup-download')).toBeEnabled({ timeout: 15000 })
})

test('a nonstandard local display preference cannot prevent a project reopening', async ({ page }) => {
  await page.goto('/?lab=stream')
  await expect(page.locator('.runbar')).toContainText('6/6', { timeout: 20000 })
  await page.evaluate(() =>
    localStorage.setItem(
      'wb:scope:' + localStorage.getItem('wb:active'),
      JSON.stringify({ visible: 'tb.clk', mode: 42, mapping: { led: { id: 2, offset: -5 } } }),
    ),
  )
  await page.reload()
  await expect(page.getByTestId('monitor')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.wb-signal').first()).toBeVisible()
})
