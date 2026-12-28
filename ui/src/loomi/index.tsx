// The mascot in the window: its settings (kept on this computer, like the appearance), the figure, and what pauses its motion.
// One spec for the app and the terminal (src/xnloom/loomi.json, put here by vite.config.ts); the rules are in machine.ts.
import { type CSSProperties, useEffect, useId, useRef, useSyncExternalStore } from 'react'
import { type Effective, type MascotSettings, type Spec, effective, normal } from './machine'
import { GooluxBanner, GooluxFace, GooluxPaint } from './Goolux'

declare const __MASCOT__: Spec
export const SPEC: Spec = __MASCOT__
export { fromBackground, fromSession, start, step, view } from './machine'

const KEY = 'loomi' // Existing profiles and paired devices keep the same local preferences.
const told = new Set<() => void>()
const tell = () => told.forEach(f => f())
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

function kept(): MascotSettings {
  try { return normal(SPEC, JSON.parse(localStorage.getItem(KEY) ?? '{}')) } catch { return { ...SPEC.settings } }
}
let settings = kept()
let shown = effective(settings, !!reduced?.matches)
const update = () => { shown = effective(settings, !!reduced?.matches); tell() }
reduced?.addEventListener('change', update)

export function setMascot(change: Partial<MascotSettings>): void {
  settings = normal(SPEC, { ...settings, ...change })
  localStorage.setItem(KEY, JSON.stringify(settings))
  update()
}
export function resetMascot(): void { localStorage.removeItem(KEY); settings = { ...SPEC.settings }; update() }
const subscribe = (f: () => void) => { told.add(f); return () => { told.delete(f) } }
export const useMascotSettings = () => useSyncExternalStore(subscribe, () => settings)
export const useMascot = (): Effective & { settings: MascotSettings } => {
  const s = useMascotSettings()
  const e = useSyncExternalStore(subscribe, () => shown)
  return { ...e, settings: s }
}

// A hidden window moves nothing: one attribute on <html> pauses every figure at once.
if (typeof document !== 'undefined') {
  const hidden = () => document.documentElement.toggleAttribute('data-mascot-paused', document.hidden)
  document.addEventListener('visibilitychange', hidden)
  hidden()
}
// A figure out of view is paused too; one observer watches all of them.
const watcher = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle('gx-off', !e.isIntersecting))) : null

/** Sizes in CSS pixels at 100 %, for each place and the size chosen in the settings. */
export const SIZES: Record<'welcome' | 'chat' | 'tab' | 'bar', Record<MascotSettings['size'], number>> = {
  welcome: { small: 56, medium: 72, large: 96 }, chat: { small: 14, medium: 17, large: 21 }, tab: { small: 12, medium: 14, large: 16 }, bar: { small: 13, medium: 14, large: 16 },
}
const CYCLE = 9600

/** All figures and banners share the observer and the same phase of a single CSS animation cycle. */
function useAnimation(motion: boolean) {
  const paint = 'gx' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const ref = useRef<SVGSVGElement>(null)
  const delay = useRef(`-${Math.round(performance.now() % CYCLE)}ms`)
  useEffect(() => {
    const svg = ref.current
    if (!svg || !watcher || !motion) return
    watcher.observe(svg)
    return () => { watcher.unobserve(svg); svg.classList.remove('gx-off') }
  }, [motion])
  return { ref, paint, style: { '--gx-delay': delay.current } as CSSProperties }
}

export function Banner({ visual = 'idle', welcome = false, paused = false }: { visual?: string; welcome?: boolean; paused?: boolean }) {
  const look = useMascot()
  const face = welcome ? look.welcome : look.figure
  const motion = face && look.motion && !paused
  const animation = useAnimation(motion)
  return <GooluxBanner {...animation} visual={visual} motion={motion} face={face} intensity={look.settings.intensity} />
}

/** Without a label the figure is decorative. The live text beside it describes the action. */
export function Mascot({ visual, place, label, paused = false }: { visual: string; place: keyof typeof SIZES; label?: string; paused?: boolean }) {
  const look = useMascot()
  const motion = look.motion && !paused
  const animation = useAnimation(motion)
  const { ref, paint } = animation
  const size = `calc(${SIZES[place][look.settings.size]}px * var(--zoom))`
  const style = { ...animation.style, width: size, height: size }
  const micro = place !== 'welcome'
  return (
    <svg ref={ref} className={`mascot mascot-${place} gx`} data-visual={visual} data-motion={motion ? 'on' : 'off'}
      data-intensity={look.settings.intensity} data-micro={micro ? 'true' : 'false'} style={style}
      viewBox={micro ? '0 0 32 32' : '0 0 360 360'} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {!micro && <GooluxPaint paint={paint} />}
      <g transform={micro ? undefined : 'translate(99 23)'}>
        <GooluxFace visual={visual} micro={micro} paint={paint} />
      </g>
    </svg>
  )
}
