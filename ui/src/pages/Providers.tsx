import { Boxes, Cable, Cloud, Cpu, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { type Info, type Model, type Provider, changed, isDevice, local, useData } from '../api'
import { Field, Switch, openPage } from '../parts'
import { short, useShared } from '../state'
import './providers.css'

type Found = { kind: string; base_url: string; label: string; models: number; examples: string[] }
type Status = {
  name: string; enabled: boolean; origin: 'local' | 'ops-center' | 'external'
  models: string[]; latency_ms: number | null; problem: string | null
  auth: 'account' | 'api-key' | 'none' | 'optional-key'; configured: boolean; capabilities: string[]
}
type Registry = { providers: Status[]; models: (Model & { pictures?: boolean })[]; default: string; local_only: boolean }
type Editor = { kind: string; existing?: Provider }
type Report = { text: string; problem?: boolean; url?: string }
const count = (n: number) => `${n} model${n === 1 ? '' : 's'}`
const path = (name: string) => `/settings/providers/${encodeURIComponent(name)}`
const done = () => changed('/settings', '/models', '/providers', '/profiles', '/workflows')
const failure = (e: unknown) => e instanceof Error ? e.message : 'The provider did not answer.'

// Always use the server this client belongs to, even in Connected Mode.
export const useRegistry = () => useData<Registry>(useShared().pairedProviders ? '/providers' : null, local)

function ProviderForm({ editor, kinds, close, saved }: {
  editor: Editor; kinds: Info['provider_kinds']; close: () => void; saved: (name: string, account: boolean, enabled: boolean) => void
}) {
  const s = useShared()
  const old = editor.existing
  const paired = isDevice()
  const locked = paired && !!old?.has_key
  const current = old && s.settings.providers.find(p => p.name === old.name)
  const stale = old && (!current || old.kind !== current.kind || old.base_url !== current.base_url ||
    old.context !== current.context || old.enabled !== current.enabled || old.local !== current.local || old.has_key !== current.has_key)
  const [name, setName] = useState(old?.name ?? '')
  const [kind, setKind] = useState(editor.kind)
  const [url, setUrl] = useState(old?.base_url ?? '')
  const [forget, setForget] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const spec = kinds[kind]
  const account = !!spec?.sign_in
  const duplicate = !old && s.settings.providers.some(p => p.name === name)
  const same = old && old.kind === kind && (old.base_url ?? '') === url.trim()
  const keep = same && old.has_key && !forget
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (duplicate || !spec || saving || stale || (paired && account)) return
    const fields = new FormData(event.currentTarget)
    const secret = String(fields.get('key') ?? '').trim()
    const base_url = account ? null : url.trim() || null
    const enabled = old?.enabled ?? true
    if (old?.has_key && !same && !confirm('Changing the destination clears the old credentials. Continue?')) return
    if (base_url) {
      if (!URL.canParse(base_url)) return setError('Enter a valid HTTP or HTTPS address.')
      const address = new URL(base_url)
      if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password || address.search || address.hash)
        return setError('Use an HTTP or HTTPS address without credentials, query or fragment.')
    }
    setSaving(true)
    setError('')
    try {
      const { notice } = await local.put(path(name), { kind, base_url, enabled, context: Number(fields.get('context')) || 0,
        local: same ? old.local : null, ...(!account && (secret || forget) ? { secret } : {}) })
      if (notice) s.fail(notice)
      saved(name, account, enabled && !forget)
    } catch (e) {
      setError(failure(e))
      setSaving(false)
    }
  }
  return <form className="form" aria-label={old ? `Edit ${old.name}` : 'New provider'} onSubmit={save}>
    <div className="two">
      <Field label="Kind"><select value={kind} disabled={locked} onChange={e => { setKind(e.target.value); setUrl(''); setForget(false) }}>
        {Object.entries(kinds).filter(([, k]) => !paired || !k.sign_in).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}</select></Field>
      <Field label="Name" hint={old ? 'Used in model IDs and saved settings.' : 'A unique ID on this server.'}><input required disabled={!!old} maxLength={64} pattern="[a-z0-9]([a-z0-9._\-]*[a-z0-9])?" title="Lower-case letters, digits, dots, underscores and dashes" value={name} onChange={e => setName(e.target.value)} placeholder={kind} /></Field>
      {account ? <p className="soft">Sign in through OpenAI. Eligible accounts can use their ChatGPT plan within its <a href="https://chatgpt.com/settings/usage" onClick={e => { e.preventDefault(); openPage('https://chatgpt.com/settings/usage') }}>usage limits</a>. Conversations go to OpenAI.</p> : <>
        <Field label="Address" hint={locked ? 'A stored key locks this destination.' : paired ? 'Use HTTPS or the paired server’s loopback address.' : kind === 'openai-compatible' ? 'Include the API path, usually /v1.' : undefined}><input type="url" disabled={locked} required={!spec?.base_url} value={url} onChange={e => { setUrl(e.target.value); setForget(false) }} placeholder={spec?.base_url ?? 'https://…/v1'} /></Field>
        {kind !== 'ollama' && <Field label={spec?.needs_key ? 'API key' : 'API key (optional)'} hint={keep ? 'Leave blank to keep the stored key.' : 'Saved on the server using the system keyring when available.'}><input key={kind + url} type="password" name="key" autoComplete="off" disabled={forget} required={spec?.needs_key && !keep && !forget} /></Field>}
      </>}
      <Field label="Context window" hint="Leave empty to use the server’s limit."><input type="number" name="context" min={0} defaultValue={old?.context || ''} /></Field>
      {!account && same && old.has_key && <Switch label="Clear stored key" value={forget} set={setForget} />}
    </div>
    {duplicate && <p role="alert" className="error">That name is already in use. Edit the existing provider or choose another name.</p>}
    {stale && <p role="alert" className="error">This provider changed elsewhere. Cancel and reopen it before saving.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="row"><button className="btn primary" disabled={saving || duplicate || stale || !spec}>{account ? 'Continue with ChatGPT' : old?.enabled === false || forget ? 'Save' : 'Save and test'}</button>
      <button type="button" className="btn" disabled={saving} onClick={close}>Cancel</button></div>
  </form>
}

