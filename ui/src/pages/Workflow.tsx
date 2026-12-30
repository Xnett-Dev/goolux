// Runs use the desktop registry even when the original chat belongs to a connected harness.
import { Bot, ChevronDown, CircleCheck, Clock3, History, LockKeyhole, Maximize2, Minimize2, Minus, Pause, Play, Plus, RefreshCw, RotateCcw, Search, Send, ShieldCheck, SlidersHorizontal, Square, Users, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type Agent, ApiError, changed, isDevice, local, useData } from '../api'
import { since } from '../Agents'
import { useRegistry } from './Providers'
import { CopyButton, Field, Switch, Text } from '../parts'
import { useShared } from '../state'
import './workflow.css'

export type Role = { model: string; tools: string[]; skills: string[]; instructions: string }
export type Plan = {
  agent: string; coordinator: Role; workers: Role[]; reviewer: Role | null
  workspace_id: string | null; concurrency: number; budget: number; timeout: number; allow_remote: boolean
}
type Step = {
  id: string; role: string; phase: string; model: string; local: boolean; status: string; request: string; summary: string; reason: string | null
  tokens?: number | null; worker: number | null; paused: boolean; output: string
  controls: { key: string; action: string; text: string; status: string; at: number }[]
  ttft_ms: number | null; tokens_per_second: number | null; elapsed_ms: number | null; cost: number | null
}
export type Job = {
  more?: boolean
  session_id: string
  chat?: { profile: string; session_id: string; after_turn?: string | null } | null
  id: string; status: string; request: string; answer: string | null; reason: string | null
  created_at: number; finished_at: number | null; plan: Plan; children: Step[]
  events: { seq: number; type: string; at: number; data: { id?: string; worker?: number; role?: string; status?: string; tool?: string; ms?: number; event?: string; model?: string } }[]
}
export type Options = { limits?: { running: number; local_model: number; models: Record<string, number> }; jobs: Job[]; plan: Plan | null; agents: Agent[]; workspaces: { id: string; title: string }[]; tools: string[]; skills: string[] }
export type Providers = NonNullable<ReturnType<typeof useRegistry>['data']>
export type Choice = { name: string; local: boolean; source: string }
export const role = (model: string): Role => ({ model, instructions: '', tools: [], skills: [] })
const roles = (p: Plan) => [p.coordinator, ...p.workers, ...(p.reviewer ? [p.reviewer] : [])]
const done = (status: string) => ['completed', 'failed', 'cancelled', 'interrupted'].includes(status)
const words = (name: string) => name.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const path = (id: string) => '/workflows/' + encodeURIComponent(id)
export const choices = (providers: Providers): Choice[] => providers.models.flatMap(m => {
  const p = providers.providers.find(p => p.name === m.provider)
  if (!p?.enabled || m.embeddings || ('pictures' in m && m.pictures)) return []
  const origin = p.origin === 'ops-center' ? 'Ops Center' : m.local ? 'Local' : 'External'
  return [{ name: m.name, local: m.local, source: origin.toLowerCase() === m.provider ? `${origin} model` : `${origin} · ${m.provider}` }]
})
export const remoteRoles = (plan: Plan, models: Choice[]) => roles(plan).some(r => models.some(m => m.name === r.model && !m.local))

function initialPlan(options: Options, providers: Providers, models: Choice[]): Plan {
  // A saved plan is a convenience, never permission to send this request to another service.
  if (options.plan) return { ...options.plan, allow_remote: false }
  const first = models.find(m => m.local && m.name === providers.default) ?? models.find(m => m.local)
  return { coordinator: role(first?.name ?? ''), workers: [], reviewer: null, agent: options.agents[0]?.name ?? '',
    workspace_id: null, concurrency: 2, budget: 12, timeout: 300, allow_remote: false }
}

