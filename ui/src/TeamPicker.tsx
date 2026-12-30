import { Bot, ChevronDown, Plus, Settings2, ShieldCheck, Users, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { type Session, isDevice, local, profileKey, useData } from './api'
import { Field, Menu, Switch } from './parts'
import { modelTitle, useShared } from './state'
import { type Choice, type Options, type Plan, type Providers, type Role, RoleCard, choices, remoteRoles, role } from './pages/Workflow'
import './TeamPicker.css'

type Mode = 'Single' | 'Team' | 'Auto'
export type Preset = { mode: Mode; plan: Plan | null }
const modes = { Single: 'One assistant answers as usual.', Team: 'A coordinator combines work from two or three workers.',
  Auto: 'Use a team for parallel tasks. Otherwise use regular chat.' }

// No classification call, history lookup or draft upload. Prefer ordinary chat unless the request
// explicitly asks for parallel work or lists several tasks.
function parallel(text: string) {
  if (/\b(?:no team|(?:do not|don['’]t|never) (?:split|use (?:a )?team|parallelize)|ikke (?:del opp|bruk (?:et )?team|kjør parallelt)|uten team|sekvensielt|sequentially)\b/i.test(text)) return false
  return /\b(?:in parallel|parallelt|independent tasks|uavhengige oppgaver|del opp i|split (?:it |this )?into|use a team|bruk et team)\b/i.test(text)
    || /\b(?:check|test|review|compare|analyse|analyze|sjekk|sammenlign|analyser|vurder)\s+(?:two|three|2|3|to|tre)\s+\S+/i.test(text)
    || (text.match(/^\s*(?:[-*]|\d+[.)])\s+\S/gm)?.length ?? 0) >= 2
}

const key = (profile: string, session?: string) => profileKey('goolux:chat-team:' + JSON.stringify([profile, session ?? null]))
function read(profile: string | null, session?: string): Preset | null {
  if (!profile) return null
  try {
    const saved = JSON.parse(localStorage.getItem(key(profile, session)) ?? 'null') as Preset | null
    if (!saved || !Object.hasOwn(modes, saved.mode)) return null
    const p = saved.plan
    if (p && (!Array.isArray(p.workers) || ![2, 3].includes(p.workers.length) ||
      [p.coordinator, ...p.workers, ...(p.reviewer ? [p.reviewer] : [])].some(r =>
        !r || typeof r.model !== 'string' || typeof r.instructions !== 'string' || !Array.isArray(r.skills) || !Array.isArray(r.tools)))) return null
    return { mode: saved.mode, plan: p && { ...p, allow_remote: false } }
  } catch { return null }
}

function remember(profile: string | null, session: string | undefined, mode: Mode, plan: Plan | null) {
  if (!profile) return false
  try {
    localStorage.setItem(key(profile, session), JSON.stringify({ mode, plan: plan && { ...plan, allow_remote: false } }))
    return true
  } catch { return false }
}

const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
const all = (p: Plan) => [p.coordinator, ...p.workers, ...(p.reviewer ? [p.reviewer] : [])]

/** Session settings are independent of the currently selected remote assistant, chat folder and history.
 * The local catalogue is fetched only for a team or while configuring one. */
export function useTeam(session: Session | undefined, attached: boolean) {
  const s = useShared()
  const profile = s.profile.name
  const enabled = s.pairedTeams && s.pairedProviders
  // A fixed HTTP credential can change owners without any visible change to the profile.
  const { url, user, channel } = s.profile
  const storage = /^https?:/i.test(url) && !user?.trim() ? null : JSON.stringify([profile, url, user, channel])
  const [preset, setPreset] = useState<Preset>(() =>
    s.editor.current.team ?? (session && read(storage, session.id)) ?? { mode: 'Single', plan: read(storage)?.plan ?? null })
  const mode = enabled ? preset.mode : 'Single'
  const [open, show] = useState(false)
  const [context, setContext] = useState('')
  const [consent, allow] = useState('')
  const [note, setNote] = useState('')
  const team = mode === 'Team' || (mode === 'Auto' && !attached && parallel(s.draft))
  const load = enabled && (team || open)
  const catalogue = useData<Options>(load ? '/workflows' : null, local)
  const registry = useData<Providers>(load ? '/providers' : null, local)
  const providers = registry.data
  const locked = !!session && !s.remote
  const settings = locked ? session.settings : null
  const options = catalogue.data && { ...catalogue.data,
    workspaces: s.remote ? [] : catalogue.data.workspaces.filter(w => !session || w.id === session.workspace?.id),
    tools: catalogue.data.tools.filter(t => !settings?.tools || settings.tools.includes(t)),
    skills: catalogue.data.skills.filter(k => !settings?.skills || settings.skills.includes(k)) }
  const available = providers ? choices(providers) : []
  const assistant = s.remote ? undefined : options?.agents.find(a => a.name === (session?.agent ?? s.agent))
  const preferred = available.find(m => m.local && m.name === providers?.default) ?? available.find(m => m.local)
  const automatic = () => role(preferred?.name ?? '')
  const count = /\b(?:three|tre|3)\s+(?:workers|agents|agenter|arbeidere)\b/i.test(s.draft) ? 3 : 2
  const defaults: Plan = { agent: assistant?.name ?? options?.agents[0]?.name ?? '', coordinator: automatic(),
    workers: Array.from({ length: count }, automatic), reviewer: null, workspace_id: null,
    concurrency: count, timeout: 300, budget: 12, allow_remote: false }
  // A preset never widens the permissions of an existing chat.
  const stored = preset.plan ?? defaults
  const workspace_id = options?.workspaces.some(w => w.id === stored.workspace_id) ? stored.workspace_id : null
  const plan = { ...stored, agent: locked ? session.agent : stored.agent, workspace_id }
  const agent = options?.agents.find(a => a.name === plan.agent)
  const models = available.filter(m => m.local || (!agent?.local_only && !providers?.local_only))
  const remote = remoteRoles(plan, available)
  const restricted = !!plan.workspace_id && !remote ? options?.tools.filter(t => !agent?.tools || agent.tools.includes(t)) ?? [] : []
  const restrict = (r: Role) => ({ ...r, tools: r.tools.filter(t => restricted.includes(t)),
    skills: remote ? [] : r.skills.filter(k => options?.skills.includes(k)) })
  plan.coordinator = restrict(plan.coordinator)
  plan.workers = plan.workers.map(restrict)
  plan.reviewer = plan.reviewer && restrict(plan.reviewer)
  const min = plan.workers.length + 2 + Number(!!plan.reviewer)
  const destinations = models.filter(m => !m.local && all(plan).some(r => r.model === m.name)).map(m => m.name)
  const scope = remote ? JSON.stringify([profile, session?.id, s.draft, plan, destinations]) : ''
  const allowed = remote && consent === scope
  const excerpt = context.trim() ? '\n\nUser-provided context for this run:\n' + context.trim() : ''
  const remaining = 2000 - plan.coordinator.instructions.length - excerpt.length
  const loading = !options || !providers
  const error = catalogue.error || registry.error
  const invalid = error || (s.settings.profile && s.settings.profile !== profile ? `Choose Use ${profile} for Team before sending.`
    : loading ? 'Loading local team settings…'
    : !agent ? 'Choose a local assistant.'
    : all(plan).some(r => !models.some(m => m.name === r.model)) ? 'Choose available models for all team roles.'
    : plan.workspace_id && !options.workspaces.some(w => w.id === plan.workspace_id) ? 'Choose an available workspace.'
    : !within(plan.budget, min, 100) || !within(plan.timeout, 20, 1800) || !within(plan.concurrency, 1, 3) ? 'Check team limits.'
    : remaining < 0 ? 'Shorten the coordinator instructions or context.'
    : '')
  const problem = team && (attached ? 'Remove attachments or choose Single. Teams receive text only.'
    : s.draft.trim().length > 12000 ? 'Team requests must be at most 12,000 characters.' : invalid)
  const blocked = team && (!!problem || (remote && !allowed))

  function select(next: Preset) {
    s.editor.update({ team: next })
    setPreset(next)
    setNote('')
    allow('')
    if (session) remember(storage, session.id, next.mode, next.plan)
  }

  function update(patch: Partial<Plan>) {
    const next = { ...plan, ...patch, allow_remote: false }
    const external = remoteRoles(next, available)
    if (external) { next.workspace_id = null; setContext('') }
    const granted = options?.agents.find(a => a.name === next.agent)?.tools
    const scoped = (r: Role) => ({ ...r, skills: external ? [] : r.skills,
      tools: next.workspace_id ? r.tools.filter(t => !granted || granted.includes(t)) : [] })
    select({ mode, plan: { ...next, coordinator: scoped(next.coordinator), workers: next.workers.map(scoped), reviewer: next.reviewer && scoped(next.reviewer) } })
  }

  const submit = (draft: string) => {
    if (!team || blocked || draft !== s.draft) throw new Error('Check the current team settings before sending.')
    const input: Plan = { ...plan, allow_remote: allowed,
      coordinator: { ...plan.coordinator, instructions: plan.coordinator.instructions + (remote ? '' : excerpt) } }
    // Consent is a one-run decision, even if a request fails or the response is lost.
    allow('')
    return input
  }
  function sent(id: string) {
    remember(storage, id, mode, team ? plan : preset.plan)
    setContext('')
    allow('')
  }
  function save() {
    setNote(remember(storage, undefined, 'Single', plan) ? 'Profile preset saved.' : 'Could not save this preset.')
  }
  const changeMode = (value: Mode) => {
    if (value === 'Single') setContext('')
    select({ mode: value, plan: preset.plan })
  }
  const retry = () => { catalogue.reload(); registry.reload() }
  return { mode, enabled, locked, connected: s.remote, team, plan, open, show, models, options, remote, restricted, min, destinations, remaining, context, setContext,
    invalid, error, loading, retry, profile, storage, note, changeMode, save, update, defaults, submit, sent, problem, blocked, allowed,
    grant: (yes: boolean) => allow(yes ? scope : ''), clear: () => allow('') }
}

type Team = ReturnType<typeof useTeam>
export function TeamNotice({ t }: { t: Team }) {
  if (!t.team) return t.mode === 'Auto' ? <div className="team-notice">Auto · Single · Regular chat</div> : null
  const limits = t.options?.limits
  const model = t.plan.workers[0]?.model
  const serial = t.plan.concurrency === 1 || limits?.running === 1 || (!t.remote && limits &&
    t.plan.workers.every(w => w.model === model) && (limits.models[model] ?? limits.local_model) === 1)
  return <div className="team-notice">
    <div className="team-line" role="status">
      {t.mode === 'Auto' && <b>Auto · Team</b>}
      {!t.loading && <span>{t.plan.workers.length} workers{t.plan.reviewer && ' + reviewer'} · {t.remote ? 'Remote' : 'Local'}
        {t.plan.workspace_id && ' · Workspace enabled'}{t.context.trim() && ' · Context added'}</span>}
      <span>Only this request and team settings. No chat history or memory.</span>
    </div>
    {serial && !t.loading && <small>Workers will queue. The team or model allows one task at a time.</small>}
    {t.problem && <div className={t.loading && !t.error ? 'dim' : 'warn'}>{t.problem}</div>}
    {t.remote && <Switch label="Allow remote models for this run" value={t.allowed} set={t.grant}
      hint={t.destinations.join(', ') + ' can receive this request, role instructions and team output. No workspace, tools or skills.'} />}
  </div>
}

export function TeamPicker({ t, disabled }: { t: Team; disabled: boolean }) {
  if (!t.enabled) return null
  return <>
    <Menu trigger={toggle => <button className="pick team-mode" type="button" aria-label="Chat mode" title={'Chat mode · ' + t.mode}
      disabled={disabled} onClick={toggle}>{t.mode === 'Single' ? <Bot /> : <Users />}<span>{t.mode}</span><ChevronDown /></button>}>
      {(Object.keys(modes) as Mode[]).map(mode => <button type="button" key={mode} aria-label={mode} className={t.mode === mode ? 'on' : ''}
        aria-pressed={t.mode === mode} onClick={() => t.changeMode(mode)}>{mode}<small>{modes[mode]}</small></button>)}
    </Menu>
    {t.team && <Coordinator t={t} disabled={disabled} />}
    {t.mode !== 'Single' && <button type="button" className="icon team-config" aria-label="Team settings" title="Team settings"
      aria-haspopup="dialog" disabled={disabled} onClick={() => t.show(true)}><Settings2 /></button>}
    {t.open && createPortal(<Drawer t={t} />, document.body)}
  </>
}

function Coordinator({ t, disabled }: { t: Team; disabled: boolean }) {
  const { plan, models, update } = t
  const value = plan.coordinator.model
  return <Menu trigger={toggle => <button className="pick" type="button" aria-label="Coordinator model"
    title={'Coordinator · ' + value} disabled={disabled || t.loading} onClick={toggle}>
    <Bot /><span className="cut">{value ? modelTitle(value) : 'Coordinator'}</span><ChevronDown /></button>}>
    <h4>Coordinator model</h4>
    {models.map((m: Choice) => <button type="button" key={m.name} className={value === m.name ? 'on' : ''}
      onClick={() => update({ coordinator: { ...plan.coordinator, model: m.name } })}>{m.name}<small>{m.source} · {m.local ? 'local' : 'remote'}</small></button>)}
    {!models.length && <p className="menu-note dim">No eligible models. Check Providers in Settings.</p>}
  </Menu>
}

function Drawer({ t }: { t: Team }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  const close = () => box.current?.close()
  const { plan, options, update, min, models, remote } = t
  const last = plan.workers.length - 1
  const props = { models, tools: t.restricted, skills: options?.skills ?? [], remote }
  return <dialog className="team-drawer workflow" ref={box} aria-label="Team settings" onClose={() => t.show(false)}>
    <div className="team-bar"><Users /><h2 className="grow">Team settings</h2>
      <button className="icon" type="button" aria-label="Close team settings" onClick={close}><X /></button></div>
    <div className="team-body">
      {t.invalid && <div role="status" className="row warn">{t.invalid}
        {t.error && <button type="button" className="btn" onClick={t.retry}>Try again</button>}</div>}
      {options && !t.loading && <>
        <div className="team-line"><span className="grow">{isDevice() ? 'Runs on your paired server' : 'Managed on this computer'}</span>
          {remote ? <span className="warn">Remote permission required</span> : <span className="row ok"><ShieldCheck />Local models</span>}</div>
        <RoleCard {...props} label="Coordinator" value={plan.coordinator} update={coordinator => update({ coordinator })} />
        {plan.workers.map((worker, i) => <RoleCard {...props} key={i} label={'Worker ' + (i + 1)} value={worker}
          update={next => update({ workers: plan.workers.map((w, n) => n === i ? next : w) })}
          remove={last === 2 && i === last ? () => update({ workers: plan.workers.slice(0, 2), concurrency: Math.min(2, plan.concurrency) }) : undefined} />)}
        {plan.reviewer && <RoleCard {...props} label="Reviewer" value={plan.reviewer}
          update={reviewer => update({ reviewer })} remove={() => update({ reviewer: null })} />}
        <div className="team-line">
          {last < 2 && <button type="button" className="btn" onClick={() => update({
            workers: [...plan.workers, t.defaults.coordinator], concurrency: plan.concurrency === 2 ? 3 : plan.concurrency })}><Plus />Add worker</button>}
          {!plan.reviewer && <button type="button" className="btn" onClick={() => update({ reviewer: t.defaults.coordinator })}><Plus />Add reviewer</button>}
          <button className="link" type="button" onClick={() => update(t.defaults)}>Local defaults</button>
        </div>
        <details>
          <summary>Limits and access</summary>
          <div className="team-advanced">
            <Field label="Local assistant"><select disabled={t.locked} value={plan.agent} onChange={e => update({ agent: e.target.value })}>
              {!options.agents.some(a => a.name === plan.agent) && <option value={plan.agent}>Choose an assistant</option>}
              {options.agents.map(a => <option key={a.name} value={a.name}>{a.title}</option>)}
            </select></Field>
            <Field label="Workspace"><select disabled={remote || t.connected || !options.workspaces.length} value={plan.workspace_id ?? ''} onChange={e => update({ workspace_id: e.target.value || null })}>
              <option value="">No workspace</option>
              {options.workspaces.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select></Field>
            <Field label="Timeout (s)"><input type="number" min={20} max={1800} value={plan.timeout || ''} onChange={e => update({ timeout: Number(e.target.value) })} /></Field>
            <Field label="Call budget"><input type="number" min={min} max={100} value={plan.budget || ''} onChange={e => update({ budget: Number(e.target.value) })} /></Field>
            <Field label="Parallel workers"><select value={plan.concurrency} onChange={e => update({ concurrency: Number(e.target.value) })}>
              {plan.workers.map((_, i) => <option key={i}>{i + 1}</option>)}
            </select></Field>
            <small className="soft">Allow at least {min} calls for all roles. {t.connected ? 'Desktop folders stay separate in connected chats.' : 'Choose tools and skills under each role.'}</small>
          </div>
        </details>
        {!remote && <details>
          <summary>Context for this run{t.context.trim() && ' · Added'}</summary>
          <Field label="Coordinator context" hint="Paste only what you want to share. Stored with this job and used to plan assignments, never added to your preset.">
            <textarea rows={3} maxLength={2000} value={t.context} onChange={e => t.setContext(e.target.value)} />
          </Field>
          <small className={t.remaining < 0 ? 'warn' : 'dim'}>{t.remaining} characters left for instructions and context combined.</small>
        </details>}
        {t.storage ? <div className="team-preset">
          <small className="soft">This device remembers team settings for each chat. A profile preset reuses roles, instructions and limits in new chats on {t.profile}. Remote permission is never saved.</small>
          <div className="team-line"><button className="btn" type="button" disabled={!!t.invalid} onClick={t.save}>Save preset</button>
            <button className="link" type="button" disabled={!read(t.storage)?.plan}
              onClick={() => { const preset = read(t.storage)?.plan; if (preset) update(preset) }}>Load preset</button>
            <span role="status" className="soft">{t.note}</span>
          </div>
        </div> : <small className="soft">This connection has no identified user. Presets and automatic restoration of team settings are off. Job history still includes role instructions.</small>}
      </>}
    </div>
    <div className="team-bar"><small className="soft grow">No automatic use of chat history or memory.</small>
      <button className="btn primary" type="button" onClick={close}>Done</button></div>
  </dialog>
}
