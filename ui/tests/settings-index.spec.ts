import { expect, test } from '@playwright/test'

// Settings: an index of its parts, the way to a model provider from Connections, and Add a device that says what
// is missing instead of hiding.
test('the settings have an index, lead to model providers, and say what a device needs', async ({ page }) => {
  await page.goto('/#token=test-token')
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
  const index = page.getByRole('navigation', { name: 'Parts of the settings' })
  for (const name of ['Appearance', 'Devices', 'Connections', 'Assistants', 'Tool servers', 'Web search', 'Pictures', 'Keyboard'])
    await expect(index.getByRole('button', { name, exact: true })).toBeVisible()
  await index.getByRole('button', { name: 'Keyboard', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Keyboard' })).toBeInViewport()

  await expect(page.getByText('To use OpenAI, Claude, Gemini or another AI service directly, add it as a model provider.')).toBeVisible()
  await page.getByRole('button', { name: 'Add a model provider' }).click()
  await expect(page.getByRole('heading', { name: 'Models', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save' }).first()).toBeVisible()
})

test('searching the settings and jumping between sections keeps drafts until cancelled', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/#token=test-token')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const index = page.getByRole('navigation', { name: 'Parts of the settings' })
  const search = index.getByRole('searchbox')
  await search.fill('MCP')
  await expect(index.getByRole('button')).toHaveText('Tool servers')
  await search.press('Enter')
  await expect(page.locator('#settings-tool-servers')).toBeFocused()
  await expect(search).toHaveValue('')
  const add = page.getByRole('button', { name: 'Add a server' })
  await add.click()
  const command = page.getByLabel('Command or address')
  await command.fill('example-tool')
  await search.fill('missing-section')
  await expect(index.getByRole('status')).toHaveText('No matching settings')
  await search.press('Escape')
  await index.getByRole('button', { name: 'Pictures' }).click()
  await expect(page.locator('#settings-pictures')).toBeInViewport()
  await expect(index.locator('[aria-current=location]')).toHaveText('Pictures')
  await index.getByRole('button', { name: 'Tool servers' }).click()
  await expect(command).toHaveValue('example-tool')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(add).toHaveAttribute('aria-expanded', 'false')
  await expect(command).toHaveCount(0)
})

test('the settings index stays in reach above the controls in a narrow window', async ({ page }) => {
  // The index must work even if the device list is still on its way.
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/harness/v1/devices', async route => { await pending; await route.continue() })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#token=test-token')
  await page.getByLabel('Open the menu').click()
  await page.locator('nav.side').getByRole('button', { name: 'Settings' }).click()
  const index = page.getByRole('navigation', { name: 'Parts of the settings' })
  const search = index.getByRole('searchbox')
  await search.fill('Tailscale')
  try {
    await index.getByRole('button', { name: 'Devices' }).click()
    await expect(page.locator('#settings-devices')).toBeFocused()
  } finally {
    release()
  }
  await expect(page.getByRole('button', { name: 'Add a device' })).toBeVisible()
  await expect(page.locator('#settings-devices')).toBeFocused()
  await expect(page.locator('#settings-devices')).toBeInViewport()
  await expect(index.locator('[aria-current=location]')).toHaveText('Devices')
  await expect(index).toBeInViewport()
  const box = (await index.boundingBox())!
  expect((await page.locator('#settings-devices').boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height)
  await index.getByRole('button', { name: 'Connections' }).click()
  await page.getByRole('button', { name: 'Add a connection' }).click()
  await expect(index.locator('[aria-current=location]')).toHaveText('Connections')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add a connection' })).toHaveAttribute('aria-expanded', 'false')
  await index.getByRole('button', { name: 'Keyboard' }).click()
  await expect(page.locator('#settings-keyboard')).toBeInViewport()
  await expect(index.getByRole('button', { name: 'Keyboard' })).toBeInViewport()
  expect(await page.locator('.main > .scroll').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('Add a device says what is missing when no way in is set up, and a failure is shown', async ({ page }) => {
  // As a harness without a proxy address, and with Tailscale off, answers.
  let answer: { status: number; json: object } = { status: 200, json: { devices: [], public_url: null, enabled: false, addresses: [] } }
  await page.route('**/harness/v1/devices', route => route.fulfill(answer))
  await page.goto('/#token=test-token')
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Add a device' }).click()
  await expect(page.getByText(/Before a device can be added/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use Tailscale' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make a code' })).toHaveCount(0)

  answer = { status: 500, json: { error: { code: 'broken', message: 'the devices could not be read' } } }
  await page.reload()
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Devices' })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'Devices cannot be shown' })).toBeVisible()
})

const headers = { Authorization: 'Bearer test-token' }
const connect = async (page: import('@playwright/test').Page, name: string) => {
  await page.locator('.conn').click()
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  // The window is drawn anew for the other harness; a page chosen before that would be lost.
  await expect(page.getByRole('button', { name: name === 'Local Harness' ? /^Running/ : `Connected: ${name}` }).first()).toBeVisible()
}

test('the devices of an SSH connection are those of the harness on that computer', async ({ page, request }) => {
  await request.put('/harness/v1/settings/profiles/devices-box', { headers, data: { url: 'ssh://me@box' } })
  try {
    await page.goto('/#token=test-token')
    await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Devices', exact: true })).toBeVisible()
    await connect(page, 'devices-box')
    await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
    // Asked of goolux on that computer, through the tunnel: it has no way in for devices yet, so Add a device says what it needs.
    await expect(page.getByRole('heading', { name: 'Devices that use the harness on box' })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Add a device' }).click()
    await expect(page.getByText(/Before a device can be added/)).toBeVisible()
    await connect(page, 'Local Harness')
  } finally {
    await request.delete('/harness/v1/settings/profiles/devices-box', { headers })
  }
})

test('a harness reached over https pairs its devices itself, and the page says so', async ({ page, request }) => {
  await request.put('/harness/v1/settings/profiles/devices-far', { headers, data: { url: 'https://harness.example.org' } })
  // That harness is not there: it is stood for here by one that tells what it is (this one's /info) and answers nothing else.
  const info = await (await request.get('/harness/v1/info', { headers })).json()
  const asked: string[] = []
  await page.route('**/connect/devices-far/**', route => {
    asked.push(route.request().url())
    return route.request().url().includes('/harness/v1/info') ? route.fulfill({ json: { ...info, name: 'far' } })
      : route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'not here' } } })
  })
  try {
    await page.goto('/#token=test-token')
    await connect(page, 'devices-far')
    await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('note').filter({ hasText: 'You are connected to devices-far, over https' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add a device' })).toHaveCount(0)
    expect(asked.filter(u => u.includes('/harness/v1/devices'))).toEqual([])
  } finally {
    await request.delete('/harness/v1/settings/profiles/devices-far', { headers })
  }
})