/** A single search across qualified model names and origins, even for providers with the same model ID. */
export function ModelChoice({ label, models, value, choose }: { label: string; models: Choice[]; value: string; choose: (model: string) => void }) {
  const [search, filter] = useState('')
  const [open, show] = useState(false)
  const control = useRef<HTMLButtonElement>(null)
  const selected = models.find(m => m.name === value)
  const matching = models.filter(m => (m.name + ' ' + m.source).toLowerCase().includes(search.toLowerCase().trim()))
  const close = () => { show(false); filter(''); control.current?.focus() }
  return <div className="wf-model" onKeyDown={e => { if (open && e.key === 'Escape') close() }}>
    <button type="button" className="row" aria-label={`Choose model for ${label}`} aria-expanded={open} ref={control} onClick={() => open ? close() : show(true)}>
      <span className="grow"><b>{value || 'Choose a model'}</b><small className={selected ? 'soft' : 'warn'}>{selected?.source ?? (value ? 'Unavailable' : 'No model selected')}</small></span><ChevronDown />
    </button>
    {open && <div className="wf-picker">
      <div className="row"><Search /><input type="search" className="search" autoFocus aria-label="Find a model" placeholder="Search by provider, model or origin" value={search}
        onChange={e => filter(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (matching.length === 1) { choose(matching[0].name); close() } } }} /></div>
      <div className="wf-matches">{matching.map(m => <button type="button" key={m.name} aria-pressed={value === m.name} onClick={() => { choose(m.name); close() }}>
        <b>{m.name}</b><small>{m.source}</small>
      </button>)}{!matching.length && <p className="soft">No matching models available.</p>}</div>
    </div>}
  </div>
}

export function Scope({ name, items, selected, change }: { name: string; items: string[]; selected: string[]; change: (next: string[]) => void }) {
  return <details className="wf-scope"><summary>{name} · {selected.length} selected</summary>
    <div>{items.map(item => <Switch key={item} label={item} value={selected.includes(item)}
      set={on => change(on ? [...selected, item] : selected.filter(x => x !== item))} />)}</div>
  </details>
}

export function RoleCard({ label, value, update, remove, models, skills, tools, remote }: {
  label: string; value: Role; update: (r: Role) => void; remove?: () => void
  models: Choice[]; skills: string[]; tools: string[]; remote: boolean
}) {
  const Icon = label === 'Reviewer' ? ShieldCheck : label.startsWith('Worker') ? Users : Bot
  return <section className="wf-role" aria-label={label}>
    <div className="wf-role-head">
      <span className="row"><Icon /><b>{label}</b></span>
      <ModelChoice label={label} models={models} value={value.model} choose={model => update({ ...value, model })} />
      {remove && <button type="button" className="icon" aria-label={`Remove ${label}`} onClick={remove}><X /></button>}
    </div>
    <details>
      <summary>Instructions and access{value.instructions && ' · Customized'}{value.tools.length > 0 && ` · ${value.tools.length} tools`}{value.skills.length > 0 && ` · ${value.skills.length} skills`}</summary>
      <Field label={`${label} instructions`}><textarea rows={2} maxLength={2000} placeholder="What should this role focus on?" value={value.instructions} onChange={e => update({ ...value, instructions: e.target.value })} /></Field>
      {remote ? <small>Tools and skills are off for every role in this run.</small> : <>
        {tools.length ? <Scope name="Tools" items={tools} selected={value.tools} change={tools => update({ ...value, tools })} /> : <small>Select a local workspace to use tools.</small>}
        {skills.length > 0 && <Scope name="Skills" items={skills} selected={value.skills} change={skills => update({ ...value, skills })} />}
      </>}
    </details>
  </section>
}

function RemoteConsent({ allow, change }: { allow: boolean; change: (b: boolean) => void }) {
  return <div className="wf-consent"><Switch label="Allow remote models for this run" value={allow} set={change}
    hint="Selected providers can receive this prompt, role instructions and generated work. Workspaces, tools and skills are off for every role." /></div>
}

// Keep the key when resending a request whose response was lost. A changed request starts a different job.
function usePost(onJob: (job: Job) => void) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const previous = useRef({ input: '', key: '' })
  async function post(url: string, data: object) {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      const input = url + JSON.stringify(data)
      if (input !== previous.current.input) previous.current = { input, key: crypto.randomUUID() }
      const job = await local.post(url, url.endsWith('/cancel') ? data : { key: previous.current.key, ...data })
      previous.current = { input: '', key: '' }
      onJob(job)
    } catch (e) { fail(message(e)) } finally { setBusy(false) }
  }
  return { post, busy, error }
}

