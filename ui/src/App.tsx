import { Box, ChevronDown, ChevronsLeft, ChevronsRight, Database, Folder, Layers, ShieldCheck, Menu as MenuIcon, MessageSquarePlus, Minus, Settings as Gear, Square, X, Zap } from 'lucide-react'
import { type PointerEvent as Press, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Pair from './Pair'
import Palette from './Palette'
import Workbench from './Workbench'
import { type Agent, type Info, type Model, type SessionRow, type Settings, type Skill, type ToolRow, type Workspace, WORKING, changed, chooseDesktop, desktopLink, isDevice, local, sharedDesktop, unpaired, use, useChanges, useData } from './api'
import { LIMITS, LOOK, getLook, setLook, useLook } from './appearance'
import { HeaderBrand, Mountain } from './art'
import { Banner } from './loomi'
import { BRAND } from './brand'
import Compare from './pages/Compare'
import { AgentsPage } from './Agents'
import DeskView, { openSession, showSession, useDesk, useDeskKeys } from './Desk'
import { bindSession, newTab, panes } from './layout'
import { useEditors } from './composition'
import Context from './Context'
import Monitor from './Monitor'
import { firstPage } from './Folders'
import Home from './Home'
import Approvals, { useWaiting } from './Inbox'
import { Menu } from './parts'
import Memory from './pages/Memory'
import Models from './pages/Models'
import Workflow from './pages/Workflow'
import Projects from './pages/Projects'
import Sessions from './pages/Sessions'
import SettingsPage from './pages/Settings'
import Skills from './pages/Skills'
import { type Page, Shared, type State, type Tab, useKept, useShared } from './state'
import StatusBar from './StatusBar'

const NAV: [Page, string, typeof Layers][] = [['sessions', 'Sessions', Layers], ['projects', 'Projects', Folder], ['skills', 'Skills', Zap], ['models', 'Models', Box], ['memory', 'Memory', Database], ['settings', 'Settings', Gear]]
/** Below this width the context and the workbench lie over the conversation instead of beside it. */
const WIDE = 1100

export default function App() {
  return unpaired() ? <Pair /> : <Harness />
}

export function Startup({ error }: { error?: string }) {
  return <div className="home start">
    <h1><Banner welcome visual={error ? 'error' : 'idle'} /></h1>
    {error && window.__TAURI__ && <div className="row">
      <button className="btn" onClick={() => location.reload()}>Try again</button>
      <button className="btn" onClick={() => chooseDesktop(false)}>Use local profile</button>
    </div>}
    <p role="status">{error ? <span className="error">{error}. {window.__TAURI__ ? `Start the app again, or run “${BRAND.command} doctor” in a terminal.` : isDevice() ? `Is this device on your network or VPN? Open ${BRAND.name} again once it is.` : `Open the address that “${BRAND.command} serve” shows.`}</span> : 'Starting…'}</p>
  </div>
}

function Harness() {
  const [revoked, setRevoked] = useState(false)
  useEffect(() => {
    const stop = () => setRevoked(true)
    window.addEventListener('goolux-disconnected', stop)
    return () => window.removeEventListener('goolux-disconnected', stop)
  }, [])
  if (revoked) return <Startup error="This pairing is no longer active. Open the local profile to pair again" />
  return <ConnectedWindow />
}

function ConnectedWindow() {
  useChanges()
  const { data: settings, error } = useData<Settings>('/settings', local)
  // Another device can change the startup connection. Keep this window and its unsent draft on the current harness.
  const [selection, select] = useState<string | null>(null)
  const profile = settings?.profiles.find(p => p.name === selection) ??
    settings?.profiles.find(p => p.name === settings.profile) ?? settings?.profiles[0]
  useEffect(() => { if (profile) select(profile.name) }, [profile?.name])
  if (!settings || !profile) return <Startup error={error} />
  use(profile)
  // A new key starts everything afresh: nothing from one harness stays on screen under another's name.
  return <Window key={JSON.stringify([profile.name, profile.url, profile.user, profile.channel])} settings={settings} selection={profile.name} select={select} />
}

function Window({ settings, selection, select }: { settings: Settings; selection: string; select: (name: string) => void }) {
  const profile = settings.profiles.find(p => p.name === selection)!
  const remote = profile.url !== 'local'
  const ssh = profile.url.startsWith('ssh://')
  const { data: info, error: problem } = useData<Info>('/info', undefined, 15_000)
  const host = useData<Info>(remote && isDevice() ? '/info' : null, local, 30000)
  const hostCapabilities = (remote ? host.data : info)?.capabilities
  const pairedProviders = !isDevice() || !!hostCapabilities?.includes('paired_providers')
  const pairedTeams = !isDevice() || !!hostCapabilities?.includes('paired_teams')
  const online = info && !problem
  const skills = useData<{ skills: Skill[] }>(online ? '/skills' : null)
  const workspaces = useData<{ workspaces: Workspace[] }>(online ? '/workspaces' : null)
  // Asked often while a session works somewhere, so that the dots of the tabs and the session manager follow it.
  const [busy, setBusy] = useState(false)
  const sessions = useData<{ sessions: SessionRow[] }>(online ? '/sessions' : null, undefined, busy ? 3000 : 20_000)
  useEffect(() => setBusy(!!sessions.data?.sessions.some(x => WORKING.includes(x.status ?? ''))), [sessions.data])
  const memory = useData<{ memory: unknown[] }>(online ? '/memory' : null)
  const agents = useData<{ agents: Agent[] }>(online && remote ? '/agents' : null)
  const [page, setPage] = useState<Page>(firstPage)
  const [desk, change] = useDesk(profile)
  useDeskKeys(desk, change)
  // The session of the chat in front: the context, the status bar and the workbench show that one.
  const tab = desk.tabs.find(t => t.id === desk.active) ?? desk.tabs[0]
  const inFront = panes(tab.root).find(x => x.id === tab.focus)
  const front = inFront?.kind === 'chat' ? inFront : panes(tab.root).find(x => x.kind === 'chat')
  const session = front?.session ?? null
  const { editorFor, bind, unsent } = useEditors()
  const selected = editorFor(front?.id ?? tab.id, session).current
  const defaultAgent = remote ? agents.data?.agents[0]?.name ?? '' : settings.agents[0].name
  const agent = selected.agent ?? defaultAgent
  // A remote harness may give each assistant its own models and tools: ask for those of the one in use.
  const inUse = (session && sessions.data?.sessions.find(x => x.id === session)?.agent) || agent || agents.data?.agents[0]?.name || ''
  const of = `?agent=${encodeURIComponent(inUse)}`
  const models = useData<{ models: Model[]; problems: Record<string, string>; default?: string }>(online && (!remote || inUse) ? `/models${of}` : null, undefined, 60_000)
  const tools = useData<{ tools: ToolRow[] }>(online && (!remote || inUse) ? `/tools${of}` : null)
  const [toast, setToast] = useState('')
  const [side, setSide] = useState(false)
  // The context is kept shown or hidden between starts; a small window starts without it, since there it covers the conversation.
  const [contextKept, keepContext] = useKept('context-shown', true)
  const [context, showContext] = useState(() => contextKept && window.innerWidth > WIDE)
  useEffect(() => {
    const wide = window.matchMedia(`(min-width: ${WIDE + 1}px)`)
    const reflect = () => showContext(wide.matches && contextKept)
    wide.addEventListener('change', reflect)
    return () => wide.removeEventListener('change', reflect)
  }, [contextKept])
  const setContext = useCallback((shown: boolean) => { showContext(shown); if (window.innerWidth > WIDE) keepContext(shown) }, [keepContext])
  const [rail, setRail] = useKept('rail', false)
  const [hidden, setHidden] = useKept('menu-hidden', false)
  const [bench, setBench] = useState<State['bench']>(null)
  const [palette, setPalette] = useState(false)
  const fail = useCallback((e: unknown) => setToast(e instanceof Error ? e.message : String(e)), [])

  // The open session's folder. A session that was just made is not in the list yet; it has the folder it was started in.
  const row = session ? sessions.data?.sessions.find(x => x.id === session) : undefined
  const folder = workspaces.data?.workspaces.find(w => w.id === (row ? row.workspace_id : selected.workspaceId)) ?? null
  const openBench = useCallback((tab: Tab | null, file?: string) => setBench(b => tab ? { tab, file: file ?? b?.file } : null), [])

  const forChat: State['forChat'] = (pane, id) => {
    const editor = editorFor(pane, id)
    const choice = editor.current
    const existing = id ? sessions.data?.sessions.find(x => x.id === id) : undefined
    return {
      editor, draft: choice.draft, setDraft: draft => editor.update({ draft }),
      model: existing?.model ?? choice.model ?? 'auto',
      agent: existing?.agent ?? choice.agent ?? defaultAgent,
      workspace: workspaces.data?.workspaces.find(w => w.id === (existing ? existing.workspace_id : choice.workspaceId)) ?? null,
      pickModel: model => editor.update({ model }),
      pickAgent: agent => editor.update({ agent, ...(remote ? { model: 'auto' } : {}) }),
      pickWorkspace: w => { editor.update({ workspaceId: w?.id ?? null, mode: undefined }); changed('/workspaces') },
      bindChat: sessionId => {
        bind(pane, editor, sessionId)
        change(d => bindSession(d, pane, id ?? null, sessionId))
      },
    }
  }
  const state: State = {
    folder, bench, openBench, pairedTeams, pairedProviders,
    settings, profile, remote, ssh, shell: !isDevice() && !!info?.capabilities.includes('terminal') && (!remote || ssh), info, problem, page, session, remoteAgents: agents.data?.agents ?? [], fail,
    forChat, ...forChat(front?.id ?? tab.id, session), unsent, focused: true, catalogAgent: inUse,
    models: (models.data?.models ?? []).filter(m => !m.embeddings), standard: models.data?.default ?? 'auto', modelProblems: models.data?.problems ?? {},
    skills: skills.data?.skills ?? [], tools: tools.data?.tools ?? [], workspaces: workspaces.data?.workspaces ?? [], sessions: sessions.data?.sessions ?? [],
    memoryCount: memory.data?.memory.length ?? null,
    go: p => { setPage(p); setSide(false) },
    open: (id, defaults) => {
      if (id) change(d => openSession(d, id))
      else if (front && !session && !selected.draft && !selected.files.length && !selected.sending) {
        if (defaults) editorFor(front.id).update({ ...defaults, ...('workspaceId' in defaults && { mode: undefined }) })
        change(d => openSession(d, null))
      } else {
        const next = newTab()
        if (defaults) editorFor(next.focus).update(defaults)
        change(d => ({ ...d, tabs: [...d.tabs, next], active: next.id }))
      }
      setPage('home'); setSide(false)
    },
    openTab: (id, beside) => { change(d => showSession(d, id, beside)); setPage('home'); setSide(false) },
    connect: name => {
      if (name !== profile.name && unsent && !confirm('Switch harnesses and discard unsent drafts and attachments in this window?')) return false
      local.patch('/settings', { profile: name }).then(() => { select(name); changed('/settings', '/workflows/chat/') }, fail)
      return true
    },
    can: c => info?.capabilities.includes(c) ?? false,
  }
  // A harness that was started again has ended what ran and closed its terminals; a lost connection has not. started_at tells them apart.
  const began = useRef<number | undefined>(undefined)
  useEffect(() => {
    const now = info?.started_at
    if (now && began.current && now !== began.current) setToast(`${profile.name === 'Local Harness' ? 'The harness' : profile.name} was started again: answers that were running were interrupted, and its terminals were closed.`)
    if (now) began.current = now
  }, [info?.started_at, profile.name])

  const more = useMemo<[string, string, () => void][]>(() => [
    ...(state.can('files') ? [['Show files', 'Files', () => openBench('files')], ['Show changes', 'Changes', () => openBench('changes')]] as [string, string, () => void][] : []),
    ...(state.shell ? [['Show the terminal', 'Terminal', () => openBench('terminal')]] as [string, string, () => void][] : []),
    [context ? 'Hide the context' : 'Show the context', 'Show or hide the context', () => setContext(!context)],
    [rail ? 'Show the menu’s text' : 'Hide the menu’s text', 'Show or hide the menu’s text', () => setRail(!rail)],
    [hidden ? 'Show the menu' : 'Hide the menu', 'Show or hide the menu', () => setHidden(!hidden)],
    ['Make everything larger', 'Make everything larger', () => setLook({ zoom: getLook().zoom + 0.1 })],
    ['Make everything smaller', 'Make everything smaller', () => setLook({ zoom: getLook().zoom - 0.1 })],
    ['Normal size', 'Normal size', () => setLook({ zoom: 1 })],
    ['Appearance', 'Settings', () => state.go('settings')],
  ], [state, context, setContext, rail, setRail, hidden, setHidden, openBench])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      const inside = (e.target as Element | null)?.closest?.('.shell, .editor')      // these have their own use for most of them
      const bench = (tab: Tab, able: boolean) => able ? () => openBench(state.bench?.tab === tab ? null : tab) : undefined
      const act = e.shiftKey
        ? { e: bench('files', state.can('files')), g: bench('changes', state.can('git')), b: () => setHidden(!hidden) }[key]
        : inside ? undefined
          : { n: () => state.open(null), ',': () => state.go('settings'), k: () => setPalette(p => !p), b: () => { setRail(!rail); setHidden(false) }, '.': () => setContext(!context), j: bench('terminal', state.shell) }[key]
      if (act) { e.preventDefault(); act() }
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  }, [state, rail, setRail, hidden, setHidden, context, setContext, openBench])

  const Body = { home: Home, sessions: Sessions, projects: Projects, skills: Skills, models: Models, memory: Memory, settings: SettingsPage, compare: Compare, agents: AgentsPage, approvals: Approvals, workflow: Workflow }[page]
  const shownContext = context && !bench
  return (
    <Shared.Provider value={state}>
      <div className="app">
        {window.__TAURI__ ? <TitleBar /> : <div />}
        <div className={`body${shownContext ? '' : ' narrow'}${rail ? ' rail' : ''}${hidden ? ' noside' : ''}${bench ? ' benched' : ''}`}>
          <Side open={side} rail={rail} fold={() => setRail(!rail)} showContext={() => setContext(true)} />
          <Grip which="side" />
          <main className="main" onClick={() => setSide(false)}>
            <div>
              <div className="row only-small topbar"><button className="icon" aria-label="Open the menu" onClick={e => { e.stopPropagation(); setSide(true) }}><MenuIcon /></button>{!window.__TAURI__ && <HeaderBrand />}</div>
              {settings.profile && settings.profile !== profile.name && <div className="row wrap notice" role="status">
                <span className="grow">Another window selected {settings.profile}. This chat stays on {profile.name}.</span>
                <button className="btn" onClick={() => state.connect(profile.name)}>Use {profile.name} for Team</button>
              </div>}
            </div>
            {page === 'home' ? <DeskView desk={desk} change={change} /> : <div className="scroll"><Body key={page} /></div>}
          </main>
          {bench && <Workbench />}
          {shownContext && <><Context close={() => setContext(false)} /><Grip which="context" /></>}
        </div>
        <StatusBar context={shownContext} toggle={() => { setContext(bench ? true : !context); setBench(null) }} hidden={hidden} hide={() => setHidden(!hidden)} />
      </div>
      {palette && <Palette close={() => setPalette(false)} more={more} />}
      {toast && <div className="toast" role="alert"><span>{toast}</span><button className="icon" aria-label="Close" onClick={() => setToast('')}><X /></button></div>}
    </Shared.Provider>
  )
}

