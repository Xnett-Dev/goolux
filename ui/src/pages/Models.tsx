import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { changed, isDevice, local, useData } from '../api'
import { Field } from '../parts'
import { short, useShared } from '../state'
import { NAME } from '../brand'
import Providers, { useRegistry } from './Providers'

type Profile = { name: string; title: string; version: string; origin: string; context: number | null; sampling: Record<string, number>; prompt: string; source: string }
type Profiles = { profiles: Profile[]; sources: { source: string; version: string | null; profiles: number }[]; problems: string[]; models: Record<string, string> }

/** Elsewhere (Settings) a button opens Models with the form to add a provider already open. */
let addNext = false
export const addProvider = (go: (page: 'models') => void) => { addNext = true; go('models') }

export default function Models() {
  const s = useShared()
  const manager = !isDevice()
  const registry = useRegistry()
  const [add] = useState(() => { const open = addNext; addNext = false; return open })
  const profiles = useData<Profiles>(!manager ? null : '/profiles', local).data
  const [source, setSource] = useState<string | null>(null)
  const profileDone = () => changed('/profiles', '/models', '/providers')
  const install = () => source && local.post('/profiles', { source: source.trim() }).then(() => { setSource(null); profileDone() }, s.fail)
  const refetch = () => local.post('/profiles/update', {}).then(profileDone, s.fail)
  const [allProfiles, setAllProfiles] = useState(false)
  const usedBy = (p: Profile) => Object.entries(profiles?.models ?? {}).filter(([, label]) => label === `${p.name} ${p.version}`).map(([m]) => m)
  // The profiles of the models you have come first; the others are there when asked for.
  const inUse = (profiles?.profiles ?? []).filter(p => usedBy(p).length > 0)
  const shownProfiles = allProfiles || !inUse.length ? profiles?.profiles ?? [] : inUse
  const hiddenProfiles = (profiles?.profiles.length ?? 0) - shownProfiles.length
  const drop = (from: string) => { if (confirm(`Remove the profiles installed from ${from}?`)) local.post('/profiles/remove', { source: from }).then(profileDone, s.fail) }
  return (
    <div className="page">
      <header><h1 className="grow">Models</h1><button className="btn" onClick={() => s.go('compare')}>Compare models</button></header>
      <Providers registry={registry} modelsPage add={add} />
      {profiles && <section aria-label="Model profiles"><div className="row heading"><h3 className="grow">Model profiles</h3>
          {profiles.sources.length > 0 && <button className="btn" onClick={refetch} title="Fetch the installed profiles again from where they came from">Update</button>}
          <button className="btn" onClick={() => setSource(source === null ? '' : null)}>Add profiles</button></div>
        <p className="soft">What is known to work best with each family of models: the window it was trained for and the sampling its publisher recommends, sent only to models on your own hardware. They are updated apart from {NAME}.</p>
        {source !== null && <form className="form" onSubmit={e => { e.preventDefault(); install() }}>
          <Field label="From" hint="A folder, or the https address of a Git repository."><input required value={source} onChange={e => setSource(e.target.value)} placeholder="https://github.com/…" /></Field>
          <div><button className="btn primary">Install</button></div></form>}
        <div className="list">{shownProfiles.map(p => {
          const using = usedBy(p)
          return <div className="item" key={p.name}><div className="grow"><b>{p.title}</b><small>{p.version}{p.context && ` · ${short(p.context)} context`}{Object.keys(p.sampling).length > 0 && ` · ${Object.entries(p.sampling).map(([k, v]) => `${k} ${v}`).join(', ')}`}{using.length > 0 && ` · used by ${using.join(', ')}`}</small></div>
            <span className="badge">{p.origin === 'built-in' ? 'Built in' : 'Installed'}</span></div>
        })}
          {hiddenProfiles > 0 && <button className="item more" onClick={() => setAllProfiles(true)}>Show all {profiles.profiles.length} profiles</button>}
          {profiles.sources.map(f => <div className="item" key={f.source}><div className="grow"><b>{f.source}</b><small>{f.profiles} profile{f.profiles === 1 ? '' : 's'}{f.version && ` · ${f.version}`}</small></div>
            <button className="icon" aria-label={`Remove the profiles from ${f.source}`} title="Remove" onClick={() => drop(f.source)}><Trash2 /></button></div>)}
          {profiles.problems.map(p => <div className="item" key={p}><small className="error">Not used: {p}</small></div>)}
          {!profiles.profiles.length && <div className="empty">No model profiles.</div>}</div></section>}
    </div>
  )
}