function Catalogue({ models, remote, search, blocked }: { models: Model[]; remote: boolean; search: string; blocked: boolean }) {
  const s = useShared()
  const groups = new Map<string, Model[]>()
  for (const m of models) {
    if (!`${m.provider} ${m.id} ${m.name}`.toLowerCase().includes(search)) continue
    if (!groups.has(m.provider)) groups.set(m.provider, [])
    groups.get(m.provider)!.push(m)
  }
  const scope = remote ? s.profile.name : isDevice() ? 'Paired server' : 'Desktop'
  return <section className="provider-catalog" aria-label={`${scope} models`}>
    <h4>{scope} · {count(models.length)}</h4>
    {[...groups.entries()].map(([provider, group]) => <div className="list" key={provider}>
      <strong className="provider-group">{provider} · {group.length}</strong>
      {group.map(m => <div className="item wrap" key={m.name}>
        <div className="grow"><b>{m.id}</b><small>{m.name}{m.context && ` · ${short(m.context)} context`}{m.vision && ' · sees pictures'}{m.tools === false && ' · no tools'}{m.tokens_per_second && ` · ${m.tokens_per_second.toFixed(0)} tokens/s`}{m.price && !m.local && ` · $${m.price[0]} in, $${m.price[1]} out per million tokens`}{m.success != null && ` · ${Math.round(m.success * 100)} % of your tasks completed`}{m.cached ? ` · ${Math.round(m.cached * 100)} % of input from its prompt cache` : ''}</small></div>
        <span className="badge">{remote ? 'Via harness' : m.local ? 'Local' : 'Remote service'}</span>
        {blocked && !m.local ? <span className="badge amber">Blocked by local only</span> : remote === s.remote
          ? <button className="btn" onClick={() => { s.pickModel(m.name); s.open(null) }}>Use</button>
          : <span className="badge">{isDevice() ? 'Local Harness or Team' : 'Desktop only'}</span>}
      </div>)}
    </div>)}
    {!groups.size && <p className="soft">{search ? 'No matching models.' : 'No model answers right now.'}</p>}
  </section>
}

