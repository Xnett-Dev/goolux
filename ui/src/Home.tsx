import { ArrowRight, BarChart3, Code, FlaskConical, Folder, LayoutGrid, Layers, Settings, Sparkles, Zap } from 'lucide-react'
import { active, changed, isDevice } from './api'
import { BRAND } from './brand'
import Composer from './Composer'
import { Banner, SPEC, useMascot } from './loomi'
import { askFolder, useShared } from './state'

const CARDS: [string, string, typeof Code, string][] = [
  ['Code', 'Develop, review and refactor', Code, 'Review this project: what does it do, and what would you improve first? '],
  ['Build', 'Create, deploy and automate', Layers, 'Build a small tool that '],
  ['Research', 'Find, analyze and summarize', FlaskConical, 'Research this and compare the sources: '],
  ['Ops', 'Admin, troubleshoot and manage systems', Settings, 'Help me troubleshoot: '],
  ['Create', 'Docs, web, scripts and more', Sparkles, 'Write '],
]

export default function Home() {
  const s = useShared()
  const mascot = useMascot()
  const project = async () => {
    const path = await askFolder().catch(s.fail)
    if (path) await active.post('/workspaces', { path }).then(w => { changed('/workspaces'); s.pickWorkspace(w) }, s.fail)
  }
  return (
    <div className="home">
      <div className="hero-name" data-size={mascot.settings.size}>
        <h1><Banner welcome /></h1>
        {mascot.loom && <span className="hero-ready" role="status">{SPEC.states.idle.message}</span>}
      </div>
      <h2>{BRAND.tagline}</h2>
      <p>Welcome to {window.__TAURI__ ? BRAND.parts.desktop : BRAND.name}, the open-source AI harness from {BRAND.company}. Chat, build, automate and get things done with your own models, skills and tools.</p>
      <div className="cards">
        {CARDS.map(([title, text, Icon, start]) => <button className="card" key={title} onClick={() => s.setDraft(start)}><Icon /><b>{title}</b><span>{text}</span></button>)}
      </div>
      <section className="quick">
        <header><span>Quick Actions</span><button onClick={() => s.go('skills')}>View all skills <ArrowRight /></button></header>
        <div>
          <button onClick={s.remote || isDevice() ? () => s.go('projects') : project}><Folder />Start a new project</button>
          <button onClick={() => s.go('skills')}><Zap />Use a skill</button>
          <button onClick={() => s.go('compare')}><BarChart3 />Compare models</button>
          <button onClick={() => s.go('projects')}><LayoutGrid />Open a workspace</button>
        </div>
      </section>
      <div className="dock"><Composer /></div>
    </div>
  )
}
