import { type Page, expect, test } from '@playwright/test'

// Mascot in the app: the welcome screen, the status of a running answer, a session behind another tab, the settings and a phone,
// against the real server with a scripted model.

const open = async (page: Page) => {
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('409')) problems.push(m.text()) })
  await page.goto('/#token=test-token')
  await expect(page.getByTitle(/^[1-9]\d* models? available$/)).toBeVisible()
  return problems
}
const ask = async (page: Page, text: string) => { await page.getByLabel('Message', { exact: true }).fill(text); await page.keyboard.press('Enter') }
// All tabs use the same single-slot test model. Wait for cancellation before closing the page.
const stopAnswer = async (page: Page) => {
  await page.getByLabel('Stop', { exact: true }).click()
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible()
  await expect(page.locator('.status-card')).toHaveCount(0)
}
const settings = async (page: Page) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('#settings-mascot').scrollIntoViewIfNeeded()
}

test('the welcome screen shows Mascot by the name, ready to start', async ({ page }) => {
  const problems = await open(page)
  const hero = page.locator('.hero-name .gx-banner')
  await expect(hero).toBeVisible()
  await expect(hero).toHaveAttribute('data-visual', 'idle')
  await expect(hero).toHaveAttribute('data-motion', 'on')
  await expect(page.getByText('Ready.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'goolux', exact: true })).toBeVisible()      // the wordmark stays
  await expect(page.locator('.hero-logo')).toHaveCount(0)                                   // no X logo above Mascot
  // A hidden page stops every figure.
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.locator('html')).toHaveAttribute('data-mascot-paused', '')
  await expect(hero.locator('.gx-lift')).toHaveCSS('animation-play-state', 'paused')
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.locator('html')).not.toHaveAttribute('data-mascot-paused', '')
  await page.screenshot({ path: 'test-results/mascot-welcome.png' })
  expect(problems).toEqual([])
})

