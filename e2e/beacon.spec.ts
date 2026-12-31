import { test, expect } from '@playwright/test'

test('Beacon Circuit checks the actual wiring at each level and opens the final circuit in Studio', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto('/?view=learn&game=beacon')
  const item = (id: string) => page.getByTestId('beacon-' + id)
  const hit = (id: string) => item(id).click()
  const result = item('result')
  await expect(item('level-2')).toBeDisabled()
  await expect(item('scene')).toHaveAttribute('data-lit', 'false')
  await hit('switch-A')
  await expect(item('scene')).toHaveAttribute('data-lit', 'true')
  await hit('verify')
  await expect(result).toHaveAttribute('data-state', 'fail', { timeout: 20000 })
  await expect(item('row-0')).toHaveAttribute('data-selected', 'true')
  await expect(item('open')).toHaveCount(0)
  await hit('undo')
  await expect(item('switch-A')).toHaveAttribute('aria-checked', 'true')
  await hit('reset')
  await hit('hint')
  await expect(page.getByTestId('beacon').getByRole('note')).toBeVisible()
  const solutions = [
    ['gate-NOT'],
    ['gate-AND'],
    ['gate-OR'],
    ['gate-XOR'],
    ['pair-AC', 'gate-OR', 'slot-2', 'gate-AND'],
    ['pair-BC', 'gate-AND', 'slot-2', 'gate-OR'],
  ]
  for (const [i, moves] of solutions.entries()) {
    await expect(item('level-' + (i + 1))).toHaveAttribute('aria-current', 'step')
    for (const move of moves) await hit(move)
    await expect(result).toHaveAttribute('data-state', 'ready')
    await hit('verify')
    await expect(result).toHaveAttribute('data-state', 'pass', { timeout: 20000 })
    await expect(result).toContainText('Icarus')
    await expect(item('open')).toBeVisible()
    if (i !== solutions.length - 1) await hit('next')
  }
  await expect(item('next')).toHaveCount(0)
  await hit('row-4')
  await expect(item('scene')).toHaveAttribute('data-lit', 'true')
  await hit('open')
  await expect(page.getByTestId('projects')).toContainText('Beacon', { timeout: 20000 })
  await expect(page.locator('.run-status.passed')).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('button', { name: '导出波形', exact: true })).toBeEnabled()
})

test('Beacon Circuit works at phone width with keyboard controls, English and a saved design', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 })
  await page.goto('/?view=learn&game=beacon')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  const item = (id: string) => page.getByTestId('beacon-' + id)
  await expect(page.getByRole('heading', { name: 'Beacon Circuit' })).toBeVisible()
  await item('switch-A').focus()
  await page.keyboard.press('Space')
  await expect(item('output')).toHaveText('1')
  await page.keyboard.press('a')
  await page.keyboard.press('2')
  await expect(item('scene')).toHaveAttribute('data-lit', 'true')
  await page.keyboard.press('Control+z')
  await expect(item('gate-WIRE')).toHaveAttribute('aria-pressed', 'true')
  await item('gate-NOT').click()
  await expect(item('result')).toHaveAttribute('data-state', 'ready')
  await page.reload()
  await expect(item('gate-NOT')).toHaveAttribute('aria-pressed', 'true')
  await expect(item('open')).toHaveCount(0)
  await expect(item('verify')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
