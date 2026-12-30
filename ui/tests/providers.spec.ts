import { type Page, expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const headers = { Authorization: 'Bearer test-token' }
const api = '/harness/v1'
const endpoint = () => readFileSync(join(process.env.GOOLUX_UI_HOME!, 'model-url'), 'utf8').trim()
const providers = (page: Page) => page.getByRole('region', { name: 'Providers', exact: true })
const settings = async (page: Page) => {
  await page.locator('nav.side').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('navigation', { name: 'Parts of the settings' }).getByRole('button', { name: 'Providers' }).click()
  await expect(page.locator('#settings-providers')).toBeInViewport()
  return providers(page)
}

test('desktop providers stay separate from the connected harness, even for equal model IDs', async ({ page, request }, testInfo) => {
  test.setTimeout(60000)
  const profile = 'provider-box'
  const remote = `/connect/${profile}${api}`
  const there = `${api}/settings/profiles/${profile}`
  const provider = `${api}/settings/providers/backup`
  const before = await (await request.get(`${api}/settings`, { headers })).json()
  expect((await request.put(there, { headers, data: { url: 'ssh://me@box' } })).ok()).toBe(true)
  const requests: string[] = []
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/connect/') && path.includes('/providers')) requests.push(path)
  })
  try {
    expect((await request.put(`${remote}/settings/providers/lab`, { headers, data: { kind: 'openai-compatible', base_url: endpoint() } })).ok()).toBe(true)
    await page.goto('/#token=test-token')
    await expect(page.getByText('Standalone Mode')).toBeVisible()
    const hub = await settings(page)
    await expect(hub.getByRole('article', { name: 'Provider local' })).toContainText(/\d+ ms/)
    await page.locator('.conn').click()
    await page.getByRole('button', { name: /^provider-box/ }).click()
    await expect(page.getByText('Connected Mode')).toBeVisible()
    await settings(page)
    await hub.getByRole('button', { name: 'Add a provider' }).click()
    const form = hub.getByRole('form', { name: 'New provider' })
    await form.getByLabel('Kind').selectOption('openai-compatible')
    await form.getByLabel('Name').fill('local')
    await expect(form.getByRole('button', { name: 'Save and test' })).toBeDisabled()
    await form.getByLabel('Name').fill('backup')
    await form.getByLabel('Address').fill(endpoint())
    await form.getByRole('button', { name: 'Save and test' }).click()
    const row = hub.getByRole('article', { name: 'Provider backup' })
    await expect(row).toContainText('Answers with 2 models')
    await expect(row).toContainText('Available')
    await hub.getByRole('button', { name: 'Refresh' }).click()
    await expect(hub.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
    await hub.getByLabel('For new sessions').selectOption('backup/small-model:4b')
    await expect(row).toContainText('Default')
    await page.locator('main').screenshot({ path: testInfo.outputPath('providers-connected.png') })
    await hub.getByRole('button', { name: 'Browse models' }).click()
    await page.getByLabel('Search models').fill('qwen3-coder')
    const desktop = hub.getByRole('region', { name: 'Desktop models' })
    await expect(desktop).toContainText('backup/qwen3-coder:30b')
    await expect(desktop).toContainText('local/qwen3-coder:30b')
    await expect(desktop).not.toContainText('small-model:4b')
    await expect(desktop.getByRole('button', { name: 'Use', exact: true })).toHaveCount(0)
    const lab = hub.getByRole('region', { name: `${profile} models` })
    await expect(lab).toContainText('lab/qwen3-coder:30b')
    await expect(lab).not.toContainText('backup/')
    await expect(lab.locator('.item').filter({ hasText: 'lab/qwen3-coder' }).getByRole('button', { name: 'Use' })).toBeVisible()
    await lab.scrollIntoViewIfNeeded()
    await page.locator('main').screenshot({ path: testInfo.outputPath('catalogs-connected.png') })
    await page.locator('.conn').click()
    await page.getByRole('button', { name: /^Local Harness/ }).click()
    await expect(page.getByText('Standalone Mode')).toBeVisible()
    await settings(page)
    await expect(hub.getByLabel('For new sessions')).toHaveValue('backup/small-model:4b')
    const enabled = row.getByRole('switch')
    await enabled.click()
    await expect(enabled).not.toBeChecked()
    await expect(row).toContainText('Disabled')
    await expect(row.getByRole('button', { name: 'Test' })).toBeDisabled()
    await expect(hub.getByLabel('For new sessions')).toContainText('unavailable')
    await enabled.click()
    await expect(enabled).toBeChecked()
    await expect(row).toContainText('Available')
    await hub.getByLabel('For new sessions').selectOption('auto')
    await expect(row).not.toContainText('Default')
    await row.getByRole('button', { name: 'Edit backup' }).click()
    const edit = hub.getByRole('form', { name: 'Edit backup' })
    await expect(edit.getByLabel('Name')).toBeDisabled()
    await edit.getByLabel('Context window').fill('4096')
    await edit.getByRole('button', { name: 'Save and test' }).click()
    await expect(row).toContainText('Answers with 2 models')
    const updated = await (await request.get(`${api}/settings`, { headers })).json()
    expect(updated.providers.find((p: { name: string }) => p.name === 'backup').context).toBe(4096)
    page.once('dialog', d => d.accept())
    await row.getByRole('button', { name: 'Remove backup' }).click()
    await expect(row).toHaveCount(0)
    await expect(hub.getByLabel('For new sessions')).not.toContainText('backup/')
    expect(requests).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await request.patch(`${api}/settings`, { headers, data: { profile: before.profile, default_model: before.default_model } })
    await request.delete(provider, { headers })
    await request.delete(`${remote}/settings/providers/lab`, { headers })
    await request.delete(there, { headers })
  }
})