function Setup({ options, providers, onJob }: { options: Options; providers: Providers; onJob: (job: Job) => void }) {
  const models = choices(providers)
  const [plan, setPlan] = useState(() => initialPlan(options, providers, models))
  const [request, type] = useState('')
  const { post, busy, error } = usePost(onJob)
  const agent = options.agents.find(a => a.name === plan.agent)
  const coordinated = plan.workers.length > 0
  const minBudget = coordinated ? plan.workers.length + 2 + Number(!!plan.reviewer) : 1
  const remote = remoteRoles(plan, models)
  const available = models.filter(m => m.local || (!providers.local_only && !agent?.local_only))
  const unavailable = roles(plan).some(r => !available.some(m => m.name === r.model))
  const restricted = !remote && plan.workspace_id ? options.tools.filter(t => !agent?.tools || agent.tools.includes(t)) : []
  const invalid = !agent || unavailable || (remote && !plan.allow_remote) || !request.trim() || plan.budget < minBudget
  const update = (patch: Partial<Plan>) => {
    const next = { ...plan, ...patch, allow_remote: false }
    const noAccess = remoteRoles(next, models)
    if (noAccess) next.workspace_id = null
    const limit = options.agents.find(a => a.name === next.agent)?.tools
    const scoped = (r: Role) => ({ ...r, skills: noAccess ? [] : r.skills,
      tools: next.workspace_id ? r.tools.filter(t => !limit || limit.includes(t)) : [] })
    setPlan({ ...next, coordinator: scoped(next.coordinator), workers: next.workers.map(scoped), reviewer: next.reviewer && scoped(next.reviewer) })
  }
  const props = { models: available, tools: restricted, skills: options.skills, remote }
  const worker = () => role(plan.coordinator.model)
  const submit = () => { if (!invalid) post('/workflows', { request: request.trim(), plan }) }
  return <form className="wf-setup" onSubmit={e => { e.preventDefault(); submit() }}>
    <fieldset className="wf-main" disabled={busy}>
      <div className="wf-compose">
        <textarea aria-label="Workflow request" placeholder="What would you like the agents to do?" rows={4} maxLength={12000} required value={request}
          onChange={e => type(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) e.currentTarget.form?.requestSubmit() }} />
        <div className="row">
          <div className="wf-mode" role="group" aria-label="Workflow mode">
            <button type="button" aria-pressed={!coordinated} onClick={() => update({ workers: [], reviewer: null })}><Bot />Single</button>
            <button type="button" aria-pressed={coordinated} onClick={() => !coordinated && update({ workers: [worker(), worker()] })}><Users />Coordinated</button>
          </div>
          <span className="grow" />
          <button className="btn primary" disabled={invalid || busy}><Send />{busy ? 'Starting…' : 'Run workflow'}</button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row wf-heading"><h2 className="grow">Roles</h2>
        {coordinated && <button type="button" className="link" disabled={plan.workers.length >= 6} onClick={() => update({ workers: [...plan.workers, worker()] })}><Plus />Add worker</button>}
        {coordinated && !plan.reviewer && <button type="button" className="link" onClick={() => update({ reviewer: worker() })}><Plus />Add reviewer</button>}
      </div>
      <p className="soft">{coordinated ? 'The coordinator plans the work and combines the results. A reviewer can check the answer.' : 'One model answers the request. Choose Coordinated to divide the work.'}</p>
      <RoleCard {...props} label="Coordinator" value={plan.coordinator} update={coordinator => update({ coordinator })} />
      {plan.workers.map((r, i) => <RoleCard key={i} {...props} label={`Worker ${i + 1}`} value={r}
        update={value => update({ workers: plan.workers.map((w, j) => i === j ? value : w) })}
        remove={plan.workers.length > 1 ? () => update({ workers: plan.workers.filter((_, j) => i !== j) }) : undefined} />)}
      {plan.reviewer && <RoleCard {...props} label="Reviewer" value={plan.reviewer} update={reviewer => update({ reviewer })} remove={() => update({ reviewer: null })} />}
      {unavailable && <p className="warn">{available.length ? 'Choose an available model for each role.' : 'No eligible models. Check Providers in Settings.'}</p>}
    </fieldset>
    <fieldset className="wf-limits" disabled={busy}>
      <h2 className="row"><SlidersHorizontal />Run settings</h2>
      <Field label="Local assistant"><select value={plan.agent} onChange={e => update({ agent: e.target.value })}>
        {!agent && <option value={plan.agent}>Choose an assistant</option>}
        {options.agents.map(a => <option value={a.name} key={a.name}>{a.title}</option>)}
      </select></Field>
      <Field label="Workspace"><select disabled={remote} value={plan.workspace_id ?? ''} onChange={e => update({ workspace_id: e.target.value || null })}>
        <option value="">No workspace</option>
        {options.workspaces.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
      </select></Field>
      <div className="wf-numbers">
        <Field label="Timeout (s)"><input type="number" required min={20} max={1800} value={plan.timeout || ''} onChange={e => update({ timeout: Number(e.target.value) })} /></Field>
        <Field label="Call budget"><input type="number" required min={minBudget} max={100} value={plan.budget || ''} onChange={e => update({ budget: Number(e.target.value) })} /></Field>
      </div>
      {coordinated && <Field label="Parallel workers"><select value={plan.concurrency} onChange={e => update({ concurrency: Number(e.target.value) })}>
        {[1, 2, 3, 4].map(n => <option key={n}>{n}</option>)}
      </select></Field>}
      <small className={plan.budget < minBudget ? 'warn' : 'soft'}>At least {minBudget} model {minBudget === 1 ? 'call' : 'calls'} required. The budget covers all roles.</small>
      <div className="wf-privacy"><h2 className="row"><LockKeyhole />Privacy</h2>
        <p>Chat history and memory stay separate. Only the request and the access you choose here are used.</p>
        {remote ? <RemoteConsent allow={plan.allow_remote} change={allow_remote => setPlan({ ...plan, allow_remote })} />
          : <span className="row ok"><ShieldCheck />Local models only</span>}
        {(providers.local_only || agent?.local_only) && <small>Local-only settings exclude remote models.</small>}
      </div>
    </fieldset>
  </form>
}