/** The public part of the paired server's settings. The active connection can have its own model list. */
function SharedProviders() {
  const s = useShared()
  const { providers, default_model, local_only } = s.settings
  const { data, error, reload } = useData<{ models: Model[]; problems: Record<string, string> }>('/models', local)
  const models = (data?.models ?? []).filter(m => !m.embeddings && (!local_only || m.local))
  const save = (name: string) => local.patch('/settings', { default_model: name }).then(done, s.fail)
  return <>
    <div className="row">
      <h3 id="settings-providers" className="grow">Providers</h3>
      <button className="btn" onClick={reload}><RefreshCw />Refresh</button>
    </div>
    <p className="soft">Paired devices share these providers. {s.remote
      ? `Chat on ${s.profile.name} uses that connection’s own model list.` : 'Keys stay on the paired server.'}</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="list provider-cards">
      {providers.map(p => {
        const blocked = local_only && !p.is_local
        const problem = data?.problems[p.name]
        const n = models.filter(m => m.provider === p.name).length
        const status = !p.enabled ? 'Disabled' : blocked ? 'Blocked by local only' : problem || error ? 'Unavailable' :
          !data ? 'Checking models…' : count(n)
        return <article className="item provider-card" aria-label={`Provider ${p.name}`} key={p.name}>
          <div className="row">
            {p.is_local ? <Cpu /> : <Cloud />}
            <div className="grow"><b>{p.name}</b><small>{p.kind} · {p.is_local ? 'Local network' : 'Remote service'}</small></div>
            <span className="badge">{status}</span>
          </div>
          {problem && <p className="error">{problem}</p>}
        </article>
      })}
      {!providers.length && <p className="soft">The paired server has no configured providers.</p>}
    </div>
    <div className="row provider-default">
      <Field label="For new sessions" hint="Shared Local Harness default">
        <select value={default_model} onChange={e => save(e.target.value)} disabled={!data || !!error}>
          <option value="auto">Automatic</option>
          {default_model !== 'auto' && !models.some(m => m.name === default_model) &&
            <option value={default_model} disabled>{default_model} (unavailable)</option>}
          {models.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
        </select>
      </Field>
    </div>
  </>
}

export default function Providers({ modelsPage, add, registry }: { modelsPage?: boolean; add?: boolean; registry: ReturnType<typeof useRegistry> }) {
  const s = useShared()
  const paired = isDevice()
  const manager = s.pairedProviders
  const owner = paired ? 'Paired server' : 'Desktop'
  const { providers, default_model, local_only } = s.settings
  const { data: catalogue, error } = registry
  const info = useData<Info>(manager ? '/info' : null, local)
  const kinds = info.data?.provider_kinds ?? {}
  const found = useData<{ found: Found[] }>(!paired ? '/settings/providers/found' : null, local).data?.found ?? []
  const [editor, setEditor] = useState<Editor | null>(add ? { kind: 'ollama' } : null)
  const [reports, setReports] = useState<Record<string, Report>>({})
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState('')
  const login = useRef(new Map<string, object>())
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const pending = login.current
    return () => pending.clear()
  }, [])
  useEffect(() => { if (editor) form.current?.scrollIntoView({ block: 'nearest' }) }, [editor])
  const report = (id: string, result: Report) => setReports(previous => ({ ...previous, [id]: result }))
  const refresh = async () => {
    setRefreshing(true)
    try {
      await local.get('/providers?fresh=1')
      setReports(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => login.current.has(id))))
      changed('/models', '/providers', '/settings/providers/found')
    } catch (e) { s.fail(e) }
    finally { setRefreshing(false) }
  }
  const test = async (name: string) => {
    report(name, { text: 'Asking…' })
    const answer = await local.post(`${path(name)}/test`).catch(e => ({ ok: false, problem: failure(e) }))
    report(name, answer.ok ? { text: `Answers with ${count(answer.models.length)}` } : { text: answer.problem, problem: true })
  }
  const signIn = async (name: string) => {
    const endpoint = `${path(name)}/sign-in`
    const attempt = {}
    login.current.set(name, attempt)
    try {
      const { url } = await local.post(endpoint)
      if (login.current.get(name) !== attempt) return
      if (new URL(url).origin !== 'https://auth.openai.com') throw new Error('Check the OpenAI sign-in address.')
      openPage(url)
      report(name, { text: 'Continue in your browser.', url })
      while (login.current.get(name) === attempt) {
        await new Promise(r => setTimeout(r, 1000))
        if (login.current.get(name) !== attempt) return
        const now = await local.get(endpoint)
        if (login.current.get(name) !== attempt) return
        if (now.state === 'waiting') continue
        report(name, now.state === 'done' ? { text: 'Signed in' } : { text: `Not signed in: ${now.problem}`, problem: true })
        done()
        return
      }
    } catch (e) {
      if (login.current.get(name) === attempt) report(name, { text: failure(e), problem: true })
    } finally {
      if (login.current.get(name) === attempt) login.current.delete(name)
    }
  }
  const saved = (name: string, account: boolean, enabled: boolean) => {
    setEditor(null)
    login.current.delete(name)
    report(name, { text: '' })
    done()
    if (account) signIn(name)
    else if (enabled) test(name)
  }
  const settings = (values: object) => local.patch('/settings', values).then(done, s.fail)
  const toggle = (p: Provider) => local.put(path(p.name), { kind: p.kind, base_url: p.base_url, context: p.context, local: p.local, enabled: !p.enabled })
    .then(() => { report(p.name, { text: '' }); done() }, s.fail)
  const remove = (p: Provider) => {
    if (!confirm(kinds[p.kind]?.sign_in ? `Sign out of ${p.name} and remove it?` : `Remove ${p.name} and its stored key?`)) return
    local.remove(path(p.name)).then(r => {
      login.current.delete(p.name)
      if (editor?.existing?.name === p.name) setEditor(null)
      done()
      if (r.notice) s.fail(r.notice)
    }, s.fail)
  }
  const adopt = (f: Found) => {
    const base = f.kind === 'openai-compatible' ? f.label.split(' ')[0].toLowerCase() : f.kind
    let name = base
    for (let n = 2; providers.some(p => p.name === name); n++) name = `${base}-${n}`
    local.put(path(name), { kind: f.kind, base_url: f.base_url }).then(() => saved(name, false, true), s.fail)
  }

  const statuses = new Map(catalogue?.providers.map(p => [p.name, p]))
  const localModels = catalogue?.models.filter(m => !m.embeddings && !m.pictures) ?? (s.remote ? [] : s.models)
  const allowed = localModels.filter(m => m.local || !local_only)
  const missing = default_model !== 'auto' && !allowed.some(m => m.name === default_model)
  const search = filter.trim().toLowerCase()
  const ops = s.info?.server === 'ops-center'
  const options = Object.entries(kinds).filter(([kind, spec]) => (!paired || !spec.sign_in) && ['openai', 'chatgpt'].includes(kind) && !providers.some(p => p.kind === kind))
  return <section className="provider-hub" aria-label="Providers">
    {!manager && !modelsPage && <SharedProviders />}
    {manager && <>
      <div className="row">
        <h3 id="settings-providers" className="grow">Providers</h3>
        <button className="btn" disabled={refreshing} onClick={refresh}><RefreshCw />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
        <button className="btn primary" aria-expanded={!!editor} onClick={() => setEditor(editor ? null : { kind: 'ollama' })}><Plus />Add a provider</button>
      </div>
      {paired ? <p className="soft">Paired devices share these providers. Keys stay on the paired server. Changes apply to everyone using it.</p>
        : <p className="soft">The harness runs agents and tools. Each provider supplies models. These settings belong to this desktop{ s.remote ? ` and stay here while you use ${s.profile.name}` : '' }.</p>}
      <div className="provider-scopes">
        <div><Cpu /><div><b>Local Harness</b><small>{s.remote ? owner : 'Active'} · {catalogue ? count(localModels.length) : 'Checking models…'}</small></div></div>
        {s.remote && <div><Cable /><div><b>{s.profile.name}</b><small>{ops ? 'Ops Center' : 'Connected harness'} · {s.problem ? 'Offline' : s.info ? 'Active' : 'Connecting…'} · {count(s.models.length)}</small></div></div>}
      </div>
      {s.remote && <p className="soft">Chat uses the models available to the selected agent on {s.profile.name}. Only that harness can change its catalog.</p>}
      {(error || info.error) && <p role="alert" className="error">{error || info.error}</p>}
      <div ref={form}>{editor && <ProviderForm key={editor.existing?.name ?? editor.kind} editor={editor} kinds={kinds} close={() => setEditor(null)} saved={saved} />}</div>
      {found.length > 0 && <section className="found" aria-label="Found on this computer"><h4>Found on this computer</h4>
        <div className="list">{found.map(f => <div className="item wrap" key={f.base_url}><div className="grow"><b>{f.label}</b><small>{f.base_url} · {count(f.models)}{f.examples.length > 0 && ` · ${f.examples.slice(0, 3).join(', ')}`}</small></div>
          <span className="badge green">Local</span><button className="btn" onClick={() => adopt(f)}>Add</button></div>)}</div></section>}
      <div className="list provider-cards">
        {providers.map(p => {
          const spec = kinds[p.kind], status = statuses.get(p.name), result = reports[p.name]
          const editable = !!spec && (!paired || !spec.sign_in)
          const blocked = local_only && !p.is_local
          const problem = result?.problem ? result.text : status?.problem
          const state = !p.enabled ? 'Disabled' : blocked ? 'Blocked by local only' : !p.has_key && spec?.sign_in ? 'Sign in needed'
            : !p.has_key && spec?.needs_key ? 'Key needed' : problem ? 'Unavailable' : !status ? 'Checking…' : status.models.length ? 'Available' : 'No models'
          const edit = () => setEditor({ kind: p.kind, existing: p })
          return <article className="item provider-card" aria-label={`Provider ${p.name}`} key={p.name}>
            <div className="row">
              {p.is_local ? <Cpu /> : <Cloud />}
              <button className="grow" onClick={edit} disabled={!editable}>
                <b>{p.name}</b><small>{spec?.label ?? p.kind} · {p.base_url ?? spec?.base_url}{p.has_key && (spec?.sign_in ? ' · signed in' : ' · key stored')}</small>
                {result?.text && !result.problem && <small aria-live="polite">{result.text}</small>}
              </button>
              <span className={`badge ${state === 'Available' ? 'green' : !p.enabled ? '' : 'amber'}`}>{state}</span>
              <input type="checkbox" role="switch" aria-label={`Use ${p.name}`} checked={p.enabled} disabled={editor?.existing?.name === p.name} onChange={() => toggle(p)} />
            </div>
            {problem && <p className="error" role="alert">{problem}</p>}
            {result?.url && <button className="btn" onClick={() => openPage(result.url!)}>Open the sign-in page</button>}
            <div className="row provider-actions">
              <small className="grow">{owner} · {status?.origin === 'ops-center' ? 'Ops Center' : p.is_local ? 'Local network' : 'Remote service'}
                {status && ` · ${count(status.models.length)}`}{status?.latency_ms != null && ` · ${Math.round(status.latency_ms)} ms`}
                {status?.capabilities.length ? ' · ' + status.capabilities.join(', ') : ''}
                {default_model.startsWith(`${p.name}/`) && ' · Default'}
              </small>
              {spec?.sign_in && !paired && <button className="btn" onClick={() => signIn(p.name)}>{p.has_key ? 'Sign in again' : 'Sign in'}</button>}
              <button className="btn" disabled={!p.enabled || blocked || !!result?.url} onClick={() => test(p.name)}>Test</button>
              {editable && <>
                <button className="icon" aria-label={`Edit ${p.name}`} title="Edit" onClick={edit}><Pencil /></button>
                <button className="icon" aria-label={`Remove ${p.name}`} title={spec?.sign_in ? 'Sign out and remove' : 'Remove'} onClick={() => remove(p)}><Trash2 /></button>
              </>}
            </div>
          </article>
        })}
      </div>
      {!providers.length && !editor && <div className="empty">No model provider yet.<button className="btn primary" onClick={() => setEditor({ kind: 'ollama' })}>Add one</button></div>}
      {!editor && <div className="provider-scopes">{options.map(([kind, spec]) => <button key={kind} onClick={() => setEditor({ kind })}>
        <Plus /><div><b>{spec.sign_in ? 'ChatGPT plan' : 'OpenAI API'}</b><small>{spec.sign_in ? 'Sign in through OpenAI' : 'Separate billing with an API key'}</small></div>
      </button>)}</div>}
      <small className="soft">{paired ? 'Manage ChatGPT sign-in and cost limits on the paired server. OpenAI API keys have separate billing.'
        : 'ChatGPT sign-in and OpenAI API keys are separate. This desktop does not import Codex credentials or provide a Codex CLI connection.'}</small>
      <div className="row provider-default">
        <Field label="For new sessions" hint={paired ? 'Shared Local Harness default' : 'Desktop default'}><select value={default_model} onChange={e => settings({ default_model: e.target.value })}>
          <option value="auto">Automatic</option>{missing && <option disabled value={default_model}>{default_model} (unavailable)</option>}
          {allowed.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}</select></Field>
        {paired ? s.pairedTeams && <small className="soft">Choose Team in chat to assign roles.</small>
          : <button className="btn" onClick={() => s.go('workflow')}><Boxes />Assign roles</button>}
      </div>
      {missing && catalogue && <p className="error">The default model is unavailable. Enable its provider or choose another default.</p>}
    </>}
    {s.remote && Object.entries(s.modelProblems).map(([id, problem]) => <p key={id} className="error">{id} · {problem}</p>)}
    {modelsPage && <>
      <h3>Available now</h3>
      <input type="search" className="search" aria-label="Search models" placeholder="Filter by provider or model ID" value={filter} onChange={e => setFilter(e.target.value)} />
      {s.remote && <Catalogue models={s.models} remote search={search} blocked={false} />}
      {manager || !s.remote ? <Catalogue models={manager ? localModels : s.models} remote={false} search={search} blocked={local_only} /> : null}
      {!paired && <><h3>Choosing a model on this desktop</h3>
        <div className="form">
          <Switch label="Only local models" hint="Restrict desktop inference to providers on your own machines." value={local_only} set={local_only => settings({ local_only })} />
          <Switch label="Prefer local models" value={s.settings.prefer_local} set={prefer_local => settings({ prefer_local })} />
          <Field label="Most a remote model may cost" hint="Dollars per million tokens for automatic selection. Leave empty for no limit."><input type="number" min={0} step="0.1" defaultValue={s.settings.max_cost ?? ''} onBlur={e => { const v = e.target.value.trim(); if (v !== String(s.settings.max_cost ?? '')) settings({ max_cost: v === '' ? null : Number(v) }) }} /></Field>
        </div></>}
    </>}
    {!modelsPage && <button className="btn" onClick={() => s.go('models')}>Browse models</button>}
  </section>
}
