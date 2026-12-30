import { type Browser, type APIRequestContext, devices, expect, test } from '@playwright/test'

const api = '/harness/v1'
const headers = { Authorization: 'Bearer test-token' }

async function paired(browser: Browser, request: APIRequestContext, name: string) {
  const response = await request.post(api + '/devices/pairing', { headers, data: { name, via: 'proxy' } })
  expect(response.ok()).toBe(true)
  const pair = new URL((await response.json()).url)
  const context = await browser.newContext({ ...devices['iPhone 13'], baseURL: test.info().project.use.baseURL })
  const page = await context.newPage()
  await page.goto(pair.pathname + pair.hash)
  await page.getByLabel('Name of this device').fill(name)
  await page.getByRole('button', { name: 'Pair this device' }).click()
  await expect(page.getByLabel('Message', { exact: true })).toBeVisible()
  return page
}

test('two paired devices receive new turns in an open chat without losing drafts', async ({ browser, request, page }) => {
  test.setTimeout(60000)
  const devices = ['First viewer', 'Second viewer']
  const id = (await (await request.post(api + '/sessions', { headers, data: { title: 'Shared test' } })).json()).id
  try {
    const a = await paired(browser, request, devices[0])
    const b = await paired(browser, request, devices[1])
    await page.goto('/#token=test-token')
    await Promise.all([page, a, b].map(async client => {
      if (client !== page) await client.getByLabel('Open the menu').click()
      await client.locator('nav.side').getByRole('button', { name: 'Sessions', exact: true }).click()
      await client.getByTitle('Shared test', { exact: true }).first().click()
      await expect(client.locator('.conversation')).toBeVisible()
    }))
    const draft = b.getByLabel('Message', { exact: true })
    await draft.fill('Only on this phone')
    const message = a.getByLabel('Message', { exact: true })
    await message.fill('Hello from the first phone')
    await message.press('Enter')
    for (const client of [a, page, b]) {
      await expect(client.getByText('You said: Hello from the first phone', { exact: true })).toBeVisible({ timeout: 10000 })
      if (client !== b) await expect(client.getByLabel('Message', { exact: true })).not.toHaveValue('Only on this phone')
    }
    await expect(draft).toHaveValue('Only on this phone')
    await draft.fill('Reply from second phone')
    await draft.press('Enter')
    await expect(a.getByText('You said: Reply from second phone', { exact: true })).toBeVisible({ timeout: 10000 })
    await a.reload()
    await expect(a.getByText('You said: Reply from second phone', { exact: true })).toHaveCount(1)
    await Promise.all([a.context().close(), b.context().close()])
  } finally {
    const rows = (await (await request.get(api + '/devices', { headers })).json()).devices
    for (const row of rows) if (devices.includes(row.name)) await request.delete(api + '/devices/' + row.id, { headers })
    await request.delete(api + '/sessions/' + id, { headers })
  }
})

test('another window changing the startup connection leaves this draft on its own harness', async ({ page, request }) => {
  const settings = api + '/settings'
  const original = (await (await request.get(settings, { headers })).json()).profile
  const profile = 'other-window'
  const path = settings + '/profiles/' + profile
  try {
    expect((await request.put(path, { headers, data: { url: 'ssh://me@box' } })).ok()).toBe(true)
    await page.goto('/#token=test-token')
    const draft = page.getByLabel('Message', { exact: true })
    await draft.fill('Keep this text here')
    expect((await request.patch(settings, { headers, data: { profile } })).ok()).toBe(true)
    const restore = page.getByRole('button', { name: 'Use ' + original + ' for Team' })
    await expect(restore).toBeVisible({ timeout: 9000 })
    await expect(draft).toHaveValue('Keep this text here')
    await restore.click()
    await expect(restore).toHaveCount(0)
    await expect(draft).toHaveValue('Keep this text here')
    expect((await (await request.get(settings, { headers })).json()).profile).toBe(original)
  } finally {
    await request.patch(settings, { headers, data: { profile: original } })
    await request.delete(path, { headers })
  }
})

