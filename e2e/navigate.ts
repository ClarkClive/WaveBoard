import type { Page } from '@playwright/test'
export const group = (id: string) =>
  ['stream', 'protocols'].includes(id)
    ? 'analysis'
    : ['verify', 'properties', 'regression', 'reducer'].includes(id)
      ? 'verify'
      : ['synthesis', 'paths', 'hardware'].includes(id)
        ? 'build'
        : undefined
export async function view(page: Page, id: string) {
  const parent = group(id)
  if (parent) await page.getByTestId('group-' + parent).click()
  await page.getByTestId('view-' + id).click()
}
