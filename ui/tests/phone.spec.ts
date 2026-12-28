import { type Browser, type Page, devices, expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// goolux on a phone: the installable web app, pairing through the proxy (the test server stands for one at /xnloom/), and the
// main pages at the sizes of common iPhones.
const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']
const SIZES = [{ width: 375, height: 812 }, { width: 390, height: 844 }]
const fromServer = (name: string) => readFileSync(join(process.env.GOOLUX_UI_HOME!, name), 'utf8')
const ask = async (page: Page, text: string) => { await page.getByLabel('Message', { exact: true }).fill(text); await page.keyboard.press('Enter') }
const phone = (browser: Browser, viewport = SIZES[1]) => browser.newContext({ ...iPhone, viewport, baseURL: test.info().project.use.baseURL })
const menu = async (page: Page, name: string | RegExp) => {
  await page.getByLabel('Open the menu').click()
  await page.locator('nav.side').getByRole('button', { name, exact: typeof name === 'string' }).click()
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

// Elsewhere the service worker is blocked (playwright.config.ts): requests that pass it are not seen by page.route in WebKit.
test.describe('the installed app', () => {
  test.use({ serviceWorkers: 'allow' })
  test('goolux can be installed as an app, and its service worker keeps only the app shell', async ({ page, request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json()
    expect(manifest).toMatchObject({ name: 'goolux', short_name: 'goolux', start_url: './', scope: './', display: 'standalone', background_color: '#000000', theme_color: '#000000' })
    expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']))
    for (const icon of manifest.icons) expect((await request.get(`/${icon.src}`)).ok()).toBe(true)
    expect((await request.get('/manifest.webmanifest')).headers()['content-type']).toContain('application/manifest+json')
    expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBe(true)
    for (const path of ['goolux-micro.svg', 'favicon.ico', 'banner.svg', 'social.png']) {
      for (const prefix of ['/', '/xnloom/']) expect((await request.get(prefix + path)).ok()).toBe(true)
    }
    await page.goto('/#token=test-token')
    await expect(page.locator('link[type="image/svg+xml"]')).toHaveAttribute('href', 'goolux-micro.svg')
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'social.png')
    await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', 'manifest.webmanifest')
    await expect(page.locator('meta[name=apple-mobile-web-app-capable]')).toHaveAttribute('content', 'yes')
    await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/)
    await expect(page.locator('meta[name=apple-mobile-web-app-status-bar-style]')).toHaveAttribute('content', 'default')
    await expect(page.getByTitle(/^[1-9]\d* models? available$/)).toBeVisible()
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.scriptURL)).toMatch(/\/sw\.js$/)
    await page.reload()      // now the worker serves the page
    await expect(page.getByTitle(/^[1-9]\d* models? available$/)).toBeVisible()
    const kept: string[] = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat())
    expect(kept.length).toBeGreaterThan(0)
    expect(kept.filter(url => /harness\/v1|connect\/|token/.test(url))).toEqual([])
  })
})

