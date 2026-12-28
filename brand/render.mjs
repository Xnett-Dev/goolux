// Render from the approved artwork with the exact Chromium version in ui/package-lock.json.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const { chromium } = createRequire(join(here, '../ui/package.json'))('@playwright/test')
const json = file => JSON.parse(readFileSync(join(here, '../src/xnloom', file)))
const { assets, colors } = json('brand.json')
const { visuals } = json('loomi.json')
const mark = '../' + assets.mark
const banner = '../' + assets.banner
const black = colors.background
const icons = '../ui/public/icons/'
const files = [
  [mark, 'goolux-mark-512.png', 512],
  ['goolux-mascot.svg', 'goolux-mascot.png', 1024, 1024, black],
  [banner, 'goolux-banner.png', 2200, 800, black],
  [banner, 'goolux-social.png', 1280, 640, black, 0.91],
  [banner, '../ui/public/social.png', 1280, 640, black, 0.91],
  [mark, icons + 'icon-192.png', 192],
  [mark, icons + 'icon-512.png', 512],
  [mark, icons + 'maskable-512.png', 512, 512, black, 0.78],
  [mark, icons + 'apple-touch-icon.png', 180, 180, black, 0.88],
  [mark, '../desktop/icons/icon.png', 512],
  ['../' + assets.micro, '../desktop/icons/tray.png', 64, 64, 'transparent', 0.94],
  ...visuals.map(v => [`still/${v}.svg`, `still/${v}-256.png`, 256]),
  ['still/idle.svg', 'still/idle-512.png', 512]
]
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1, reducedMotion: 'reduce' })
  for (const [svg, png, width, height = width, background = 'transparent', share = 1] of files) {
    if (process.argv.includes('loomi') && !png.startsWith('still/')) continue
    await page.setViewportSize({ width, height })
    const data = readFileSync(join(here, svg)).toString('base64')
    await page.setContent(`<body style="margin:0;background:${background};display:grid;place-items:center;width:${width}px;height:${height}px">
      <img src="data:image/svg+xml;base64,${data}" style="width:${width * share}px;height:${height * share}px;object-fit:contain"></body>`)
    await page.evaluate(() => document.images[0].decode())
    const file = join(here, png)
    const result = await page.screenshot({ omitBackground: background === 'transparent' })
    if (process.argv.includes('--check')) {
      if (!existsSync(file) || !result.equals(readFileSync(file))) throw new Error('Out of date: ' + png)
    } else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, result)
    }
  }
} finally {
  await browser.close()
}