test('provider errors stay visible and narrow settings fit the viewport', async ({ page }) => {
  await page.route('**/settings/providers/local/test', route => route.fulfill({ json: { ok: false, problem: 'Model service paused' } }))
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#token=test-token')
  await page.getByLabel('Open the menu').click()
  const hub = await settings(page)
  const row = hub.getByRole('article', { name: 'Provider local' })
  await row.getByRole('button', { name: 'Test' }).click()
  await expect(row.getByRole('alert')).toHaveText('Model service paused')
  await hub.getByRole('button', { name: /^OpenAI API/ }).click()
  const form = hub.getByRole('form')
  await expect(form.getByLabel('API key')).toHaveAttribute('type', 'password')
  await form.getByLabel('Kind').selectOption('chatgpt')
  await expect(form.getByLabel(/API key|Address/)).toHaveCount(0)
  await expect(form.getByRole('button', { name: 'Continue with ChatGPT' })).toBeVisible()
  expect(await hub.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})


test('a saved provider key is never returned and can be cleared separately', async ({ page, request }) => {
  const name = 'test-credentials'
  const path = `${api}/settings/providers/${name}`
  const key = randomUUID()
  try {
    await page.goto('/#token=test-token')
    const hub = await settings(page)
    await hub.getByRole('button', { name: 'Add a provider' }).click()
    const form = hub.getByRole('form')
    await form.getByLabel('Kind').selectOption('openai-compatible')
    await form.getByLabel('Name').fill(name)
    await form.getByLabel('Address').fill(endpoint())
    await form.getByLabel('API key').fill(key)
    await form.getByRole('button', { name: 'Save and test' }).click()
    const card = hub.getByRole('article', { name: `Provider ${name}` })
    await expect(card).toContainText('key stored')
    for (const route of ['/providers', '/settings']) {
      const reply = await request.get(api + route, { headers })
      expect(reply.ok()).toBe(true)
      expect((await reply.text()).includes(key)).toBe(false)
    }
    await card.getByRole('button', { name: `Edit ${name}` }).click()
    await expect(form.getByLabel('API key')).toHaveValue('')
    await form.getByLabel('Clear stored key').check()
    await form.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(card).not.toContainText('key stored')
    await expect(card).toContainText('Available')
  } finally {
    await request.delete(path, { headers })
  }
})

test('a paired device can see shared providers and choose the server default', async ({ page, request }) => {
  const name = 'Catalog viewer'
  const original = (await (await request.get(api + '/settings', { headers })).json()).default_model
  const result = await request.post(`${api}/devices/pairing`, { headers, data: { name, via: 'proxy' } })
  expect(result.ok()).toBe(true)
  const pair = new URL((await result.json()).url)
  const providersRequested: string[] = []
  page.on('request', r => {
    const path = new URL(r.url()).pathname
    if (path.includes('/providers')) providersRequested.push(path)
  })
  try {
    await page.goto(pair.pathname + pair.hash)
    await page.getByLabel('Name of this device').fill(name)
    await page.getByRole('button', { name: 'Pair this device' }).click()
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible()
    await page.locator('nav.side').getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'This device' })).toBeVisible()
    await page.getByRole('button', { name: 'Providers', exact: true }).click()
    await expect(page.locator('#settings-providers')).toBeInViewport()
    await expect(providers(page).getByRole('article', { name: 'Provider local' })).toBeVisible()
    const select = providers(page).getByRole('combobox', { name: /For new sessions/ })
    await select.selectOption('local/qwen3-coder:30b')
    await expect(select).toHaveValue('local/qwen3-coder:30b')
    await expect.poll(async () => (await (await request.get(api + '/settings', { headers })).json()).default_model).toBe('local/qwen3-coder:30b')
    await request.patch(api + '/settings', { headers, data: { default_model: original } })
    await expect(select).toHaveValue(original, { timeout: 10000 })
    await expect(page.getByRole('button', { name: 'Add a model provider' })).toBeVisible()
    await page.locator('nav.side').getByRole('button', { name: 'Models', exact: true }).click()
    await expect(providers(page)).toContainText('local/qwen3-coder:30b')
    await expect(page.getByRole('button', { name: 'Add a provider' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Assign roles' })).toHaveCount(0)
    await expect(page.getByLabel('Only local models')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add profiles' })).toHaveCount(0)
    expect(providersRequested.length).toBeGreaterThan(0)
    expect(providersRequested.every(path => path.endsWith(api + '/providers'))).toBe(true)

    // An older pairing host still offers its read-only inventory and shared default.
    await page.route('**/harness/v1/info', async route => {
      const response = await route.fetch()
      const json = await response.json()
      json.capabilities = json.capabilities.filter((c: string) => !c.startsWith('paired_'))
      await route.fulfill({ response, json })
    })
    await page.reload()
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Chat mode', exact: true })).toHaveCount(0)
    await settings(page)
    await expect(providers(page).getByRole('article', { name: 'Provider local' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add a provider' })).toHaveCount(0)
  } finally {
    const { devices } = await (await request.get(`${api}/devices`, { headers })).json()
    const device = devices.find((d: { name: string }) => d.name === name)
    if (device) await request.delete(`${api}/devices/${device.id}`, { headers })
  }
})

test('Ops Center supplies the chat catalog while role assignments use desktop providers', async ({ page, request }, info) => {
  const profile = 'ops-catalog'
  const path = `${api}/settings/profiles/${profile}`
  const remote = `/connect/${profile}${api}`
  const original = await (await request.get(api + '/settings', { headers })).json()
  const localInfo = await (await request.get(api + '/info', { headers })).json()
  const requested: string[] = []
  await page.route(`**/connect/${profile}/**`, route => {
    const url = new URL(route.request().url())
    const resource = url.pathname.slice(remote.length + 1)
    requested.push(resource)
    const responses: Record<string, object> = {
      info: { ...localInfo, name: 'Ops Center', server: 'ops-center', capabilities: ['agents', 'sessions'] },
      agents: { agents: [{ name: 'reviewer', title: 'Reviewer' }] },
      models: { models: [{ provider: 'Router', id: 'review-model', name: 'router/review-model', local: false }] },
    }
    return route.fulfill({ json: responses[resource] ?? { [resource]: [] } })
  })
  try {
    expect((await request.put(path, { headers, data: { url: 'https://harness.example.org' } })).ok()).toBe(true)
    expect((await request.patch(api + '/settings', { headers, data: { profile } })).ok()).toBe(true)
    await page.goto('/#token=test-token')
    const hub = await settings(page)
    await expect(hub).toContainText('Ops Center · Active · 1 model')
    await expect(hub.getByLabel('For new sessions')).not.toContainText('review-model')
    await hub.getByRole('button', { name: 'Browse models' }).click()
    const catalog = hub.getByRole('region', { name: `${profile} models` })
    await expect(catalog).toContainText('router/review-model')
    await expect(catalog.getByRole('button', { name: 'Use' })).toBeVisible()
    await page.getByLabel('Search models').scrollIntoViewIfNeeded()
    await page.locator('main').screenshot({ path: info.outputPath('ops-catalog.png') })
    await hub.getByRole('button', { name: 'Assign roles' }).click()
    await expect(page.getByRole('heading', { name: 'Agent workflow' })).toBeVisible()
    await page.getByRole('button', { name: 'Choose model for Coordinator' }).click()
    await expect(page.locator('.wf-matches')).toContainText('local/small-model:4b')
    await expect(page.locator('.wf-matches')).not.toContainText('router/review-model')
    expect(requested.filter(p => /^(providers|workflows|settings)/.test(p))).toEqual([])
  } finally {
    await request.patch(api + '/settings', { headers, data: { profile: original.profile } })
    await request.delete(path, { headers })
  }
})