test('the installed chat fills the available screen and leaves room for the home indicator only once', async ({ browser }) => {
  const context = await phone(browser, { width: 393, height: 852 })
  const page = await context.newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true })
    Object.defineProperty(screen, 'height', { value: 852 })
    Object.defineProperty(screen, 'width', { value: 393 })
  })
  await page.route('**/harness/v1/info', async route => {
    const info = await (await route.fetch()).json()
    await route.fulfill({ json: { ...info, capabilities: [...info.capabilities, 'inbox'] } })
  })
  await page.route('**/harness/v1/inbox', route => route.fulfill({ json: { total: 55, items: [] } }))
  await page.goto('/#token=test-token')
  // The transform gives the fixed app a containing block that is still one status bar too short.
  // The visible viewport is already full size. A fixed inset:0 frame alone leaves 59 px below it.
  await page.addStyleTag({ content: ':root { --safe-top: 59px; --safe-bottom: 34px }' })
  const stale = await page.addStyleTag({ content: '#root { height: calc(100% - 59px); transform: translateZ(0); overflow: visible }' })
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Thinking mode' })).toHaveCount(0)
  await ask(page, 'Check the phone layout')
  await expect(page.getByText('You said: Check the phone layout')).toBeVisible()
  await expect(page.locator('footer.status').getByText('55 to approve')).toBeVisible()
  const check = async (height: number, inset: number) => {
    await page.setViewportSize({ width: 393, height })
    await expect.poll(() => page.locator('footer.status').evaluate(bar => {
      const bounds = bar.getBoundingClientRect()
      const last = bar.lastElementChild!.getBoundingClientRect()
      return {
        visible: bar.contains(document.elementFromPoint(innerWidth / 2, innerHeight - 1)),
        bottom: bounds.bottom, inset: bounds.bottom - last.bottom, fits: bar.scrollWidth <= bar.clientWidth,
      }
    })).toEqual({ visible: true, bottom: height, inset, fits: true })
  }
  await check(852, 34)
  await stale.evaluate(style => style.remove())
  await check(793, 0)
  const status = page.getByRole('button', { name: 'All of the status' })
  await status.click()
  await expect(page.locator('.status .menu')).toContainText('852 px high · 793 px visible')
  await expect(page.locator('.status .menu')).toContainText('0 px below · 0 px padding')
  await status.click()
  await check(852, 34)
  await page.setViewportSize({ width: 852, height: 393 })
  await expect.poll(() => page.locator('footer.status').evaluate(bar => bar.getBoundingClientRect().bottom)).toBe(393)
  await check(852, 34)
  await context.close()
})

test('the phone chat follows only the visible screen as the keyboard opens, moves and closes', async ({ browser }) => {
  const context = await phone(browser, { width: 393, height: 852 })
  const page = await context.newPage()
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.goto('/#token=test-token')
  await page.addStyleTag({ content: ':root { --safe-top: 59px; --safe-bottom: 34px }' })
  const box = page.getByLabel('Message', { exact: true })
  await ask(page, 'A long chat on a phone. ' + 'Read this paragraph. '.repeat(100))
  await expect(page.locator('.chat > .turn .acts').last()).toBeVisible()
  await box.focus()

  // iOS can move and shrink the visible area without changing innerHeight or firing window.resize.
  const visible = async (height: number, top: number, event: string, inset: number) => {
    await page.evaluate(({ height, top, event }) => {
      const view = window.visualViewport!
      Object.defineProperties(view, { height: { value: height, configurable: true }, offsetTop: { value: top, configurable: true } })
      const target = event === 'pageshow' ? window : view
      target.dispatchEvent(new Event(event))
    }, { height, top, event })
    await expect.poll(() => page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const bar = rect('footer.status')
      return {
        windowHeight: innerHeight, top: rect('.app').top, bottom: bar.bottom,
        inset: bar.bottom - rect('footer.status > button:last-child').bottom,
        gap: Math.round(bar.top - rect('.dock.sticky').bottom),
        scrolling: [document.scrollingElement!, document.querySelector('main')!].map(el => el.scrollHeight - el.clientHeight),
      }
    })).toEqual({ windowHeight: 852, top, bottom: top + height, inset, gap: 0, scrolling: [0, 0] })
  }
  await visible(475, 0, 'resize', 0)
  await visible(475, 88, 'scroll', 0)
  await box.fill('A long draft\n'.repeat(32))
  expect((await box.boundingBox())!.height).toBeLessThanOrEqual(167)
  await box.fill('')
  await box.blur()
  await visible(852, 0, 'resize', 34)
  await visible(759, 0, 'resize', 34)
  await visible(852, 0, 'pageshow', 34)

  // The space released by a shrinking draft slides away before the scroll range settles.
  await expect(page.locator('.chat + [aria-hidden]')).toHaveCSS('height', '0px')
  const scroll = page.locator('.scroll.tilebody')
  const fixed = () => page.evaluate(() => ['.chathead', '.composer', 'footer.status'].map(s => Math.round(document.querySelector(s)!.getBoundingClientRect().top)))
  const before = await fixed()
  const range = await scroll.evaluate(el => el.scrollHeight - el.clientHeight)
  expect(range).toBeGreaterThan(852)
  for (const at of [0, Math.floor(range / 2), range]) {
    await scroll.evaluate((el, y) => { el.scrollTop = y }, at)
    await expect.poll(() => scroll.evaluate((el, y) => Math.abs(el.scrollTop - y), at)).toBeLessThan(1)
    expect(await fixed()).toEqual(before)
  }
  await context.close()
})

