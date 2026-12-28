import { expect, test } from '@playwright/test'
import { chat, newTab } from '../src/layout'

// Existing devices keep their own local settings, even if the server or the web shell is upgraded.
test('the light theme, static mascot, reduced intensity and collapsed menu survive an upgrade', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('appearance', JSON.stringify({ theme: 'light' }))
    localStorage.setItem('loomi', JSON.stringify({ mode: 'loomi', size: 'large', intensity: 'subtle' }))
  })
  await page.goto('/#token=test-token')
  const banner = page.locator('.hero-name .gx-banner')
  await expect(banner).toHaveAttribute('data-motion', 'off')
  await expect(banner).toHaveAttribute('data-intensity', 'subtle')
  await expect(banner.locator('g[fill-rule] path').first()).toHaveCSS('fill', 'rgb(11, 13, 18)')
  await expect(banner.locator('.gx-lift')).toHaveCSS('animation-name', 'none')
  await expect(page.locator('.hero-name')).toHaveAttribute('data-size', 'large')
  await page.keyboard.press('Control+b')
  await expect(page.locator('.rail .brand .mascot')).toHaveAttribute('data-motion', 'off')
  await page.screenshot({ path: 'test-results/light-rail.png' })
  await page.reload()
  await expect(page.locator('.rail .brand .mascot')).toBeVisible()
  await expect(banner).toHaveAttribute('data-motion', 'off')
})

test('a failed check and a learning session keep independent states when switching tabs', async ({ page, request }) => {
  // Stand in for a connected harness with a learning worker and a project whose tests failed.
  const create = async (title: string) => (await request.post('/harness/v1/sessions', { headers: { Authorization: 'Bearer test-token' }, data: { title } })).json()
  const first = await create('Check the cart totals')
  const second = await create('Learn project conventions')
  const tabs = [newTab(chat(first.id)), newTab(chat(second.id))]
  await page.addInitScript(desk => localStorage.setItem('desk', JSON.stringify(desk)), { tabs, active: tabs[0].id, closed: [] })
  await page.route('**/harness/v1/sessions', async route => {
    const real = await (await route.fetch()).json()
    for (const row of real.sessions) {
      if (row.id === first.id) row.status = 'failed'
      if (row.id === second.id) row.status = 'learning'
    }
    await route.fulfill({ json: real })
  })
  await page.route(`**/harness/v1/sessions/${first.id}`, async route => {
    const real = await (await route.fetch()).json()
    const check = { status: 'failed', command: 'pytest tests/test_cart.py', exit_code: 1 }
    await route.fulfill({ json: { ...real, turns: [{ id: 'cart-check', images: [], request: 'Check the cart totals',
      status: 'failed', reason: 'The shipping total is incorrect.', details: { checks: { tests: check } } }] } })
  })
  await page.goto('/#token=test-token')
  const banner = page.locator('.brand .gx-banner')
  await expect(banner).toHaveAttribute('data-visual', 'error')
  await expect(page.locator('.turn .mascot')).toHaveAttribute('data-visual', 'error')
  await expect(page.getByText(/Tests failed.*pytest/)).toBeVisible()
  await expect(page.getByText(/The shipping total is incorrect/)).toBeVisible()
  const tab = page.getByRole('tab', { name: /Learn project conventions/ })
  await expect(tab.locator('.mascot')).toHaveAttribute('data-visual', 'learning')
  await expect(page.locator('.gx-cursor')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/failed-check-and-learning.png' })
  await tab.click()
  await expect(banner).toHaveAttribute('data-visual', 'learning')
  await expect(banner.locator('.gx-look')).toHaveCSS('animation-name', 'gx-glance')
  await expect(page.locator('.gx-cursor')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/learning.png' })
  await page.getByRole('tab', { name: /Check the cart totals/ }).click()
  await expect(banner).toHaveAttribute('data-visual', 'error')
  await expect(page.locator('.turn .mascot')).toHaveAttribute('data-visual', 'error')
  await page.unrouteAll({ behavior: 'wait' })
})

test('a lost task stream pauses the current status until it resumes', async ({ page }) => {
  const events = '**/harness/v1/tasks/*/events*'
  await page.route(events, route => route.fulfill({ status: 503, body: 'Temporarily unavailable' }))
  await page.goto('/#token=test-token')
  await page.getByLabel('Message', { exact: true }).fill('Write until I stop it')
  await page.keyboard.press('Enter')
  const banner = page.locator('.brand .gx-banner')
  const card = page.locator('.status-card')
  try {
    await expect(card).toHaveAttribute('data-mascot', 'disconnected')
    await expect(card.locator('.status-announce')).toHaveText('Waiting for a connection')
    await expect(banner).toHaveAttribute('data-motion', 'off')
    await expect(banner).toHaveAttribute('data-visual', 'idle')
    await page.unroute(events)
    await expect(banner).toHaveAttribute('data-visual', 'thinking', { timeout: 10_000 })
    await expect(banner).toHaveAttribute('data-motion', 'on')
    await expect(banner.locator('.gx-cursor')).toHaveCount(1)
  } finally {
    await page.getByLabel('Stop', { exact: true }).click()
  }
  await expect(banner).toHaveAttribute('data-visual', 'idle')
})

test.describe('existing web apps', () => {
  test.use({ serviceWorkers: 'allow' })
  for (const path of ['/', '/xnloom/']) {
    test(`updating the shell at ${path} preserves sibling applications and their caches`, async ({ page }) => {
      await page.route(path, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Old installation</title>' }), { times: 1 })
      await page.goto(path)
      const ownCache = 'xnloom-shell:' + encodeURIComponent(path) + ':v2'
      const siblingCache = 'xnloom-shell:' + encodeURIComponent(path === '/' ? '/xnloom/' : '/') + ':v2'
      await page.evaluate(async ([own, sibling]) => {
        await caches.open(own)
        await caches.open(sibling)
        const old = await caches.open('xnloom-shell-v1')
        await old.put('/logo.svg', new Response('root app'))
        await old.put('/xnloom/logo.svg', new Response('proxy app'))
        await (await caches.open('another-app')).put('/unrelated', new Response('other'))
      }, [ownCache, siblingCache])
      const entries = () => page.evaluate(async () => {
        const paths = async (cache: string) => (await (await caches.open(cache)).keys()).map(r => new URL(r.url).pathname).sort()
        return { old: await paths('xnloom-shell-v1'), other: await paths('another-app') }
      })
      expect(await entries()).toEqual({ old: ['/logo.svg', '/xnloom/logo.svg'], other: ['/unrelated'] })
      // Keep the original client alive. Ephemeral WebKit contexts can discard an
      // origin's in-memory caches when its last document goes away.
      const updated = await page.context().newPage()
      await updated.goto(path)
      await expect(updated.locator('.pair .gx-banner')).toHaveAttribute('aria-label', 'goolux')
      const scope = await updated.evaluate(async () => new URL((await navigator.serviceWorker.ready).scope).pathname)
      expect(scope).toBe(path)
      const sibling = path === '/' ? '/xnloom/logo.svg' : '/logo.svg'
      await expect.poll(entries).toEqual({ old: [sibling], other: ['/unrelated'] })
      const cachesAfter = await updated.evaluate(() => caches.keys())
      expect(cachesAfter).not.toContain(ownCache)
      expect(cachesAfter).toContain(siblingCache)
    })
  }
})