function workerState(step: Step) {
  const last = step.controls?.findLast(c => c.action !== 'steer')
  if (last?.status === 'pending') return last.action === 'pause' ? 'pausing' : 'resuming'
  return step.paused ? 'paused' : step.status
}

function Status({ status }: { status: string }) {
  return <span className="wf-status" data-state={status}>{status === 'completed' ? <CircleCheck /> : done(status) ? <i className="dot bad" />
    : status === 'paused' ? <Pause /> : <i className="busy" />}{words(status)}</span>
}

function Metrics({ step }: { step: Step }) {
  const { ttft_ms: first, tokens_per_second: rate, elapsed_ms: time, cost } = step
  return <dl className="wf-metrics">
    <div><dt title="Time to first token">TTFT</dt><dd>{first == null ? 'Unknown' : `${Math.round(first)} ms`}</dd></div>
    <div><dt>Tokens/s</dt><dd>{rate?.toFixed(1) ?? 'Unknown'}</dd></div>
    <div><dt>Elapsed</dt><dd>{time == null ? 'Unknown' : `${(time / 1000).toFixed(2)} s`}</dd></div>
    {step.tokens != null && <div><dt>Tokens</dt><dd>{step.tokens}</dd></div>}
    <div><dt>Cost</dt><dd>{cost == null ? 'Unknown' : `$${Number(cost.toPrecision(4))}`}</dd></div>
  </dl>
}

function Timeline({ events }: { events: Job['events'] }) {
  return <ol className="wf-timeline" aria-label="Workflow timeline">{events.map(({ at, type, data }, i) => {
    // Only public progress fields. Never render provider payloads, tool arguments or private reasoning.
    const label = data.worker ? `Worker ${data.worker}` : data.role
    const title = type === 'progress' ? data.event ?? 'progress' : type === 'stage' ? '' : type
    return <li key={i}><time>{new Date(at * 1000).toLocaleTimeString()}</time>
      <span>{[label, title, data.tool, data.status].filter(Boolean).map(n => words(n!)).join(' · ')}{data.ms != null && ` · ${data.ms} ms`}</span>
    </li>
  })}</ol>
}

