import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App, { Startup } from './App'
import { start } from './api'
import { apply, zoomKeys } from './appearance'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/space-grotesk'
import './styles.css'

apply()
// On iOS the keyboard can resize and pan the visible part of the page without resizing the window.
// Follow that rectangle, including when the phone returns to the app. Leave pinch zoom to the browser.
const installed = (navigator as { standalone?: boolean }).standalone
if (installed || matchMedia('(pointer: coarse)').matches) {
  const root = document.documentElement
  const view = window.visualViewport
  const fit = () => {
    if (view && (view.scale !== 1 || !view.height)) return
    const height = Math.round(view?.height ?? innerHeight)
    const top = Math.round(view?.offsetTop ?? 0)
    const keyboard = innerHeight - height > 120
    // Older home-screen installs can already exclude the status bar's height at the bottom (WebKit 313800).
    const inset = installed ? parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) : 0
    const short = inset > 0 && innerWidth === screen.width && Math.abs(screen.height - height - top - inset) < 1
    root.classList.toggle('no-home-inset', keyboard || short)
    root.style.setProperty('--view-height', `${height}px`)
    root.style.setProperty('--view-top', `${top}px`)
  }
  fit()
  view?.addEventListener('resize', fit)
  view?.addEventListener('scroll', fit)
  addEventListener('resize', fit)
  addEventListener('pageshow', fit)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(fit) })
}
addEventListener('keydown', zoomKeys, { capture: true })
const app = createRoot(document.getElementById('root')!)
app.render(<Startup />)
start().finally(() => app.render(<StrictMode><App /></StrictMode>))
// In a browser (not the desktop app's window) a service worker keeps the app shell, so goolux can be added to a phone's home
// screen and opens at once. It keeps nothing the harness answers (public/sw.js).
if (!window.__TAURI__ && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {})
