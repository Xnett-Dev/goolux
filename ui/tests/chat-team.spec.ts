import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Page, test, expect } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const message = (page: Page) => page.getByLabel('Message', { exact: true })
async function send(page: Page, text: string) {
  await message(page).fill(text)
  await expect(button(page, 'Send')).toBeEnabled()
  await message(page).press('Enter')
}
async function mode(page: Page, name: string) {
  await button(page, 'Chat mode').click()
  await button(page, name).click()
}
async function start(page: Page) {
  await page.goto('/#token=test-token')
  await expect(button(page, 'Chat mode')).toContainText('Single')
  await expect(page.locator('button.nav[title="Agent workflow"]')).toHaveCount(0)
  await send(page, 'Start a build review')
  await expect(page.locator('.chat')).toContainText('You said: Start a build review', { timeout: 15000 })
}

test('guide a worker in this chat, reconnect and get its revised result once', async ({ page }, info) => {
  test.setTimeout(75000)
  const submissions: string[] = []
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/workflows')) submissions.push(r.postDataJSON().chat.session_id) })
  await page.setViewportSize({ width: 1920, height: 1080 })
  const session = page.waitForResponse(r => r.url().endsWith('/sessions') && r.request().method() === 'POST')
  await start(page)
  const id = (await (await session).json()).id
  await mode(page, 'Team')
  await message(page).fill('Summarize three checks')
  await expect(page.locator('.team-notice')).toContainText('2 workers')
  await button(page, 'Coordinator model').click()
  await page.locator('.composer .menu button').filter({ hasText: 'local/qwen3-coder:30b' }).first().click()
  await button(page, 'Team settings').click()
  await button(page, 'Add worker').click()
  await expect(page.getByLabel('Parallel workers')).toHaveValue('3')
  await page.screenshot({ path: info.outputPath('settings.png') })
  await button(page, 'Done').click()
  await send(page, 'Check three builds slowly')
  const workers = page.locator('.chat .wf-pane')
  await expect(workers).toHaveCount(3, { timeout: 12000 })
  expect(new Set(await workers.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-agent')))).size).toBe(3)
  await expect(page.locator('.wf-roster')).toContainText('Worker 2')
  const first = page.getByRole('region', { name: 'Worker 1', exact: true })
  await first.getByRole('button', { name: 'Pause' }).click()
  await first.getByLabel('Guide Worker 1').fill('check the tests first')
  await first.getByRole('button', { name: 'Guide', exact: true }).click()
  await expect(first).toContainText('check the tests first')
  await expect(page.locator('.chat')).toContainText('Start a build review')
  await expect(page.locator('.chat-team')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('team-desktop.png') })
  const grip = page.getByRole('separator', { name: 'Coordinator width' })
  await grip.press('ArrowRight')
  await expect(grip).toHaveAttribute('aria-valuenow', '37')
  await first.getByTitle('Maximize Worker 1').click()
  await expect(workers).toHaveCount(1)
  await first.getByTitle('Restore Worker 1').click()
  const other = page.getByLabel('Guide Worker 2')
  await other.fill('Keep this draft')
  await page.getByTitle('Close Worker 2 panel').click()
  await expect(workers).toHaveCount(2)
  await page.locator('.wf-tabs button').filter({ hasText: 'Worker 2' }).click()
  await expect(workers.nth(1)).toBeFocused()
  await expect(other).toHaveValue('Keep this draft')
  await page.reload()
  await expect(first).toContainText('check the tests first', { timeout: 12000 })
  await first.getByRole('button', { name: 'Resume' }).click()
  await expect(first).toContainText(/Revision 1 · Applied/, { timeout: 22000 })
  await expect(page.locator('.chat .wf-answer')).toContainText('Revised build verified.', { timeout: 27000 })
  await page.screenshot({ path: info.outputPath('team-result.png') })
  await page.reload()
  await expect(page.locator('.chat .wf-answer')).toContainText('Revised build verified.')
  expect(submissions).toEqual([id])
  await mode(page, 'Single')
  await send(page, 'Continue review')
  await expect(page.locator('.chat')).toContainText('You said: Continue review')
  await expect(page.locator('.chat-team')).toHaveCount(1)
})

test('Auto keeps a short request single and splits independent tasks on the same screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await start(page)
  const lookups: string[] = []
  page.on('request', r => { if (/\/(providers|workflows)$/.test(r.url())) lookups.push(r.url()) })
  await mode(page, 'Auto')
  for (const task of ["Don't split this into two", 'Ikke bruk et team', 'Do not use a team']) {
    await message(page).fill(task)
    await expect(page.locator('.team-notice')).toContainText('Auto · Single')
  }
  await send(page, '2+2?')
  await expect(page.locator('.chat')).toContainText('You said: 2+2?')
  await expect(page.locator('.chat-team')).toHaveCount(0)
  expect(lookups).toEqual([])
  await send(page, 'Check two independent builds')
  await expect(page.locator('.chat .wf-pane')).toHaveCount(2, { timeout: 12000 })
  await page.screenshot({ path: info.outputPath('team-laptop.png') })
  await expect(page.locator('.chat .wf-answer')).toContainText('Both builds passed.', { timeout: 12000 })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.chat .wf-pane')).toHaveCount(1)
  await page.locator('.wf-tabs button').last().click()
  await expect(page.locator('.chat .wf-pane')).toHaveAttribute('aria-label', 'Worker 2')
  expect(await page.locator('main .scroll').first().evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: info.outputPath('team-phone.png') })
})