type Guidance = { text: string; key: string }

function Worker({ job, step, title, refresh, minimize, zoom, expanded, guidance, write }: {
  job: Job; step: Step; title: string; refresh: () => void; minimize: () => void; zoom: () => void; expanded: boolean
  guidance?: Guidance; write: (value: string, acknowledged?: string) => void
}) {
  const draft = guidance?.text ?? ''
  const { post, busy, error } = usePost(response => {
    if (guidance && response.children.some(c => c.id === step.id && c.controls?.some(r => r.key === guidance.key))) {
      write('', guidance.key)
    }
    refresh()
  })
  const control = (action: string) => post(path(job.id) + '/control', {
    action, child: step.id, ...(action === 'steer' ? { text: draft.trim(), key: guidance!.key } : {}),
  })
  const active = !done(job.status) && !done(step.status)
  const controls = step.controls ?? []
  const tools = job.events.filter(e => e.data.id === step.id && e.data.tool)
  const output = step.output || step.summary
  return <section className="wf-pane" data-agent={step.id} data-state={workerState(step)} aria-label={title} tabIndex={0}>
    <header className="row">
      <b className="grow">{title}</b><Status status={workerState(step)} />
      <button className="icon" title={`Minimize ${title}`} onClick={minimize}><Minus /></button>
      <button className="icon" title={`${expanded ? 'Restore' : 'Maximize'} ${title}`} onClick={zoom}>{expanded ? <Minimize2 /> : <Maximize2 />}</button>
      <button className="icon" title={`Close ${title} panel`} onClick={minimize}><X /></button>
    </header>
    <div className="wf-pane-body">
      <small className="wf-model-name">{step.model} · {step.local ? 'Local' : 'Remote'}</small>
      <p className="wf-assignment">{step.request}</p>
      {tools.length > 0 && <Timeline events={tools} />}
      {controls.length > 0 && <ol className="wf-revisions" aria-label="Worker instructions">{controls.map((c, i) =>
        <li key={c.key}><b>{c.action === 'steer' ? `Revision ${controls.slice(0, i + 1).filter(item => item.action === 'steer').length}` : words(c.action)} · {words(c.status)}</b>{c.text && <p>{c.text}</p>}</li>)}</ol>}
      {output && <div className="wf-output">{output}</div>}
      {step.reason && <p className="error">{step.reason}</p>}
    </div>
    <Metrics step={step} />
    {active && <form className="wf-control" onSubmit={e => { e.preventDefault(); if (draft.trim()) control('steer') }}>
      <textarea className="search" aria-label={`Guide ${title}`} placeholder="Instructions for the next checkpoint" rows={2} maxLength={2000} value={draft} onChange={e => write(e.target.value)} />
      <div className="row">
        <button className="btn small" type="button" disabled={busy} onClick={() => control(step.paused ? 'resume' : 'pause')}>{step.paused ? <><Play />Resume</> : <><Pause />Pause</>}</button>
        <button className="btn small danger" type="button" title={job.chat ? "Stop only this worker" : "Stopping this worker stops the whole workflow"} disabled={busy} onClick={() => post(path(job.id) + '/cancel', { child: step.id })}><Square />Stop</button>
        <span className="grow" /><button className="btn small primary" disabled={busy || !draft.trim()}><Send />Guide</button>
      </div>
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>
}

function Coordinator({ job, inline }: { job: Job; inline?: boolean }) {
  const stages = job.children.filter(c => c.role !== 'worker')
  const workers = job.children.filter(c => c.role === 'worker')
  return <section className="wf-coordinator" aria-label="Coordinator" tabIndex={0}>
    <header className="row"><Bot /><b>Coordinator</b></header>
    {inline && workers.length > 0 && <div className="wf-roster">
      {workers.map(w => <div className="row" key={w.id}><span className="grow">Worker {w.worker}</span>
        {w.tokens != null && <small>{w.tokens} tokens</small>}<Status status={workerState(w)} /></div>)}
    </div>}
    {!inline && <p className="wf-prompt">{job.request}</p>}
    {inline && <small className="wf-model-name">{job.plan.coordinator.model}</small>}
    {stages.map(c => <details key={c.id} data-agent={c.id} open={inline && !done(c.status) ? true : undefined} className="wf-stage">
      <summary>{words(c.phase)} · {words(c.status)}</summary>
      <small className="wf-model-name">{c.model} · {c.local ? 'Local' : 'Remote'}</small>
      <Metrics step={c} />
      <div className="wf-output">{c.summary || c.output}</div>
      {c.reason && <p className="error">{c.reason}</p>}
    </details>)}
    {!inline && !job.answer && stages.at(-1)?.phase !== 'plan' && stages.at(-1)?.output && <div className="wf-output">{stages.at(-1)?.output}</div>}
    {!inline && job.answer && <div className="wf-answer"><div className="row"><b className="grow">Final answer</b><CopyButton text={job.answer} label="Copy final answer" /></div><Text text={job.answer} /></div>}
    {job.reason && <p className="error">{job.reason}</p>}
    {inline ? <details className="wf-log"><summary>Activity · {job.events.length}</summary><Timeline events={job.events} /></details>
      : <><h2 className="row"><History />Timeline</h2><Timeline events={job.events} /></>}
  </section>
}

/** Panel layout is view state only. Opening, hiding or resizing a panel never starts or stops work. */
function Workspace({ job, refresh, inline }: { job: Job; refresh: () => void; inline?: boolean }) {
  // Keep unsent input across pane switches. A late receipt may only clear the draft it acknowledged.
  const [drafts, save] = useState<Record<string, Guidance>>({})
  function edit(id: string, text: string, acknowledged?: string) {
    const key = crypto.randomUUID()
    save(current => acknowledged && current[id]?.key !== acknowledged ? current : { ...current, [id]: { text, key } })
  }
  const [hidden, hide] = useState<string[]>([])
  const [max, maximize] = useState('')
  const [selected, select] = useState('')
  const [split, resize] = useState(32)
  const grid = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    if (!inline || !grid.current) return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 640))
    observer.observe(grid.current)
    return () => observer.disconnect()
  }, [inline])
  const width = (n: number) => resize(Math.min(60, Math.max(25, n)))
  const workers = job.children.filter(c => c.role === 'worker').sort((a, b) => (a.worker ?? 0) - (b.worker ?? 0))
  const name = (w: Step) => `Worker ${w.worker ?? workers.indexOf(w) + 1}`
  const offered = workers.filter(c => !hidden.includes(c.id) && (!max || max === c.id))
  const visible = narrow ? [offered.find(w => w.id === selected) ?? offered[0]].filter(Boolean)
    : offered
  const focus = (id: string) => {
    select(id)
    hide(h => h.filter(v => v !== id))
    if (max) maximize(id)
    requestAnimationFrame(() => document.getElementById(`worker-${id}`)?.querySelector('section')?.focus())
  }
  return <>
    {workers.length > 0 && <div className="wf-tabs" role="group" aria-label="Worker panels">
      {workers.map(w => <button key={w.id} onClick={() => focus(w.id)} aria-pressed={visible.includes(w)} title={w.request}>
        {name(w)} <span>{words(workerState(w))}</span>
      </button>)}
      {!done(job.status) && <small className="soft">Closing a panel keeps it running. {job.chat ? 'Stop affects only that worker.' : 'Stopping a worker stops the whole workflow.'}</small>}
    </div>}
    <div className={`wf-grid${visible.length ? ' wf-split' : ''}`} ref={grid} style={{ '--wf-split': `${split}%` } as React.CSSProperties}>
      <Coordinator job={job} inline={inline} />
      {visible.length > 0 && <>
        <div className="wf-grip" role="separator" tabIndex={0} aria-label="Coordinator width" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={60} aria-valuenow={split}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => {
            if (!grid.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const box = grid.current.getBoundingClientRect()
            width(Math.round(100 * (e.clientX - box.left) / box.width))
          }}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); width(split + (e.key === 'ArrowLeft' ? -5 : 5)) } }} />
        <div className={`wf-panes${max ? ' expanded' : ''}`}>
          {visible.map(w => <div key={w.id} id={`worker-${w.id}`}><Worker job={job} step={w} title={name(w)}
            guidance={drafts[w.id]} write={(text, key) => edit(w.id, text, key)} refresh={refresh} expanded={!!max}
            minimize={() => { hide(h => [...h, w.id]); maximize('') }}
            zoom={() => { maximize(max ? '' : w.id); select(w.id) }} /></div>)}
        </div>
      </>}
    </div>
  </>
}