test('a running answer has one small Mascot, the brief line over the technical one, and nothing moves', async ({ page }) => {
  const problems = await open(page)
  await ask(page, 'Write until I stop it')
  const card = page.locator('.status-card')
  await expect(card.locator('svg.mascot')).toBeVisible()
  const banner = page.locator('.brand .gx-banner')
  await expect(banner).toHaveAttribute('data-visual', 'thinking')
  await expect(banner.locator('.gx-cursor')).toHaveCount(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(banner.locator('.gx-cursor')).toHaveCount(0)
  await expect(banner.locator('.gx-lift')).toHaveCSS('animation-name', 'none')
  await page.screenshot({ path: 'test-results/reduced-motion.png' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(banner.locator('.gx-cursor')).toHaveCount(1)
  await expect(card.locator('.brief-text')).toHaveText(/\.\.\.$|\.$/)
  await expect(card.locator('.status-tech')).toHaveText('Writing the answer')
  await expect(page.locator('.main svg.mascot')).toHaveCount(1)                     // only beside the status
  // While the words stream in, the card keeps its height and the message box its place.
  const box = page.getByLabel('Message', { exact: true })
  const samples: number[][] = []
  for (let i = 0; i < 8; i++) {
    samples.push([(await card.boundingBox())!.height, (await box.boundingBox())!.y])
    await page.waitForTimeout(150)
  }
  expect(new Set(samples.map(s => s[0])).size).toBe(1)
  expect(new Set(samples.map(s => s[1])).size).toBe(1)
  await page.screenshot({ path: 'test-results/mascot-chat.png' })
  await stopAnswer(page)
  await expect(banner).toHaveAttribute('data-visual', 'idle')
  await expect(banner.locator('.gx-cursor')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/cancelled.png' })
  // A finished answer: a short "Completed." that goes again.
  // Watched from before the question: on a busy computer the moment can come and go between two looks.
  const moment = page.waitForFunction(() => [...document.querySelectorAll('.mascot-moment')].some(e => e.textContent === 'Completed.'), null, { polling: 'raf', timeout: 20_000 })
  await ask(page, 'Good morning')
  await moment
  await expect(banner).toHaveAttribute('data-visual', 'completed')
  await page.screenshot({ path: 'test-results/completed.png' })
  await expect(banner).toHaveAttribute('data-visual', 'idle')
  await expect(page.getByText('Completed.')).toHaveCount(0, { timeout: 5_000 })
  expect(problems).toEqual([])
})

test('a session that works behind another tab shows Mascot in its tab', async ({ page }) => {
  const problems = await open(page)
  await ask(page, 'Write until I stop it')
  await expect(page.locator('.status-card')).toBeVisible()
  await page.getByRole('button', { name: 'New tab' }).click()
  const tab = page.getByRole('tablist', { name: 'Open sessions' }).getByRole('tab').filter({ hasText: 'until I stop it' })
  await expect(tab.locator('svg.mascot')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.brand .gx-banner')).toHaveAttribute('data-visual', 'idle')
  await expect(tab).toHaveAttribute('title', /Thinking\.\.\.|Composing the reply|Running a tool|Waiting in/)
  await page.screenshot({ path: 'test-results/mascot-tabs.png' })
  await tab.click()
  await stopAnswer(page)
  expect(problems).toEqual([])
})

test('the settings change Mascot, are kept, and follow reduced motion', async ({ page }) => {
  const problems = await open(page)
  await settings(page)
  await expect(page.getByRole('navigation', { name: 'Parts of the settings' }).getByText('Mascot', { exact: true })).toBeVisible()
  const preview = page.getByRole('figure', { name: 'Mascot preview' })
  await expect(preview.locator('svg.mascot')).toHaveAttribute('data-motion', 'on')
  await page.getByRole('group', { name: 'Preview state' }).getByRole('button', { name: 'Working' }).click()
  await expect(preview.locator('svg.mascot')).toHaveAttribute('data-visual', 'working')
  await page.screenshot({ path: 'test-results/mascot-settings.png' })
  const states = { Idle: 'idle', Thinking: 'thinking', Working: 'working', Waiting: 'waiting', Error: 'error', Learning: 'learning', Done: 'completed' }
  for (const [label, visual] of Object.entries(states)) {
    await preview.getByRole('button', { name: label }).click()
    await expect(preview.locator('svg.mascot')).toHaveAttribute('data-visual', visual)
    await expect(preview.locator('.gx-lift')).toHaveCSS('animation-name', visual === 'error' ? 'gx-shake' : visual === 'completed' ? 'gx-hop' : 'gx-float')
    await expect(preview.locator('figcaption')).not.toBeEmpty()
  }

  // The system asks for less motion: Mascot stands still, unless told never to.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(preview.locator('svg.mascot')).toHaveAttribute('data-motion', 'off')
  await page.getByLabel('Reduce motion').selectOption('off')
  await expect(preview.locator('svg.mascot')).toHaveAttribute('data-motion', 'on')
  await page.getByLabel('Reduce motion').selectOption('system')
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  // Minimal: no figure, the old status dot, and so after a reload.
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Minimal' }).click()
  await page.reload()
  await expect(page.getByTitle(/^[1-9]\d* models? available$/)).toBeVisible()
  await page.getByRole('button', { name: /New session/ }).first().click()
  await expect(page.getByRole('heading', { name: 'goolux', exact: true })).toBeVisible()
  await expect(page.locator('.hero-name .gx-lift')).toHaveCount(0)
  await expect(page.getByText('Ready.')).toHaveCount(0)
  await expect(page.locator('.hero-name .gx-banner')).toBeVisible()                                     // without Mascot the logo comes back
  await ask(page, 'Write until I stop it')
  await expect(page.locator('.status-card .pulse')).toBeVisible()
  await expect(page.locator('.status-card svg.mascot')).toHaveCount(0)
  await expect(page.locator('.status-card .status-text')).toHaveText('Writing the answer')
  await stopAnswer(page)
  await page.evaluate(() => localStorage.removeItem('loomi'))
  expect(problems).toEqual([])
})

test('on a phone, Mascot fits the welcome screen and the settings without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const problems: string[] = []
  page.on('pageerror', e => problems.push(e.message))
  await page.goto('/#token=test-token')
  await expect(page.locator('.hero-name .gx-banner')).toBeVisible()
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(await wide()).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/mascot-phone-welcome.png' })
  await ask(page, 'Write until I stop it')
  await expect(page.locator('.status-card svg.mascot')).toBeVisible()
  expect(await wide()).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/mascot-phone-chat.png' })
  await stopAnswer(page)
  await page.getByLabel('Open the menu').click()
  await page.locator('nav.side').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('#settings-mascot').scrollIntoViewIfNeeded()
  await page.getByRole('group', { name: 'Mode' }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('figure', { name: 'Mascot preview' })).toBeVisible()
  expect(await wide()).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/mascot-phone-settings.png' })
  expect(problems).toEqual([])
})

test('a session refresh can complete the same turn before its stream finishes', async ({ page }) => {
  await open(page)
  let finished = false
  await page.route(/\/harness\/v1\/tasks\/[^/]+\/events\?/, route =>
    route.fulfill({ contentType: 'text/event-stream', body: ': waiting\n\n' }))
  await page.route(/\/harness\/v1\/sessions\/[^/?]+$/, async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    const session = await (await route.fetch()).json()
    const turn = session.turns.at(-1)
    if (turn) Object.assign(turn, finished
      ? { status: 'completed', answer: 'Session completion' }
      : { status: 'running', answer: '' })
    await route.fulfill({ json: session })
  })
  await ask(page, 'Good morning')
  await expect(page.locator('.status-card')).toBeVisible()
  await expect(page.locator('.mascot-moment')).toHaveCount(0)
  finished = true
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('Refresh the session')
  await title.blur()
  await expect(page.locator('.mascot-moment')).toHaveText('Completed.')
  await expect(page.getByText('Session completion', { exact: true })).toBeVisible()
  await expect(page.locator('.mascot-moment')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Session completion', { exact: true })).toBeVisible()
  await expect(page.locator('.mascot-moment')).toHaveCount(0)
  // The refresh on reload may still be in flight when the saved session appears.
  await page.unrouteAll({ behavior: 'wait' })
})