/** The edge of a panel, to make it wider or narrower: dragged, or with the arrow keys. A double-click gives the standard width back. */
function Grip({ which }: { which: 'side' | 'context' }) {
  const look = useLook()
  const [on, setOn] = useState(false)
  const [low, high] = LIMITS[which]
  const set = (width: number) => setLook(which === 'side' ? { side: width } : { context: width })
  const press = (e: Press<HTMLDivElement>) => {
    e.preventDefault()
    const grip = e.currentTarget
    grip.setPointerCapture(e.pointerId)
    const from = e.clientX, width = look[which], way = which === 'side' ? 1 : -1
    let now = width
    setOn(true)
    document.body.classList.add('resizing')
    const move = (m: PointerEvent) => {
      now = Math.round(Math.min(high, Math.max(low, width + way * (m.clientX - from) / look.zoom)))
      document.documentElement.style.setProperty(`--w-${which}`, `${now}px`)
    }
    const up = () => {
      grip.removeEventListener('pointermove', move)
      grip.removeEventListener('pointerup', up)
      grip.removeEventListener('pointercancel', up)
      document.body.classList.remove('resizing')
      setOn(false)
      set(now)
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', up)
    grip.addEventListener('pointercancel', up)
  }
  return <div className={`grip ${which}-grip${on ? ' on' : ''}`} role="separator" aria-orientation="vertical" tabIndex={0}
    aria-label={which === 'side' ? 'Width of the menu' : 'Width of the context'} aria-valuemin={low} aria-valuemax={high} aria-valuenow={look[which]}
    title="Drag to change the width, double-click for the standard width" onPointerDown={press} onDoubleClick={() => set(LOOK[which])}
    onKeyDown={e => { const step = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (step) { e.preventDefault(); set(look[which] + (which === 'side' ? step : -step)) } }} />
}

function TitleBar() {
  const s = useShared()
  const link = desktopLink()
  const useSharedProfile = !sharedDesktop()
  const win = window.__TAURI__.window.getCurrentWindow()
  return (
    <div className="titlebar" data-tauri-drag-region onDoubleClick={() => win.toggleMaximize()}>
      <span data-tauri-drag-region className="grow"><HeaderBrand desktop /></span>
      {link && !link.revoked && <button className="profile-toggle" title={useSharedProfile ? 'Switch to the paired server' : 'Switch to this computer'}
        aria-label={useSharedProfile ? 'Use shared profile' : 'Use local profile'} onClick={() => {
          if (!s.unsent || confirm('Switch profiles and discard this unsent draft?')) chooseDesktop(useSharedProfile)
        }}>{useSharedProfile ? 'Local profile' : 'Shared profile'} <ChevronDown /></button>}
      <button aria-label="Minimise" onClick={() => win.minimize()}><Minus /></button>
      <button aria-label="Maximise" onClick={() => win.toggleMaximize()}><Square /></button>
      <button aria-label="Close" className="close" onClick={() => win.close()}><X /></button>
    </div>
  )
}

function Side({ open, rail, fold, showContext }: { open: boolean; rail: boolean; fold: () => void; showContext: () => void }) {
  const s = useShared()
  const waiting = useWaiting()
  return (
    <nav className={open ? 'side open' : 'side'} aria-label="Main">
      {!window.__TAURI__ && <div className="brand" title={BRAND.byline}><HeaderBrand collapsed={rail && !open} /></div>}
      <button className="nav new" title="New session (Ctrl+N)" onClick={() => s.open(null)}><MessageSquarePlus /><span className="grow">New session</span><kbd>Ctrl+N</kbd></button>
      {NAV.map(([page, title, Icon]) => (
        <button key={page} className={s.page === page ? 'nav on' : 'nav'} aria-current={s.page === page ? 'page' : undefined} title={title} onClick={() => s.go(page)}><Icon /><span>{title}</span></button>
      ))}
      {waiting !== null && <button className={s.page === 'approvals' ? 'nav on' : 'nav'} aria-current={s.page === 'approvals' ? 'page' : undefined}
        title={`Approvals: ${waiting} waiting for you`} onClick={() => s.go('approvals')}><ShieldCheck /><span className="grow">Approvals</span>{waiting > 0 && <span className="count" aria-label={`${waiting} waiting`}>{waiting}</span>}</button>}
      <hr />
      <Menu className="menu down" trigger={toggle => (
        <button className="conn" title={s.remote ? `Connected to ${s.profile.name}` : 'Running on this computer'} onClick={toggle}><Light /><b>{s.remote ? 'Connected:' : 'Running:'}</b><span className="cut grow">{s.remote ? s.profile.name : 'Locally'}</span><ChevronDown /></button>
      )}>
        {s.settings.profiles.map(p => <button key={p.name} className={p.name === s.profile.name ? 'on' : ''} onClick={() => s.connect(p.name)}>{p.name}<small>{p.url === 'local' ? 'This computer' : p.url}{p.channel !== 'stable' && ` · ${p.channel}`}</small></button>)}
        <button onClick={() => s.go('settings')}>Add a connection…</button>
      </Menu>
      {!rail && <Monitor showContext={showContext} />}
      <div className="maker" title={BRAND.byline}><Mountain /><b>{BRAND.company.toUpperCase()}</b>
        <button className="icon" aria-pressed={rail} aria-label={rail ? 'Show the menu’s text' : 'Hide the menu’s text'} title={`${rail ? 'Show' : 'Hide'} the menu’s text (Ctrl+B)`} onClick={fold}>{rail ? <ChevronsRight /> : <ChevronsLeft />}</button></div>
    </nav>
  )
}

export function Light() {
  const s = useShared()
  return <i className={s.problem ? 'dot bad' : s.info ? 'dot' : 'dot off'} />
}