/** Resume a single job by ID. Ignore in-flight reads for unmounted tabs. */

function Run({ id, providers, onJob, reload, inline, onDeny }: { onDeny?: (reason: string) => void; id: string; providers?: Providers; onJob: (job: Job) => void; reload: () => void; inline?: boolean }) {
  const [job, show] = useState<Job>()
  const timeline = useRef(new Map<number, Job['events'][number]>())
  const [denied, deny] = useState('')
  const [lost, disconnect] = useState('')
  const [allow, agree] = useState(false)
  const [version, bump] = useState(0)
  const refresh = () => bump(v => v + 1)
  const { post, busy, error } = usePost(next => next.id === id ? refresh() : onJob(next))
  useEffect(() => {
    let stop = false
    let timer = 0
    const read = async () => {
      try {
        const log = timeline.current
        const after = Array.from(log.keys()).at(-1)
        const data: Job = await local.get(path(id) + (after ? '?after=' + after : ''))
        if (stop || data.id !== id) return
        for (const event of data.events) log.set(event.seq, event)
        while (log.size > 250) log.delete(log.keys().next().value!)
        show({ ...data, events: Array.from(log.values()) })
        disconnect('')
        if (data.more && data.events.length) {
          timer = window.setTimeout(read, 0)
          return
        }
        if (done(data.status)) { reload(); return }
      } catch (e) {
        if (stop) return
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          timeline.current.clear()
          show(undefined)
          agree(false)
          disconnect('')
          deny(message(e))
          onDeny?.(message(e))
          return
        }
        disconnect(message(e))
      }
      timer = window.setTimeout(read, inline && !document.hidden ? 450 : 1000)
    }
    read()
    return () => { stop = true; window.clearTimeout(timer) }
  }, [id, version, reload, onDeny])
  const remote = job && (job.plan.allow_remote || (providers && remoteRoles(job.plan, choices(providers))))
  return <div className="wf-run">
    {denied && <p className="error" role="alert">{denied}
      <button className="link" onClick={() => { deny(''); refresh() }}>Reconnect</button></p>}
    {lost && <p className="warn" role="status">Reconnecting… {lost}</p>}
    {job && <>
      <div className="row wf-summary">
        <div role="status"><Status status={job.status} /></div>
        <span className="row"><Clock3 />{since((job.finished_at ?? Date.now() / 1000) - job.created_at)}</span>
        <span className="grow wf-model-name">{job.plan.coordinator.model}</span>
        {!done(job.status) ? <button className="btn danger" disabled={busy} onClick={() => post(path(id) + '/cancel', {})}><Square />Stop workflow</button>
          : job.status !== 'completed' && <button className="btn" disabled={busy || (!!remote && !allow)} onClick={() => post(path(id) + '/retry', { allow_remote: !!remote && allow })}><RotateCcw />Retry workflow</button>}
      </div>
      {remote && done(job.status) && job.status !== 'completed' && <RemoteConsent allow={allow} change={agree} />}
      {error && <p className="error" role="alert">{error}</p>}
      <Workspace job={job} refresh={refresh} inline={inline} />
      {inline && job.answer && <div className="chat-team-result wf-answer">
        <div className="row"><b className="grow">{job.status === 'completed' ? 'Final answer' : 'Partial report'}</b>
          <CopyButton text={job.answer} label="Copy final answer" /></div><Text text={job.answer} />
      </div>}
    </>}
    {!job && !lost && !denied && <p role="status">Opening workflow…</p>}
  </div>
}

