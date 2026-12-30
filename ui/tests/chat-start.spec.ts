import { expect, test } from '@playwright/test'

for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844], [320, 568]]) {
  test(`new chat keeps the message and tools above the starters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/#token=test-token')
    const start = page.locator('.home.chat-start')
    const editor = start.getByRole('textbox', { name: 'Message' })
    await expect(editor).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const composer = start.locator('.composer')
    await expect(composer).toBeInViewport({ ratio: 1 })
    const box = (await composer.boundingBox())!
    expect(box.y).toBeLessThan(height / 2)
    expect(box.y + box.height).toBeLessThan((await start.locator('.cards').boundingBox())!.y)
    expect(await start.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const buttons = start.locator('.quick div button')
    await expect(buttons).toHaveCount(4)
    if (width > 1000) {
      expect(box.width).toBeGreaterThan(770)
      expect(await buttons.evaluateAll(all => new Set(all.map(b => b.offsetTop)).size)).toBe(1)
    }
    await composer.getByRole('button', { name: 'Model', exact: true }).click()
    await expect(composer.locator('.menu')).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    for (const [label, prefix] of [['Code', 'Review'], ['Build', 'Build'], ['Research', 'Research'], ['Ops', 'Help'], ['Create', 'Write']]) {
      await start.locator('.cards').getByRole('button', { name: label, exact: true }).click()
      await expect(editor).toHaveValue(new RegExp('^' + prefix))
    }
    await expect(editor).toBeFocused()
  })
}

test('monitor folds independently and keeps a compact local summary on reload', async ({ page }) => {
  await page.goto('/#token=test-token')
  const panel = page.getByLabel('Monitor', { exact: true })
  const control = panel.getByRole('button', { name: 'Monitor', exact: true })
  await expect(panel.getByRole('meter', { name: 'CPU' })).toBeVisible()
  await control.click()
  await expect(panel.locator('.mon-summary')).toContainText('CPU')
  await expect(panel.locator('.mon-sections')).toHaveCount(0)
  await page.reload()
  await expect(control).toHaveAttribute('aria-expanded', 'false')
  await control.click()
  await expect(panel.getByRole('meter', { name: 'CPU' })).toBeVisible()
})

test('a narrow phone keeps the tab switcher and the active tab in reach', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#token=test-token')
  const bar = page.locator('.tabbar')
  for (let i = 0; i < 6; i++) await bar.getByRole('button', { name: 'New tab' }).click()
  await bar.locator('.tab.on .close').click()
  await expect(bar.getByRole('button', { name: 'Reopen what was closed' })).toBeInViewport({ ratio: 1 })
  await bar.getByRole('button', { name: 'Show all tabs' }).click()
  await expect(bar.locator('.tablist-menu')).toBeInViewport({ ratio: 1 })
  await bar.locator('.tablist-menu button').first().click()
  await expect(bar.locator('.tab.on')).toBeInViewport({ ratio: 1 })
  await expect(bar.getByRole('button', { name: 'New tab' })).toBeInViewport({ ratio: 1 })
})