test('a phone chooses thinking before sending and changes it only for this conversation', async ({ browser }) => {
  const context = await phone(browser, { width: 393, height: 852 })
  const page = await context.newPage()
  // Stand in for a connected server with thinking support. The test server handles the rest of the session.
  const modes = new Map<string, string>()
  await page.route('**/harness/v1/info', async route => {
    const info = await (await route.fetch()).json()
    await route.fulfill({ json: { ...info, capabilities: [...info.capabilities, 'thinking_modes'] } })
  })
  await page.route(/\/harness\/v1\/sessions(\/[^/?]+)?$/, async route => {
    const request = route.request()
    const id = request.url().split('/').at(-1)!
    if (request.method() === 'PATCH') {
      modes.set(id, request.postDataJSON().settings.thinking)
      return route.fulfill({ json: { id, settings: { thinking: modes.get(id) } } })
    }
    if (request.method() === 'POST') {
      const { settings, ...rest } = request.postDataJSON()
      const session = await (await route.fetch({ postData: rest })).json()
      modes.set(session.id, settings?.thinking ?? 'auto')
      return route.fulfill({ json: { ...session, settings } })
    }
    if (id === 'sessions') return route.continue()
    const session = await (await route.fetch()).json()
    await route.fulfill({ json: { ...session, settings: { thinking: modes.get(id) } } })
  })
  await page.goto('/#token=test-token')
  const button = page.getByRole('button', { name: 'Thinking mode' })
  const choose = async (name: string) => {
    await button.click()
    const panel = page.locator('.thinking-menu')
    await expect(panel).toBeInViewport({ ratio: 1 })
    await panel.getByRole('button', { name: new RegExp('^' + name) }).click()
    await expect(button).toHaveText(name === 'Auto' ? 'Thinking' : name)
  }
  await expect(button).toHaveText('Thinking')
  for (const width of [320, 375, 393]) {
    await page.setViewportSize({ width, height: 812 })
    await expect(button).toBeInViewport({ ratio: 1 })
    expect(await button.locator('.cut').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    const tools = page.locator('.composer .tools')
    expect(await tools.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    for (const name of ['Model', 'Harness', 'Assistant and folder']) {
      await expect(tools.getByRole('button', { name, exact: true }).locator('svg').first()).toBeInViewport({ ratio: 1 })
    }
    if (width >= 375) await expect(tools.locator('[aria-label="Model"] .cut')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
  }
  await choose('Fast')
  await ask(page, 'First phone choice')
  await expect(page.getByText('You said: First phone choice')).toBeVisible()
  expect([...modes.values()]).toEqual(['fast'])
  await expect(button).toHaveText('Fast')
  await choose('Smart')
  await choose('Deep')
  await page.reload()
  await expect(button).toHaveText('Deep')
  await choose('Auto')
  expect([...modes.values()]).toEqual(['auto'])
  await page.unrouteAll({ behavior: 'wait' })
  await context.close()
})

test('a phone is paired through the proxy, works there, and is signed out when it is removed', async ({ page, browser }) => {
  // On the computer: Settings > Devices > Add a device.
  await page.goto('/#token=test-token')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Add a device' }).click()
  await page.getByLabel('Name of the device').fill('Test phone')
  await page.getByRole('button', { name: 'Make a code' }).click()
  const box = page.getByRole('group', { name: 'Pair a device' })
  await expect(box.getByRole('img', { name: 'QR code to pair a device' })).toBeVisible()
  const code = (await box.getByLabel('Pairing code').textContent())!.trim()
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  await page.screenshot({ path: 'test-results/devices-pairing.png' })

  // The phone opens the address of the QR code: the app is under /xnloom/, behind the proxy.
  const context = await phone(browser)
  const mobile = await context.newPage()
  const problems: string[] = []
  mobile.on('pageerror', e => problems.push(e.message))
  await mobile.goto(`/xnloom/#pair=${code}`)
  expect(mobile.url()).not.toContain('pair=')
  await expect(mobile.getByLabel('Code')).toHaveValue(code)
  await expect(mobile.getByLabel('Name of this device')).toHaveValue('iPhone')
  await mobile.screenshot({ path: 'test-results/phone-pair.png' })
  await mobile.getByRole('button', { name: 'Pair this device' }).click()
  await expect(mobile.getByLabel('Message', { exact: true })).toBeVisible()
  await expect(box.getByText('iPhone is paired.')).toBeVisible()           // the computer sees it at once
  // The secret is kept for good, under the app's own path; no token of this computer is anywhere.
  const kept = await mobile.evaluate(() => ({ ...localStorage }))
  expect(Object.keys(kept)).toContain('xnloom-device:/xnloom')
  expect(JSON.stringify(kept) + JSON.stringify(await mobile.evaluate(() => ({ ...sessionStorage })))).not.toContain('test-token')

  // A conversation, streamed through the proxy.
  await ask(mobile, 'Hello from the phone')
  await expect(mobile.getByText('You said: Hello from the phone')).toBeVisible()
  await fits(mobile)
  await mobile.screenshot({ path: 'test-results/phone-device-chat.png' })
  // Its settings: this device, and no way to start programs on the computer.
  await menu(mobile, 'Settings')
  await expect(mobile.getByRole('heading', { name: 'This device' })).toBeVisible()
  await expect(mobile.getByRole('button', { name: 'Add a server' })).toHaveCount(0)
  await expect(mobile.getByRole('button', { name: 'Add a device' })).toHaveCount(0)
  await fits(mobile)
  // After a restart of the app it is still signed in.
  await mobile.goto('/xnloom/')
  await expect(mobile.getByLabel('Message', { exact: true })).toBeVisible()

  // Removed on the computer: the phone is out at once.
  await box.getByRole('button', { name: 'Done' }).click()
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Remove iPhone' }).click()
  await expect(page.getByRole('button', { name: 'Remove iPhone' })).toHaveCount(0)
  await mobile.reload()
  await expect(mobile.getByText('This device was signed out. Pair it again to go on.')).toBeVisible()
  expect(await mobile.evaluate(() => localStorage.getItem('xnloom-device:/xnloom'))).toBeNull()
  expect(problems).toEqual([])
  await context.close()
})

test('a code is refused when it is wrong', async ({ browser }) => {
  const context = await phone(browser)
  const mobile = await context.newPage()
  await mobile.goto('/xnloom/')
  await mobile.getByLabel('Code').fill('ABCD-EFGH')
  await mobile.getByRole('button', { name: 'Pair this device' }).click()
  await expect(mobile.getByRole('alert')).toHaveText('this code is not valid; make a new one on the computer')
  await context.close()
})

test('with Tailscale, a phone pairs at its address in the tailnet, and Tailscale is turned off again', async ({ page, browser, request }) => {
  // On the computer: Settings > Devices > Use Tailscale. Port 443 serves something else there already (ui_server.py).
  await page.goto('/#token=test-token')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const box = page.getByRole('group', { name: 'Tailscale' })
  await expect(box.getByText(/The easy way/)).toBeVisible()
  await box.getByRole('button', { name: 'Use Tailscale' }).click()
  await expect(box.getByRole('alert')).toContainText('Tailscale already serves something else at port 443')
  await box.getByRole('button', { name: 'Use port 8443' }).click()
  const address = 'https://build-box.tailnet-example.ts.net:8443/'
  await expect(box.getByText(`Your phone opens ${address}, inside your tailnet only.`)).toBeVisible()
  await expect(box.getByRole('button', { name: 'Turn off Tailscale' })).toBeVisible()
  await page.screenshot({ path: 'test-results/devices-tailscale.png' })
  await page.getByRole('button', { name: 'Add a device' }).click()
  await expect(page.getByLabel('Pair through')).toHaveValue('tailscale')
  await page.getByRole('button', { name: 'Make a code' }).click()
  const pairing = page.getByRole('group', { name: 'Pair a device' })
  await expect(pairing.getByText(`open ${address} on it`)).toBeVisible()
  const code = (await pairing.getByLabel('Pairing code').textContent())!.trim()

  // tailscale serve passes requests from 127.0.0.1 to goolux's listener for Tailscale; the computer's token is no good there.
  const port = Number(/tailscale_port: (\d+)/.exec(readFileSync(join(process.env.GOOLUX_UI_HOME!, 'xnloom', 'config.yaml'), 'utf8'))![1])
  const listener = `http://127.0.0.1:${port}`
  const tailscaled = { 'x-forwarded-host': 'build-box.tailnet-example.ts.net:8443', 'x-forwarded-proto': 'https' }
  expect((await request.get(`${listener}/harness/v1/sessions`, { headers: { ...tailscaled, Authorization: 'Bearer test-token' } })).status()).toBe(401)
  expect((await request.get(`${listener}/harness/v1/sessions`, { headers: { Authorization: 'Bearer test-token' } })).status()).toBe(403)
  // The phone opens the address in the tailnet; what tailscale serve does is done here by routing it to that listener.
  const context = await phone(browser)
  await context.route(`${address}**`, async route => {
    const headers = { ...route.request().headers(), 'x-forwarded-for': '100.64.0.7', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'build-box.tailnet-example.ts.net:8443' }
    await route.fulfill({ response: await route.fetch({ url: route.request().url().replace(address, `${listener}/`), headers }) })
  })
  const mobile = await context.newPage()
  const problems: string[] = []
  mobile.on('pageerror', e => problems.push(e.message))
  await mobile.goto(`${address}#pair=${code}`)
  await expect(mobile.locator('link[rel=manifest]')).toHaveAttribute('href', 'manifest.webmanifest')
  expect(await mobile.evaluate(async () => (await (await fetch('manifest.webmanifest')).json()).start_url)).toBe('./')
  await expect(mobile.getByLabel('Code')).toHaveValue(code)
  await mobile.getByRole('button', { name: 'Pair this device' }).click()
  await expect(mobile.getByLabel('Message', { exact: true })).toBeVisible()
  await expect(pairing.getByText('iPhone is paired.')).toBeVisible()
  await ask(mobile, 'Hello through Tailscale')
  await expect(mobile.getByText('You said: Hello through Tailscale')).toBeVisible()
  await pairing.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('from 100.64.0.7')).toBeVisible()

  // Off: goolux's entry goes, and the listener refuses everything at once.
  await box.getByRole('button', { name: 'Turn off Tailscale' }).click()
  await expect(box.getByRole('button', { name: 'Use Tailscale' })).toBeVisible()
  const refused = await request.post(`${listener}/harness/v1/devices/token`, { data: { secret: 'xnd_any' } })
  expect(refused.status()).toBe(403)
  expect((await refused.json()).error.message).toContain('Tailscale is off')
  const state = JSON.parse(readFileSync(join(process.env.GOOLUX_UI_HOME!, 'tailscale.json'), 'utf8'))
  expect(Object.keys(state.serve.Web)).toEqual(['build-box.tailnet-example.ts.net:443'])      // the other entry is left alone
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Remove iPhone' }).click()
  await expect(page.getByRole('button', { name: 'Remove iPhone' })).toHaveCount(0)
  expect(problems).toEqual([])
  await context.close()
})

for (const size of SIZES) {
  test(`the main pages fit a phone of ${size.width} × ${size.height}`, async ({ browser, request }) => {
    const context = await phone(browser, size)
    const page = await context.newPage()
    const at = `test-results/phone-${size.width}`
    const { workspaces } = await (await request.get('/harness/v1/workspaces', { headers: { Authorization: 'Bearer test-token' } })).json()
    if (!workspaces.length) await request.post('/harness/v1/workspaces', { headers: { Authorization: 'Bearer test-token' }, data: { path: fromServer('project-path').trim() } })
    await page.goto('/#token=test-token')
    await expect(page.getByLabel('Message', { exact: true })).toBeVisible()
    await fits(page)
    await page.screenshot({ path: `${at}-home.png` })

    // A running task and its status card; Stop is in reach.
    await ask(page, 'On the phone, write until I stop it')
    const card = page.locator('.status-card')
    await expect(card.locator('.status-tech')).toHaveText('Writing the answer')
    await expect(card.locator('.status-tech')).toBeVisible()
    await fits(page)
    await page.screenshot({ path: `${at}-status-card.png` })
    await page.getByLabel('Stop', { exact: true }).click()
    await expect(page.getByText('Stopped', { exact: true })).toBeVisible()

    // A question about a change: its three answers are large enough to tap.
    await menu(page, /^New session/)
    await page.getByLabel('Assistant and folder').click()
    await page.getByRole('button', { name: /^demo-project/ }).click()
    await ask(page, 'From the phone, write a file')
    const question = page.getByRole('region', { name: 'Approval' })
    await expect(question).toContainText('+Hello')
    // (Always is offered only when there is a rule to remember.)
    for (const name of ['Yes, once', /^Always in this folder/, 'No']) {
      const button = question.getByRole('button', { name, exact: typeof name === 'string' })
      if (typeof name !== 'string' && !await button.count()) continue
      await expect(button).toBeVisible()
      const area = (await button.boundingBox())!
      expect(area.height, String(name)).toBeGreaterThanOrEqual(40)
      expect(area.x + area.width, String(name)).toBeLessThanOrEqual(size.width)
    }
    await fits(page)
    await page.screenshot({ path: `${at}-approval.png` })
    await question.getByRole('button', { name: 'No', exact: true }).click()
    await expect(question).toHaveCount(0)

    await menu(page, 'Sessions')
    await expect(page.getByRole('heading', { name: 'Sessions', exact: true })).toBeVisible()
    await fits(page)
    await page.screenshot({ path: `${at}-sessions.png` })
    await menu(page, 'Settings')
    await expect(page.getByRole('heading', { name: 'Devices' })).toBeVisible()
    await fits(page)
    await page.screenshot({ path: `${at}-settings.png`, fullPage: true })
    await context.close()
  })
}

for (const mode of ['confirmed', 'expired', 'offline']) {
  test(`sign-out reports server confirmation – ${mode}`, async ({ page, browser }) => {
    await page.goto('/#token=test-token')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Add a device' }).click()
    await page.getByLabel('Name of the device').fill('Test phone')
    await page.getByRole('button', { name: 'Make a code' }).click()
    const code = (await page.getByLabel('Pairing code').textContent())!.trim()
    const context = await phone(browser)
    const mobile = await context.newPage()
    await mobile.goto(`/xnloom/#pair=${code}`)
    await mobile.getByRole('button', { name: 'Pair this device' }).click()
    await expect(mobile.getByLabel('Message', { exact: true })).toBeVisible()
    await menu(mobile, 'Settings')
    let attempts = 0
    await mobile.route('**/devices/sign-out', async route => {
      attempts++
      if (mode === 'offline') return route.abort()
      if (mode === 'expired' && attempts === 1) return route.fulfill({ status: 401 })
      await route.continue()
    })
    const messages: string[] = []
    mobile.on('dialog', async dialog => { messages.push(dialog.message()); await dialog.accept() })
    await mobile.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect.poll(() => messages[1]).toContain(mode === 'offline' ? 'not confirmed' : 'server confirmed')
    expect(attempts).toBe(mode === 'expired' ? 2 : 1)
    await expect(mobile.getByLabel('Code')).toBeVisible()
    await context.close()
  })
}