/** Keep older turns cheap. Load worker output and the event log only for live or opened runs. */
export function ChatRun({ item, latest }: { item: Job; latest: boolean }) {
  const [expanded, expand] = useState(!done(item.status))
  const refresh = useRef(() => changed('/workflows/chat/', '/sessions'))
  const [denied, deny] = useState('')
  if (denied) return <section className="team-reconnect" role="alert">{denied}
    <button className="link" onClick={() => {
      // Do not reveal the previous snapshot while the grant is rechecked.
      local.get(path(item.id)).then(() => { deny(''); refresh.current() }, e => deny(message(e)))
    }}>Reload team history</button>
  </section>
  const full = expanded || !done(item.status)
  return <section className="workflow chat-team" aria-label="Team reply" data-job={item.id}>
    <div className="turn"><div className="ask">{item.request}</div></div>
    <div className="row chat-team-title"><Users /><b>Team</b>
      <span className="grow cut" title={item.plan.coordinator.model}>{item.plan.coordinator.model}</span>
      {done(item.status) && <button className="link" aria-expanded={full} onClick={() => expand(!full)}>
        {full ? 'Hide details' : `Show details · ${item.plan.workers.length} workers`}
      </button>}
    </div>
    {full ? <Run key={item.id} id={item.id} onJob={refresh.current} reload={refresh.current} inline onDeny={deny} />
      : <div className="chat-team-result">
        {item.answer && <div className="wf-answer"><Text text={item.answer} /></div>}
        {item.reason && <p className="error">{item.reason}</p>}
        <div className="row"><Status status={item.status} />{item.answer && <CopyButton text={item.answer} label="Copy final answer" />}</div>
        {latest && item.status !== 'completed' && <button className="link" onClick={() => expand(true)}>Review and retry</button>}
      </div>}
  </section>
}