test('a connected chat anchors a desktop team between regular turns and restores it once', async ({ page, request }, info) => {
  test.setTimeout(70000)
  const base = '/harness/v1'
  const profile = 'team-box'
  const remote = '/connect/' + profile + base
  const headers = { Authorization: 'Bearer test-token' }
  const previous = await (await request.get(base + '/settings', { headers })).json()
  const profilePath = base + '/settings/profiles/' + profile
  const model = readFileSync(join(process.env.GOOLUX_UI_HOME!, 'model-url'), 'utf8').trim()
  const sent: string[] = []
  const exposed: string[] = []
  page.on('request', r => {
    const url = new URL(r.url())
    if (url.pathname.startsWith('/connect/') && /\/(workflows|providers)\b/.test(url.pathname)) exposed.push(url.pathname)
    if (r.method() === 'POST' && url.pathname === base + '/workflows') sent.push(r.postDataJSON().chat.session_id)
  })
  try {
    expect((await request.put(profilePath, { headers, data: { url: 'ssh://me@box' } })).ok()).toBe(true)
    expect((await request.put(remote + '/settings/providers/local', { headers, data: { kind: 'openai-compatible', base_url: model } })).ok()).toBe(true)
    expect((await request.patch(base + '/settings', { headers, data: { profile } })).ok()).toBe(true)
    let protectedWhileLoading = false
    await page.route('**/connect/team-box/harness/v1/agents', async route => {
      protectedWhileLoading = await button(page, 'Send').isDisabled()
      await route.continue()
    }, { times: 1 })
    const created = page.waitForResponse(r => r.url().endsWith(remote + '/sessions') && r.request().method() === 'POST')
    await start(page)
    expect(protectedWhileLoading).toBe(true)
    const id = (await (await created).json()).id
    await expect(page.getByText('Connected Mode')).toBeVisible()
    await mode(page, 'Team')
    await send(page, 'Check two independent builds')
    await expect(page.locator('.chat .wf-pane')).toHaveCount(2, { timeout: 15000 })
    await page.screenshot({ path: info.outputPath('connected-team.png') })
    await expect(page.locator('.chat .wf-answer')).toContainText('Both builds passed.', { timeout: 15000 })
    await mode(page, 'Single')
    await send(page, 'Continue here')
    await expect(page.locator('.chat')).toContainText('You said: Continue here')
    await page.reload()
    await expect(page.locator('.chat')).toHaveText(/Start a build review.*Both builds passed\..*Continue here/s, { timeout: 15000 })
    const record = await (await request.get(remote + '/sessions/' + id, { headers })).json()
    expect(record.turns.map((v: { request: string }) => v.request)).toEqual(['Start a build review', 'Continue here'])
    expect(sent).toEqual([id])
    expect(exposed).toEqual([])
    // Losing access while expanding a cached reply also hides its summary and the original request.
    await page.route(/\/workflows\/[A-Za-z0-9_-]+$/, route => route.fulfill({ status: 403,
      json: { error: { code: 'not_allowed', message: 'Access revoked' } } }))
    await page.getByRole('button', { name: /Show details · 2 workers/ }).click()
    await expect(page.locator('.chat')).toContainText('Access revoked')
    await expect(page.locator('.chat')).not.toContainText('Both builds passed.')
    await expect(page.locator('.chat')).not.toContainText('Check two independent builds')
  } finally {
    await request.patch(base + '/settings', { headers, data: { profile: previous.profile } })
    await request.delete(profilePath, { headers })
  }
})

test('a desktop preset and a changed draft never carry remote permission', async ({ page, request }) => {
  const headers = { Authorization: 'Bearer test-token' }
  const api = '/harness/v1/settings'
  const endpoint = api + '/providers/team-external'
  const previous = await (await request.get(api, { headers })).json()
  const model = readFileSync(join(process.env.GOOLUX_UI_HOME!, 'model-url'), 'utf8').trim()
  try {
    expect((await request.put(endpoint, { headers, data: { kind: 'openai-compatible', base_url: model, local: false } })).ok()).toBe(true)
    expect((await request.patch(api, { headers, data: { local_only: false } })).ok()).toBe(true)
    await start(page)
    await mode(page, 'Team')
    await button(page, 'Coordinator model').click()
    await page.locator('.composer .menu button').filter({ hasText: 'team-external/small-model:4b' }).click()
    await message(page).fill('Check two independent builds')
    const consent = page.getByLabel('Allow remote models for this run', { exact: false })
    await expect(button(page, 'Send')).toBeDisabled()
    await consent.check()
    await expect(button(page, 'Send')).toBeEnabled()
    await message(page).fill('Check two independent builds again')
    await expect(consent).not.toBeChecked()
    await button(page, 'Team settings').click()
    await button(page, 'Save preset').click()
    await expect(page.getByRole('dialog')).toContainText('Profile preset saved')
    await button(page, 'Done').click()
    await consent.check()
    await page.reload()
    await expect(button(page, 'Chat mode')).toContainText('Team')
    await expect(consent).not.toBeChecked()
    await expect(button(page, 'Send')).toBeDisabled()
  } finally {
    await request.patch(api, { headers, data: { local_only: previous.local_only } })
    await request.delete(endpoint, { headers })
  }
})
