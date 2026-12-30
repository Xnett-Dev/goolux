import { type Page, devices, test, expect } from '@playwright/test'

// The test server routes this exact address to its own proxy fixture. Only the desktop bridge contacts it.
const server = 'https://paired.example.org/xnloom'
const api = '/harness/v1'
const headers = { Authorization: 'Bearer test-token' }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const message = (page: Page) => page.getByLabel('Message', { exact: true })
const nav = (page: Page, name: string) => page.locator('nav.side').getByRole('button', { name, exact: true }).click()
const openChat = async (page: Page, title: string) => {
  await nav(page, 'Sessions')
  await page.getByTitle(title, { exact: true }).first().click()
  await expect(page.locator('.conversation')).toBeVisible()
}

test('desktop switches between local tabs and a shared phone chat, then respects revocation', async ({ page, browser, request }, info) => {
  test.setTimeout(60000)
  const failures: string[] = []
  const bridgedPaths: string[] = []
  const desktopName = 'Shared test desktop'
  const phoneName = 'Shared test phone'
  const localTitle = 'Local tab'
  const sharedTitle = 'Shared review'
  const code = async (name: string) => {
    const result = await request.post(api + '/devices/pairing', { headers, data: { name, via: 'proxy' } })
    expect(result.ok()).toBe(true)
    return (await result.json()).code as string
  }
  const make = async (title: string) => {
    const result = await request.post(api + '/sessions', { headers, data: { title } })
    expect(result.ok()).toBe(true)
    return (await result.json()).id as string
  }
  const phoneContext = await browser.newContext({ ...devices['iPhone 13'], baseURL: test.info().project.use.baseURL })
  const phone = await phoneContext.newPage()
  const localId = await make(localTitle)
  const sharedId = await make(sharedTitle)
  await page.addInitScript(() => {
    ;(window as any).__TAURI__ = { core: { invoke: async () => ({ url: location.origin, token: 'test-token' }) },
      window: { getCurrentWindow: () => ({}) } }
  })
  page.on('pageerror', e => failures.push(e.message))
  page.on('request', r => {
    const url = new URL(r.url())
    if (url.hostname === 'paired.example.org') failures.push('Direct webview request to pairing host')
    if (url.pathname.startsWith(api + '/shared/')) bridgedPaths.push(url.pathname)
  })
  try {
    await page.goto('/')
    await expect(page).toHaveTitle('goolux')
    await openChat(page, localTitle)
    await nav(page, 'Settings')
    await page.locator('button[aria-controls="settings-devices"]').click()
    await button(page, 'Pair this desktop').click()
    await page.getByLabel('Shared server').fill(server)
    await page.getByLabel('Name for this desktop').fill(desktopName)
    await page.getByLabel('One-time pairing code').fill(await code(desktopName))
    await button(page, 'Pair and switch').click()
    const toggle = page.locator('.titlebar .profile-toggle')
    await expect(toggle).toHaveText('Shared profile', { timeout: 12000 })
    const link = (await (await request.get(api + '/shared', { headers })).json())
    expect(link.device.name).toBe(desktopName)
    expect(link.url).toBe(server)
    expect(link).not.toHaveProperty('secret')
    await expect(page.getByLabel('Title', { exact: true })).toHaveCount(0)
    await openChat(page, sharedTitle)
    await expect(button(page, 'Chat mode')).toBeVisible()
    await expect(page.locator('.chathead button[title="Terminal"]')).toHaveCount(0)
    await phone.goto('/xnloom/')
    await phone.getByLabel('Name of this device').fill(phoneName)
    await phone.getByLabel('Code').fill(await code(phoneName))
    await button(phone, 'Pair this device').click()
    await expect(message(phone)).toBeVisible()
    await phone.getByLabel('Open the menu').click()
    await openChat(phone, sharedTitle)
    await message(phone).fill('Review the release notes')
    await message(phone).press('Enter')
    await expect(page.locator('.chat')).toContainText('You said: Review the release notes', { timeout: 12000 })
    await message(page).fill('Check the build')
    await message(page).press('Enter')
    await expect(phone.locator('.chat')).toContainText('You said: Check the build', { timeout: 12000 })
    await expect(page.locator('.chat')).toContainText('You said: Check the build')
    await expect(page.locator('vite-error-overlay')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('desktop-shared-profile.png') })
    expect(bridgedPaths.some(p => p.endsWith(api + '/sessions/' + sharedId + '/messages'))).toBe(true)
    expect(bridgedPaths.every(p => p.startsWith(api + '/shared/' + link.device.id + api + '/'))).toBe(true)
    const storage = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))
    expect(storage).not.toMatch(/test-token|xnd_|xnloom-device:/)
    await message(page).fill('Unsent')
    page.once('dialog', d => d.dismiss())
    await toggle.click()
    await expect(message(page)).toHaveValue('Unsent')
    await message(page).clear()
    await button(page, 'Use local profile').click()
    await expect(toggle).toHaveText('Local profile')
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(localTitle)
    await button(page, 'Use shared profile').click()
    await expect(toggle).toHaveText('Shared profile')
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(sharedTitle)
    await expect(page.getByText('You said: Check the build', { exact: true })).toHaveCount(1)
    expect((await request.delete(api + '/devices/' + link.device.id, { headers })).ok()).toBe(true)
    await expect(page.getByRole('status')).toContainText(/no longer active|signed out/, { timeout: 12000 })
    await expect(page.locator('.conversation')).toHaveCount(0)
    await button(page, 'Use local profile').click()
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(localTitle)
    await expect(toggle).toHaveCount(0)
    await phone.reload()
    await expect(phone.getByText('You said: Check the build', { exact: true })).toHaveCount(1)
    expect(failures).toEqual([])
  } finally {
    await phoneContext.close()
    const link = await (await request.get(api + '/shared', { headers })).json()
    if (link.device) await request.delete(api + '/shared?device_id=' + link.device.id, { headers })
    const rows = (await (await request.get(api + '/devices', { headers })).json()).devices
    for (const row of rows) if ([phoneName, desktopName].includes(row.name)) await request.delete(api + '/devices/' + row.id, { headers })
    for (const id of [localId, sharedId]) await request.delete(api + '/sessions/' + id, { headers })
  }
})
