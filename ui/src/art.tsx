// Product artwork is composed from the approved outlines. The publisher keeps its own mark.
import { NAME, partWord } from './brand'
import { Banner, Mascot, SPEC, fromSession, useMascot } from './loomi'
import { useShared } from './state'
import { useLive } from './task'

export function HeaderBrand({ desktop = false, collapsed = false }: { desktop?: boolean; collapsed?: boolean }) {
  const s = useShared()
  const look = useMascot()
  const activity = useLive((live, visual) => live?.disconnected ? 'disconnected' : visual)
  const status = s.sessions.find(x => x.id === s.session)?.status
  const paused = !!s.problem || activity === 'disconnected' || status === 'disconnected'
  const sessionVisual = fromSession(SPEC, status)?.visual
  const visual = paused || !look.thinking ? 'idle'
    : activity && (activity !== 'idle' || status !== 'learning') ? activity : sessionVisual ?? 'idle'
  if (collapsed) return look.figure ? <Mascot visual={visual} place="bar" label={NAME} paused={paused} /> : <img src="goolux-micro.svg" alt={NAME} />
  return <span className="wordmark">
    <Banner visual={visual} paused={paused} />
    {desktop && <span className="wordmark-part">{partWord('desktop')}</span>}
  </span>
}

export const Mountain = () => (
  <svg viewBox="0 0 64 34" className="mountain" aria-hidden>
    <path fill="#0b7fb5" d="M0 33 17 13l7 6-13 14z" /><path fill="#0d9ddd" d="M17 13l7 6-8 14H0z" opacity=".75" />
    <path fill="#8fdcff" d="M33 1 22 16l6 3 5-5 6 5 5-2z" /><path fill="#0d9ddd" d="M22 16 12 33h12l9-19-5 5z" />
    <path fill="#0a6f9e" d="m44 17-5 2-6-5-4 19h14l5-9z" /><path fill="#3bbcf4" d="m50 13-6 7 5 4 4-3 11 12H50L40 22z" />
  </svg>
)