function Board({ options, providers, reload }: { options: Options; providers: Providers; reload: () => void }) {
  const s = useShared()
  const [id, choose] = useState(() => options.jobs.find(j => !done(j.status))?.id ?? '')
  const onJob = (job: Job) => { choose(job.id); reload() }
  const previous = options.jobs.find(j => j.id === id)
  return <div className="page wide workflow">
    <header>
      <h1 className="grow">Agent workflow</h1>
      {options.jobs.length > 0 && <select aria-label="Workflow history" value={id} onChange={e => choose(e.target.value)}>
        <option value="">New request</option>
        {options.jobs.map(job => <option key={job.id} value={job.id}>{words(job.status)} · {job.request.slice(0, 52)} · {new Date(job.created_at * 1000).toLocaleString()}</option>)}
      </select>}
      {previous && !s.remote && <button className="btn" onClick={() => s.open(previous.session_id)}>Open in chat</button>}
      <button className="icon" title="Refresh workflows" onClick={reload}><RefreshCw /></button>
      {id && <button className="btn" onClick={() => choose('')}><Plus />New request</button>}
    </header>
    <p className="wf-note"><LockKeyhole />Managed on this computer.{s.remote ? ' Separate from your connected harness and its conversations.' : ' Separate from your open chat.'}</p>
    {id ? <Run key={id} id={id} providers={providers} onJob={onJob} reload={reload} />
      : <Setup options={options} providers={providers} onJob={onJob} />}
  </div>
}

export default function Workflow() {
  const options = useData<Options>(isDevice() ? null : '/workflows', local)
  const registry = useRegistry()
  if (isDevice()) return <div className="page">Choose Team in chat to assign roles and guide workers.</div>
  if (!options.data || !registry.data) return <div className="page">
    <header><h1>Agent workflow</h1></header>
    {options.error || registry.error ? <div className="row"><span className="error">{options.error || registry.error}</span>
      <button className="btn" onClick={() => { options.reload(); registry.reload() }}>Try again</button></div> : <p>Loading local models and workflows…</p>}
  </div>
  return <Board options={options.data} providers={registry.data} reload={options.reload} />
}