for (const connected of [false, true]) {
  test('a paired phone edits a shared provider and guides a team in ' + (connected ? 'connected' : 'local') + ' chat', async ({ browser, request, page }, info) => {
    test.setTimeout(80000)
    const profile = 'paired-peer'
    const settings = api + '/settings'
    const original = (await (await request.get(settings, { headers })).json()).profile
    const endpoint = settings + '/providers/second'
    const model = (await (await request.get(settings, { headers })).json()).providers.find((p: { name: string }) => p.name === 'local')
    const source = connected ? '/connect/' + profile + api : api
    const name = 'Team phone'
    const title = 'Build review'
    const invalid: string[] = []
    const sent: string[] = []
    let id = ''
    let mobile: import('@playwright/test').Page | undefined
    try {
      if (connected) {
        expect((await request.put(settings + '/profiles/' + profile, { headers, data: { url: 'ssh://me@box' } })).ok()).toBe(true)
        expect((await request.patch(settings, { headers, data: { profile } })).ok()).toBe(true)
      }
      const made = await request.post(source + '/sessions', { headers, data: { title } })
      expect(made.ok()).toBe(true)
      id = (await made.json()).id
      const phone = mobile = await paired(browser, request, name)
      phone.on('pageerror', e => invalid.push(e.message))
      phone.on('request', r => {
        const path = new URL(r.url()).pathname
        if ((path.includes('/connect/') && /\/(providers|workflows)\b/.test(path)) || /\/(found|sign-in)$/.test(path)) invalid.push(path)
        if (r.method() === 'POST' && path.endsWith('/workflows')) sent.push(r.postDataJSON().chat.session_id)
      })
      await page.goto('/#token=test-token')
      const navigate = async (client: typeof page, label: string) => {
        if (client === phone) await client.getByLabel('Open the menu').click()
        await client.locator('nav.side').getByRole('button', { name: label, exact: true }).click()
      }
      await Promise.all([page, phone].map(async client => {
        await navigate(client, 'Settings')
        await client.locator('button[aria-controls="settings-providers"]').click()
        await expect(client.locator('#settings-providers')).toBeInViewport()
      }))
      const hub = phone.getByRole('region', { name: 'Providers' })
      await hub.getByRole('button', { name: 'Add a provider' }).click()
      const edit = hub.getByRole('form', { name: 'New provider' })
      await expect(edit.getByLabel('Kind').locator('option[value=chatgpt]')).toHaveCount(0)
      await edit.getByLabel('Kind').selectOption('openai-compatible')
      await edit.getByLabel('Name').fill('second')
      await edit.getByLabel('Address').fill(model.base_url)
      await edit.getByRole('button', { name: 'Save and test' }).click()
      const card = hub.getByRole('article', { name: 'Provider second' })
      await expect(card).toContainText('Answers with 2 models')
      const desktopToggle = page.getByRole('switch', { name: 'Use second' })
      await expect(desktopToggle).toBeChecked({ timeout: 12000 })
      await card.getByRole('switch').click()
      await expect(desktopToggle).not.toBeChecked({ timeout: 12000 })
      await desktopToggle.click()
      await expect(card.getByRole('switch')).toBeChecked({ timeout: 12000 })
      await card.getByRole('button', { name: 'Edit second' }).click()
      const form = hub.getByRole('form', { name: 'Edit second' })
      await form.getByLabel('Context window').fill('4096')
      await form.getByRole('button', { name: 'Save and test' }).click()
      await expect(form).toHaveCount(0)
      const updated = (await (await request.get(settings, { headers })).json()).providers
      expect(updated.find((p: { name: string }) => p.name === 'second').context).toBe(4096)
      await card.scrollIntoViewIfNeeded()
      await phone.screenshot({ path: info.outputPath('paired-providers.png') })
      phone.once('dialog', d => d.accept())
      await card.getByRole('button', { name: 'Remove second' }).click()
      await expect(desktopToggle).toHaveCount(0, { timeout: 12000 })
      await Promise.all([page, phone].map(async client => {
        await navigate(client, 'Sessions')
        await client.getByTitle(title, { exact: true }).first().click()
        await expect(client.locator('.conversation')).toBeVisible()
      }))
      await phone.getByRole('button', { name: 'Chat mode', exact: true }).click()
      await phone.getByRole('button', { name: 'Team', exact: true }).click()
      await phone.getByRole('button', { name: 'Team settings' }).click()
      await phone.getByRole('button', { name: 'Add worker' }).click()
      await expect(phone.getByLabel('Parallel workers')).toHaveValue('3')
      await phone.getByRole('button', { name: 'Done' }).click()
      await phone.getByLabel('Message', { exact: true }).fill('Check three builds slowly')
      await phone.getByRole('button', { name: 'Send', exact: true }).click()
      const worker = phone.getByRole('region', { name: 'Worker 1', exact: true })
      await worker.getByRole('button', { name: 'Pause' }).click({ timeout: 12000 })
      await worker.getByLabel('Guide Worker 1').fill('check the tests first')
      await worker.getByRole('button', { name: 'Guide', exact: true }).click()
      await expect(worker).toContainText('check the tests first')
      await expect(page.locator('.chat .wf-pane')).toHaveCount(3, { timeout: 12000 })
      await expect(page.getByRole('region', { name: 'Worker 1' })).toContainText('check the tests first')
      await expect(phone.locator('.chat .wf-pane')).toHaveCount(1)
      expect(await phone.locator('main .scroll').first().evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await phone.screenshot({ path: info.outputPath('paired-team.png') })
      await phone.reload()
      await expect(worker).toContainText('check the tests first', { timeout: 12000 })
      await worker.getByRole('button', { name: 'Resume' }).click()
      await expect(worker).toContainText('Revision 1 · Applied', { timeout: 22000 })
      for (const client of [phone, page]) {
        await expect(client.locator('.chat .wf-answer')).toContainText('Revised build verified.', { timeout: 27000 })
        await expect(client.locator('.chat-team')).toHaveCount(1)
      }
      expect(sent).toEqual([id])
      expect(invalid).toEqual([])
    } finally {
      await mobile?.context().close()
      const rows = (await (await request.get(api + '/devices', { headers })).json()).devices
      for (const row of rows) if (row.name === name) await request.delete(api + '/devices/' + row.id, { headers })
      if (id) await request.delete(source + '/sessions/' + id, { headers })
      await request.delete(endpoint, { headers })
      if (connected) {
        await request.patch(settings, { headers, data: { profile: original } })
        await request.delete(settings + '/profiles/' + profile, { headers })
      }
    }
  })
}
