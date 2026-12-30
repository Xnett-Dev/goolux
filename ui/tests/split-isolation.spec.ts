import { type Page, expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const api = '/harness/v1'
const headers = { Authorization: 'Bearer test-token' }
const prompts = ['Alpha until I stop it', 'Bravo review', 'Charlie review', 'Delta review']
const models = ['qwen3-coder:30b', 'small-model:4b', 'qwen3-coder:30b', 'small-model:4b']

async function fourChats(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/#token=test-token')
  await expect(page.getByTitle(/^[1-9]\d* models? available$/)).toBeVisible({ timeout: 15_000 })
  const panes = page.getByRole('group', { name: /^Chat pane:/ })
  const split = async (below: boolean) => {
    await page.getByRole('tablist', { name: 'Open sessions' }).getByRole('button', { name: 'Split this pane' }).click()
    await page.locator('.tabbar .menu').getByRole('button', { name: 'Chat', exact: true }).nth(below ? 1 : 0).click()
  }
  await split(false)
  await split(true)
  await panes.first().getByLabel('Message', { exact: true }).click()
  await split(true)
  await expect(panes).toHaveCount(4)
  return panes
}

for (const connected of [false, true]) {
  test('four split chats keep independent drafts, sends and models in ' + (connected ? 'connected' : 'standalone') + ' mode', async ({ page, request }) => {
    test.setTimeout(75_000)
    const profile = 'split-box'
    const profilePath = api + '/settings/profiles/' + profile
    const base = connected ? '/connect/' + profile + api : api
    const previous = await (await request.get(api + '/settings', { headers })).json()
    const extra = 'split-extra'
    const reviewer = 'split-reviewer'
    const reviewerPath = base + '/settings/agents/' + reviewer
    const catalog = models.map((model, i) => ({ model, provider: !connected && i >= 2 ? extra : 'local' }))
    const endpoint = readFileSync(join(process.env.GOOLUX_UI_HOME!, 'model-url'), 'utf8').trim()
    const provider = { kind: 'openai-compatible', base_url: endpoint }
    const ids = new Map<string, string>()
    const tasks = new Map<string, string>()
    const cancels: string[] = []
    const sent: string[] = []
    page.on('request', r => {
      const path = new URL(r.url()).pathname
      if (r.method() !== 'POST') return
      if (path.endsWith('/cancel')) cancels.push(path)
      if (path.endsWith('/messages')) {
        const text = r.postDataJSON().text
        sent.push(text)
        ids.set(text, path.split('/').at(-2)!)
      }
    })
    page.on('response', async response => {
      if (response.request().method() !== 'POST' || !response.url().endsWith('/messages') || !response.ok()) return
      const task = await response.json()
      tasks.set(task.session_id, task.id)
    })
    try {
      if (connected) {
        expect((await request.put(profilePath, { headers, data: { url: 'ssh://me@box' } })).ok()).toBe(true)
        expect((await request.put(base + '/settings/providers/local', { headers, data: provider })).ok()).toBe(true)
        expect((await request.patch(api + '/settings', { headers, data: { profile } })).ok()).toBe(true)
      } else {
        // Two catalogues advertise the same two names on the scripted test server.
        expect((await request.put(api + '/settings/providers/' + extra, { headers, data: provider })).ok()).toBe(true)
      }
      expect((await request.put(reviewerPath, {
        headers, data: { title: 'Split reviewer', instructions: 'Review the fixture.' }
      })).ok()).toBe(true)
      const panes = await fourChats(page)
      const bound = page.locator('.tile[data-kind="chat"][data-session-id]')
      await expect(bound).toHaveCount(4, { timeout: 15_000 })
      const original = await bound.evaluateAll(tiles => tiles.map(tile => tile.getAttribute('data-session-id')!))
      expect(original.every(Boolean)).toBe(true)
      expect(new Set(original).size).toBe(4)
      if (connected) await expect(page.getByText('Connected Mode')).toBeVisible()
      const input = (i: number) => panes.nth(i).getByLabel('Message', { exact: true })
      const picker = (i: number) => panes.nth(i).getByRole('button', { name: 'Model', exact: true })
      const chat = (i: number) => page.getByRole('group', { name: 'Chat pane: ' + prompts[i], exact: true })
      await panes.nth(2).getByLabel('Assistant and folder').click()
      await panes.nth(2).getByRole('button', { name: 'Split reviewer', exact: true }).click()
      await expect.poll(async () => (await (await request.get(base + '/sessions/' + original[2], { headers })).json()).agent).toBe(reviewer)
      for (const [i, text] of prompts.entries()) {
        await picker(i).click()
        await panes.nth(i).locator('.composer .menu button').filter({ hasText: models[i] }).filter({ hasText: catalog[i].provider + ' · local' }).click()
        await input(i).fill(text)
        await expect(input(i)).toBeFocused()
      }
      for (const [i, text] of prompts.entries()) {
        await expect(input(i)).toHaveValue(text)
        await expect(picker(i)).toHaveText(catalog[i].model)
      }

      // Hold the actual requests until all four composers are sending. Never fabricate a response.
      let release!: () => void
      const ready = new Promise<void>(resolve => { release = resolve })
      await page.route('**/harness/v1/sessions/*/messages', async route => { await ready; await route.continue() })
      try {
        for (let i = 0; i < 4; i++) await input(i).press('Enter')
        await expect.poll(() => sent.length, { timeout: 15_000 }).toBe(4)
        expect(prompts.map(text => ids.get(text))).toEqual(original)
      } finally { release() }

      await expect.poll(() => tasks.size, { timeout: 15_000 }).toBe(4)
      expect(new Set(tasks.values()).size).toBe(4)
      await expect(chat(0).getByText(/word5 /).first()).toBeVisible({ timeout: 15_000 })
      await chat(0).getByRole('button', { name: 'Stop', exact: true }).click()
      await expect(chat(0).getByText('Stopped', { exact: true })).toBeVisible({ timeout: 15_000 })
      const check = async () => {
        for (const [i, text] of prompts.entries()) {
          await expect(chat(i)).toHaveAttribute('data-session-id', original[i], { timeout: 15_000 })
          await expect(chat(i).locator('.turn .ask')).toHaveText([text], { timeout: 15_000 })
          await expect(chat(i).getByRole('button', { name: 'Model', exact: true })).toHaveText(models[i])
          if (i) await expect(chat(i)).toContainText('You said: ' + text, { timeout: 15_000 })
        }
      }
      await check()
      await page.screenshot({ path: 'test-results/four-' + (connected ? 'connected' : 'local') + '.png' })
      await chat(1).getByLabel('Message', { exact: true }).press('Control+f')
      const find = chat(1).getByRole('search')
      await expect(page.getByRole('search')).toHaveCount(1)
      await find.getByRole('textbox').fill('Charlie')
      await expect(find.getByRole('status')).toHaveText('Not found')
      await find.getByRole('textbox').fill('Bravo')
      await expect(find.getByRole('status')).toHaveText(/1 of /)
      await find.getByRole('textbox').press('Escape')
      await chat(2).getByRole('button', { name: 'Close this pane' }).click()
      await expect(panes).toHaveCount(3)
      await page.getByRole('button', { name: 'Reopen what was closed' }).click()
      await check()
      await page.reload()
      await check()
      for (const [i, text] of prompts.entries()) {
        const session = await (await request.get(base + '/sessions/' + original[i], { headers })).json()
        expect(session.agent === reviewer).toBe(i === 2)
        expect(session.model).toBe(catalog[i].provider + '/' + catalog[i].model)
        expect(session.turns).toMatchObject([{ id: tasks.get(original[i]), request: text, status: i ? 'completed' : 'cancelled' }])
        if (!i) expect(cancels).toEqual([base + '/tasks/' + session.turns[0].id + '/cancel'])
      }
      expect(sent.sort()).toEqual([...prompts].sort())
    } finally {
      await request.delete(reviewerPath, { headers })
      if (connected) {
        await request.patch(api + '/settings', { headers, data: { profile: previous.profile } })
        await request.delete(profilePath, { headers })
      } else await request.delete(api + '/settings/providers/' + extra, { headers })
    }
  })
}

test('attachments, access and unsent edits follow their own chat through zoom and replacement', async ({ page, request }) => {
  test.setTimeout(60_000)
  const path = readFileSync(join(process.env.GOOLUX_UI_HOME!, 'project-path'), 'utf8').trim()
  const opened = await request.post(api + '/workspaces', { headers, data: { path } })
  expect(opened.ok()).toBe(true)
  const workspace = await opened.json()
  const panes = await fourChats(page)
  await expect(page.locator('.tile[data-session-id]')).toHaveCount(4)
  const all = await panes.evaluateAll(tiles => tiles.map(tile => tile.getAttribute('data-session-id')!))
  const original = page.locator('.tile[data-session-id="' + all[0] + '"]')
  const draft = 'Keep this pending'
  const message = original.getByLabel('Message', { exact: true })
  await message.fill(draft)
  await original.locator('input[type=file]:not([accept])').setInputFiles({
    name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic attachment')
  })
  const file = page.getByRole('button', { name: 'Remove brief.txt' })
  await expect(file).toHaveCount(1)
  await original.getByRole('button', { name: 'Maximise this pane' }).click()
  await expect(message).toHaveValue(draft)
  await expect(file).toBeVisible()
  await original.getByLabel('Assistant and folder').click()
  await original.getByRole('button', { name: /^demo-project/ }).click()
  const access = original.getByRole('button', { name: 'Files and commands', exact: true })
  await access.click()
  await original.getByRole('button', { name: /^Read only/ }).click()
  await expect(access).toHaveAttribute('title', /Read only/)
  await original.getByRole('button', { name: 'Back to all panes' }).click()
  const get = async (id: string) => (await request.get(api + '/sessions/' + id, { headers })).json()
  expect((await get(all[0])).settings.mode).toBe('read')
  for (const id of all.slice(1)) {
    const session = await get(id)
    expect(session.settings.mode).toBeFalsy()
    expect(session.workspace).toBeFalsy()
  }
  const folders = await (await request.get(api + '/workspaces', { headers })).json()
  expect(folders.workspaces.find((w: { id: string }) => w.id === workspace.id).mode).toBe(workspace.mode)
  await original.getByRole('button', { name: 'Split this pane' }).click()
  await original.getByRole('button', { name: 'New session here' }).click()
  await expect(original).toHaveCount(0)
  await expect(page.locator('.tile[data-session-id]')).toHaveCount(4)
  await expect(file).toHaveCount(0)
  await expect(panes.getByLabel('Message', { exact: true })).toHaveCount(4)
  expect(await panes.getByLabel('Message', { exact: true }).evaluateAll(boxes => boxes.map(b => (b as HTMLTextAreaElement).value))).toEqual(['', '', '', ''])
  await page.getByRole('button', { name: 'Reopen what was closed' }).click()
  await expect(message).toHaveValue(draft)
  await expect(original.getByRole('button', { name: 'Remove brief.txt' })).toBeVisible()
  await expect(file).toHaveCount(1)
  const saved = await page.evaluate(() => JSON.stringify(localStorage))
  expect(saved).not.toContain(draft)
  expect(saved).not.toContain('brief.txt')
  expect(saved).not.toContain('Synthetic attachment')
})

test('a delayed failure stays in its originating pane after focus and tab changes', async ({ page }) => {
  test.setTimeout(45_000)
  await page.setViewportSize({ width: 1680, height: 1000 })
  await page.goto('/#token=test-token')
  const initial = page.getByLabel('Message', { exact: true })
  await initial.fill('First unsent')
  const split = page.getByRole('tablist', { name: 'Open sessions' }).getByRole('button', { name: 'Split this pane' })
  const choose = async (name: string) => {
    await split.click()
    await page.locator('.tabbar .menu').getByRole('button', { name, exact: true }).click()
  }
  await choose('Chat on the left')
  const panes = page.locator('.tile[data-session-id]')
  await expect(panes).toHaveCount(2)
  const input = (i: number) => panes.nth(i).getByLabel('Message', { exact: true })
  await expect(input(1)).toHaveValue('First unsent')
  await input(0).fill('Second unsent')
  await choose('Chat above')
  await expect(panes).toHaveCount(3)
  await expect(input(0)).toHaveValue('')
  await expect(input(1)).toHaveValue('Second unsent')
  await expect(input(2)).toHaveValue('First unsent')
  const id = await panes.nth(1).getAttribute('data-session-id')
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  const path = api + '/sessions/' + id + '/messages'
  let requests = 0
  await page.route('**' + path, async route => {
    requests++
    await ready
    await route.fulfill({ status: 503, json: { error: { message: 'Unavailable test worker' } } })
  })
  try {
    await input(1).press('Enter')
    await expect.poll(() => requests).toBe(1)
    await input(2).click()
    await page.getByRole('button', { name: 'New tab' }).click()
    await initial.fill('Third unsent')
  } finally { release() }
  await expect(initial).toHaveValue('Third unsent')
  await page.getByRole('tablist', { name: 'Open sessions' }).getByRole('tab').first().click()
  await expect(panes.nth(1).getByRole('alert')).toContainText('Unavailable test worker')
  await expect(page.getByText('Unavailable test worker', { exact: false })).toHaveCount(1)
  await expect(input(1)).toHaveValue('Second unsent')
  await expect(input(2)).toHaveValue('First unsent')
  expect(requests).toBe(1)
})
