import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unpack } from '../src/studio/project.ts'
import { parameters } from '../src/regression/contract.ts'

const url = '/?view=studio&tool=regression'
const ready = { timeout: 20000 }

test('compare seeded campaigns, reload history and open the exact first failure in a fresh project', async ({
  page,
}) => {
  await page.goto(url)
  const ui = page.getByTestId('regression-panel')
  const runs = ui.getByTestId('regression-history').getByRole('button')
  const run = ui.getByTestId('regression-run')
  const mode = ui.getByTestId('regression-mode')
  const detail = ui.getByTestId('regression-detail')
  await expect(run).toBeEnabled(ready)
  await expect(mode).toHaveValue('original')
  await run.click()
  await expect(runs).toHaveCount(1, ready)
  await expect(detail).toContainText('WB_FAIL seed=5 cycle=29 tick=296')
  await ui.getByTestId('regression-row-7').click()
  await expect(detail).toContainText('WB_FAIL seed=7 cycle=71 tick=716')
  await mode.selectOption('fixed')
  await run.click()
  await expect(runs).toHaveCount(2, ready)
  await expect(ui.getByTestId('regression-delta')).toContainText('转通过 3')
  await page.goto(url)
  await expect(runs).toHaveCount(2, ready)
  await expect(mode).toHaveValue('fixed')
  await runs.last().click()
  await expect(detail).toContainText('WB_FAIL seed=5 cycle=29 tick=296')
  const downloaded = page.waitForEvent('download')
  await ui.getByTestId('regression-zip').click()
  const draft = unpack(await readFile(await (await downloaded).path()))
  expect(parameters(draft)).toEqual({ first: 5, cycles: 96 })
  expect(draft.top).toBe('pcm_meter')
  await ui.getByTestId('regression-replay').click()
  await expect(page.locator('.cm-content').first()).toContainText('module pcm_meter', ready)
  await page.getByTestId('group-verify').click()
  await page.getByTestId('view-regression').click()
  await expect(run).toBeEnabled(ready)
  await expect(mode).toHaveValue('project')
  await expect(ui.getByTestId('regression-first')).toHaveValue('5')
  await expect(runs).toHaveCount(0)
  await ui.getByTestId('regression-count').fill('1')
  await run.click()
  await expect(runs).toHaveCount(1, ready)
  await expect(detail).toContainText('WB_FAIL seed=5 cycle=29 tick=296')
})

test('mobile bounds, validation and stopping a long campaign without reporting success', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  const run = page.getByTestId('regression-run')
  const count = page.getByTestId('regression-count')
  await expect(run).toBeEnabled(ready)
  await count.fill('65')
  await expect(run).toBeDisabled()
  await count.fill('64')
  await page.getByTestId('regression-cycles').fill('10000')
  await run.click()
  await page.getByTestId('regression-stop').click()
  await expect(page.getByTestId('regression-status')).toContainText('已取消', ready)
  await expect(run).toBeEnabled(ready)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
})
