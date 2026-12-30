import { expect, type Page, test } from '@playwright/test'

const chats = (page: Page) => page.locator('.tile[data-kind="chat"][data-session-id]')

async function split(page: Page) {
  await page.goto('/#token=test-token')
  await page.locator('.tabbar').getByRole('button', { name: 'Split this pane' }).click()
  await page.locator('.tabbar .menu').getByRole('button', { name: 'Chat', exact: true }).first().click()
  const tiles = chats(page)
  await expect(tiles).toHaveCount(2, { timeout: 15_000 })
  await tiles.first().getByLabel('Message', { exact: true }).fill('Draft staying here')
  await tiles.last().getByLabel('Message', { exact: true }).click()
  return tiles.evaluateAll(rows => rows.map(row => row.getAttribute('data-session-id')!))
}

async function move(page: Page) {
  await page.locator('.tabbar').getByRole('button', { name: /^More for / }).click()
  await page.getByRole('button', { name: 'Move to a new window' }).click()
}

test('moving the second split opens only that chat, with a separate layout and presence', async ({ page }) => {
  const [left, right] = await split(page)
  const opened = page.waitForEvent('popup')
  await move(page)
  const popup = await opened
  await expect(chats(popup)).toHaveAttribute('data-session-id', right, { timeout: 15_000 })
  await expect(chats(page)).toHaveCount(1)
  await expect(chats(page)).toHaveAttribute('data-session-id', left)
  await expect(chats(page).getByLabel('Message', { exact: true })).toHaveValue('Draft staying here')
  expect(new URL(popup.url()).hash).toBe('')
  expect(popup.url()).toBe(page.url())
  const client = (p: Page) => p.evaluate(() => sessionStorage.getItem('client-id'))
  expect(await client(popup)).not.toBe(await client(page))
  await popup.reload()
  await expect(chats(popup)).toHaveAttribute('data-session-id', right)
  await popup.getByRole('button', { name: 'New tab', exact: true }).click()
  await expect(popup.locator('.tabbar [role=tab]')).toHaveCount(2)
  await page.reload()
  await expect(chats(page)).toHaveAttribute('data-session-id', left)
  await expect(page.locator('.tabbar [role=tab]')).toHaveCount(1)
})

test('a blocked popup leaves both chats open', async ({ page }) => {
  await split(page)
  await page.evaluate(() => { window.open = () => null })
  await move(page)
  await expect(page.getByText('Allow pop-ups to move this conversation.')).toBeVisible()
  await expect(chats(page)).toHaveCount(2)
})

test('another profile in the new window receives no session request', async ({ page, context }) => {
  const ids = await split(page)
  const sent: string[] = []
  context.on('request', request => {
    if (ids.some(id => request.url().includes('/sessions/' + id)) && request.frame().page() !== page) sent.push(request.url())
  })
  await context.route('**/harness/v1/settings', async route => {
    if (route.request().frame().page() === page) return route.continue()
    const response = await route.fetch()
    const settings = await response.json()
    for (const profile of settings.profiles) profile.user = 'other-test-owner'
    await route.fulfill({ response, json: settings })
  })
  await move(page)
  await expect(page.getByText(/Conversation kept here/)).toBeVisible({ timeout: 15_000 })
  expect(sent).toEqual([])
  await expect(chats(page)).toHaveCount(2)
})
