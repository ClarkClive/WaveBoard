import { test, expect } from '@playwright/test'
import { formalLab } from '../src/formal/index.ts'

test('SAT finds the missing boundary, rechecks a repair and clears outdated results', async ({
  page,
}) => {
  test.setTimeout(125000)
  await page.goto('/?lab=equiv')
  await expect(page.locator('.runbar')).toContainText('4/4', { timeout: 20000 })
  const verify = page.getByTestId('view-verify')
  const run = page.getByTestId('formal-run')
  const status = page.getByTestId('formal-status')
  const witness = page.getByTestId('formal-witness')
  await verify.click()
  await expect(page.getByTestId('formal-reference')).toHaveValue('sat_ref')
  await expect(page.getByTestId('formal-candidate')).toHaveValue('sat_add')
  await run.click()
  await expect(status).toHaveAttribute('data-status', 'different', { timeout: 48000 })
  const inputs = await witness.locator('dd').allTextContents()
  expect(inputs.map(Number).reduce((a, b) => a + b, 0)).toBe(256)
  const led = witness.locator('tr').filter({ hasText: 'led' }).first()
  await expect(led.locator('td').first()).toHaveText('255')
  await expect(led.locator('td').nth(1)).toHaveText('0')

  const original = formalLab.design.files.find((f) => f.name === 'sat_add.v')!.text
  const editor = page.locator('.cm-content').first()
  async function replace(text: string) {
    await page.getByTestId('formal-candidate-source').click()
    await expect(editor).toContainText('module sat_add')
    await editor.click()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(text)
    await verify.click()
    await expect(status).toHaveAttribute('data-status', 'idle')
    await expect(witness).toHaveCount(0)
  }
  await replace(original.replace('sum > ', 'sum >= '))
  await run.click()
  await expect(status).toHaveAttribute('data-status', 'equivalent', { timeout: 48000 })
  await expect(witness).toHaveCount(0)
  await replace(original)
})
