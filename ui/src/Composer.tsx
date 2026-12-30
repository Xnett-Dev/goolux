import { Brain, Check, ChevronDown, Gauge, Image, Paperclip, SendHorizontal, Server, SlidersHorizontal, Square, Terminal, X } from 'lucide-react'
import { type ClipboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type Picture, type Session, type Thinking, captureActive, changed, isDevice, local } from './api'
import { TeamNotice, TeamPicker, useTeam } from './TeamPicker'
import { Light } from './App'
import { useLook } from './appearance'
import { Menu } from './parts'
import { askFolder, autoHint, modelTitle, useShared } from './state'
import { NAME } from './brand'

const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_TEXT = 200_000
const THINKING: [Thinking, string, string][] = [
  ['auto', 'Auto', 'Use the server or assistant default.'],
  ['fast', 'Fast', 'Ask the model to skip thinking.'],
  ['smart', 'Smart', 'Ask the model to think before answering.'],
  ['deep', 'Deep', 'Allow more room for thinking when available.'],
]
const MODES: Record<string, string> = { read: 'Read only', ask: 'Ask first', edit: 'Edit freely', auto: 'Automatic' }

const base64 = (file: File) => new Promise<string>((done, fail) => {
  const reader = new FileReader()
  reader.onload = () => done(String(reader.result).split(',')[1])
  reader.onerror = () => fail(reader.error)
  reader.onabort = () => fail(reader.error)
  reader.readAsDataURL(file)
})

type Content = { picture: Picture } | { text: string } | { error: string }
export type Attachment = { name: string; read: Promise<Content>; content?: Content }

async function read(file: File): Promise<Content> {
  try {
    if (PICTURES.includes(file.type)) {
      if (file.size > 12 * 2 ** 20) return { error: `${file.name} is larger than 12 MB` }
      return { picture: { media_type: file.type, data: await base64(file) } }
    }
    if (file.size > MAX_TEXT) return { error: `${file.name} is too long to attach. Open its folder as a workspace instead.` }
    const text = await file.text()
    return text.includes('\0') ? { error: `${file.name} is not a text file or a picture` } : { text }
  } catch {
    return { error: `Could not read ${file.name}. Remove it and try again.` }
  }
}

/** The message box. Without a session it starts one; `running` is the task that can be stopped. */
export default function Composer({ session, running, teamRunning }: { session?: Session; running?: string; teamRunning?: boolean }) {
  const s = useShared()
  const editor = s.editor
  const { files: attachments, sending: busy, thinking: draftThinking, saving: savingThinking } = editor.current
  const team = useTeam(session, !!attachments.length)
  const supportsThinking = s.can('thinking_modes')
  const thinking = session ? session.settings?.thinking ?? 'auto' : draftThinking
  const [drop, setDrop] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const textFile = useRef<HTMLInputElement>(null)
  const pictureFile = useRef<HTMLInputElement>(null)
  const workspace = session ? session.workspace : s.workspace
  const permission = (session ? session.settings?.mode : editor.current.mode) ?? workspace?.mode
  const model = session ? session.model ?? 'auto' : s.model
  const agent = session ? session.agent : s.agent
  // The connected harness can answer /info before it has sent its list of assistants.
  const waitingForAgent = !session && s.remote && s.can('agents') && !agent
  const agents = s.remote ? s.remoteAgents : s.settings.agents

  const look = useLook()
  // The box grows with the text, up to a third of the window, and fits again when the text size changes.
  useEffect(() => {
    const box = area.current!
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
  }, [s.draft, look])
  // Quick actions can insert text. Never steal the cursor when another tile is mounted.
  const previousDraft = useRef(s.draft)
  useLayoutEffect(() => {
    if (s.focused && s.draft && s.draft !== previousDraft.current) area.current!.focus()
    previousDraft.current = s.draft
  }, [s.draft, s.focused])

  // Register each read on its editor before the first await. A split may remount the composer.
  const select = (files: Attachment[]) => editor.update({ files })
  const add = (files: FileList) => {
    if (editor.current.sending || team.mode === 'Team') return
    const added = Array.from(files, file => ({ name: file.name, read: read(file) }))
    select([...editor.current.files, ...added])
    for (const item of added) item.read.then(content => {
      if (editor.current.files.includes(item)) select(editor.current.files.map(a => a === item ? { ...a, content } : a))
    })
  }
  const paste = (e: ClipboardEvent) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files) } }
  const failed = attachments.some(a => a.content && 'error' in a.content)

  const send = async () => {
    const files = editor.current.files
    const box = area.current
    if (!box || waitingForAgent || editor.current.sending || savingThinking || running || teamRunning || team.blocked || failed || (!box.value.trim() && !files.length)) return
    const draft = box.value
    if (editor.current.opening || editor.current.saving) return
    const client = captureActive()
    editor.update({ sending: true, error: '' })
    try {
      const plan = team.team ? team.submit(draft) : null
      if (plan && files.length) return
      const parts = [draft.trim()]
      const images: Picture[] = []
      for (const file of files) {
        const content = await file.read
        // Reading is still local. Leaving this composer cancels the queued send but keeps the draft.
        if (area.current !== box || 'error' in content) return
        if ('picture' in content) images.push(content.picture)
        else parts.push(`File ${file.name}:\n\`\`\`\`\n${content.text}\n\`\`\`\``)
      }
      // Keep both the new chat ID and the workflow key when retrying a lost response.
      const input = plan && JSON.stringify([s.profile.name, session?.id, draft.trim(), plan])
      const repeat = input && editor.current.retry?.input === input ? editor.current.retry : null
      const folder = plan && !s.remote ? plan.workspace_id : workspace?.id
      const id = session?.id ?? repeat?.id ?? (await client.post('/sessions', {
        agent: plan && !s.remote ? plan.agent : agent, ...(folder ? { workspace_id: folder } : {}), ...(model === 'auto' ? {} : { model }),
        ...((supportsThinking && thinking !== 'auto') || editor.current.mode ? {
          settings: { thinking: supportsThinking && thinking !== 'auto' ? thinking : undefined, mode: editor.current.mode },
        } : {}),
      })).id
      // A new session may have been allocated while its tab closed. Keep its ID without sending.
      if (area.current !== box) {
        if (!session) { s.bindChat(id); changed('/sessions') }
        return
      }
      if (plan && input) {
        const key = repeat?.key ?? crypto.randomUUID()
        editor.update({ retry: { input, key, id } })
        await local.post('/workflows', { request: draft.trim(), key, plan, chat: { profile: s.profile.name, session_id: id } })
        changed('/sessions', '/workflows')
      } else {
        await client.post('/sessions/' + id + '/messages', { text: parts.filter(Boolean).join('\n\n'), images })
        changed('/sessions')
      }
      if (plan || team.mode === 'Auto') team.sent(id)
      editor.update({ draft: editor.current.draft === draft ? '' : editor.current.draft, files: [], retry: undefined })
      if (!session) s.bindChat(id)
    } catch (e) { editor.fail(e) } finally { editor.update({ sending: false }) }
  }
  const change = async (values: object, client = captureActive()) => {
    if (!session || editor.current.saving || editor.current.sending) return
    editor.update({ saving: true, error: '' })
    try {
      await client.patch('/sessions/' + session.id, values)
      changed('/sessions')
    } catch (e) { editor.fail(e) } finally { editor.update({ saving: false }) }
  }
  const pickThinking = async (value: Thinking) => {
    if (busy || running || savingThinking || value === thinking) return
    if (!session) return editor.update({ thinking: value })
    await change({ settings: { thinking: value } })
  }
  const pickModel = (name: string) => session ? change({ model: name }) : s.pickModel(name)
  const pickMode = (mode: string) => session ? change({ settings: { mode } }) : editor.update({ mode })
  const folder = async () => {
    const client = captureActive()
    const path = await askFolder()
    if (!path) return
    const opened = await client.post('/workspaces', { path })
    changed('/workspaces')
    if (session) change({ workspace_id: opened.id, settings: { mode: null } }, client); else s.pickWorkspace(opened)
  }

  return (
    <form className={drop ? 'composer drop' : 'composer'} onSubmit={e => { e.preventDefault(); send() }}
      onDragOver={e => { e.preventDefault(); setDrop(true) }} onDragLeave={() => setDrop(false)}
      onDrop={e => { e.preventDefault(); setDrop(false); add(e.dataTransfer.files) }}>
      <TeamNotice t={team} />
      {attachments.length > 0 && <div className="attached">
        {attachments.map(({ name, content }, i) => <span key={i}>
          {!content && <i className="busy" />}
          {content && 'picture' in content && <img src={`data:${content.picture.media_type};base64,${content.picture.data}`} alt="" />}
          {content && 'error' in content ? <span role="alert" className="error">{content.error}</span> : name}
          <button type="button" disabled={busy} aria-label={`Remove ${name}`} onClick={() => select(editor.current.files.filter((_, n) => n !== i))}><X /></button>
        </span>)}
      </div>}
      <textarea ref={area} readOnly={busy} rows={1} aria-label="Message" placeholder={`Ask ${NAME} anything…`} value={s.draft} onChange={e => { team.clear(); s.setDraft(e.target.value) }} onPaste={paste}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <div className={'tools' + (supportsThinking ? ' with-thinking' : '') + (team.enabled ? ' has-team' : '')}>
        <TeamPicker t={team} disabled={busy || !!running || !!teamRunning} />
        {!team.team && <Menu trigger={toggle => <button type="button" className="pick" aria-label="Model" onClick={toggle}><Brain /><span className="cut">{modelTitle(model === 'auto' ? s.standard : model)}</span><ChevronDown /></button>}>
          <button type="button" className={model === 'auto' ? 'on' : ''} onClick={() => pickModel('auto')}>{s.standard === 'auto' ? 'Automatic' : 'Standard'}<small>{autoHint(s.standard)}</small></button>
          {s.models.map(m => <button type="button" key={m.name} className={model === m.name ? 'on' : ''} onClick={() => pickModel(m.name)}>{m.id}<small>{m.provider} · {m.local ? 'local' : 'remote service'}</small></button>)}
          {!s.models.length && <button type="button" onClick={() => s.go('models')}>Add a model provider…</button>}
        </Menu>}
        {!team.team && supportsThinking && <Menu className="menu thinking-menu" trigger={toggle => <button type="button" className="pick thinking-pick"
          aria-label="Thinking mode" title={`Thinking mode for this session (${thinking})`} disabled={busy || savingThinking || !!running} onClick={toggle}>
          <Gauge /><span className="cut">{thinking === 'auto' ? 'Thinking' : THINKING.find(([key]) => key === thinking)?.[1]}</span><ChevronDown />
        </button>}>
          <h4>Thinking mode</h4>
          {THINKING.map(([key, label, hint]) => <button type="button" key={key} aria-pressed={thinking === key} className={thinking === key ? 'on' : ''} onClick={() => pickThinking(key)}>
            <span>{label}<small>{hint}</small></span>{thinking === key && <Check aria-hidden />}
          </button>)}
          <p className="menu-note dim">For this conversation on supported models.</p>
        </Menu>}
        <Menu trigger={toggle => <button type="button" className="pick" aria-label="Harness" onClick={toggle}><Server /><Light /><span className="cut">{s.profile.name}</span><ChevronDown /></button>}>
          {s.settings.profiles.map(p => <button type="button" key={p.name} className={p.name === s.profile.name ? 'on' : ''} onClick={() => s.connect(p.name)}>{p.name}<small>{p.url === 'local' ? 'Runs on this computer' : p.url}</small></button>)}
        </Menu>
        {!team.team && <Menu trigger={toggle => <button type="button" className="pick" title="Assistant and folder" aria-label="Assistant and folder" onClick={toggle}><SlidersHorizontal /></button>}>
          <h4>Assistant profile</h4>
          {agents.length > 1
            ? agents.map(a => <button type="button" key={a.name} className={a.name === agent ? 'on' : ''} onClick={() => session ? change({ agent: a.name, ...(s.remote && { model: 'auto' }) }) : s.pickAgent(a.name)}>{a.title}</button>)
            : <p className="menu-note dim">{agents[0]?.title ?? agent}</p>}
          {agents.length <= 1 && !s.remote && !isDevice() && <button type="button" onClick={() => s.go('settings')}>New assistant…</button>}
          {s.can('workspaces') && <>
            <h4>Folder it may work in</h4>
            {!session && <button type="button" className={workspace ? '' : 'on'} onClick={() => s.pickWorkspace(null)}>No folder</button>}
            {s.workspaces.map(w => <button type="button" key={w.id} className={w.id === workspace?.id ? 'on' : ''} onClick={() => session ? change({ workspace_id: w.id, settings: { mode: null } }) : s.pickWorkspace(w)}>{w.name}<small>{w.path}</small></button>)}
            {!s.remote && !isDevice() && <button type="button" onClick={() => folder().catch(s.fail)}>Open another folder…</button>}
          </>}
        </Menu>}
        <span className="grow" />
        <input ref={textFile} type="file" multiple hidden onChange={e => { add(e.target.files!); e.target.value = '' }} />
        <input ref={pictureFile} type="file" multiple hidden accept={PICTURES.join()} onChange={e => { add(e.target.files!); e.target.value = '' }} />
        {!team.team && <button type="button" disabled={busy} className="icon" title="Attach a text file" aria-label="Attach a text file" onClick={() => textFile.current!.click()}><Paperclip /></button>}
        {!team.team && s.can('images') && <button type="button" disabled={busy} className="icon" title="Attach a picture" aria-label="Attach a picture" onClick={() => pictureFile.current!.click()}><Image /></button>}
        {!team.team && workspace && s.info && <Menu className="menu right" trigger={toggle => <button type="button" className="icon on" title={`Files and commands in ${workspace.name}: ${MODES[permission ?? workspace.mode] ?? permission}`} aria-label="Files and commands" onClick={toggle}><Terminal /></button>}>
          <h4>Files and commands in {workspace.name}</h4>
          {Object.entries(s.info.modes).map(([mode, text]) => <button type="button" key={mode} className={mode === permission ? 'on' : ''} onClick={() => pickMode(mode)}>{MODES[mode] ?? mode}<small>{text}</small></button>)}
        </Menu>}
        {running
          ? <button type="button" className="send stop" title="Stop" aria-label="Stop" onClick={() => captureActive().post(`/tasks/${running}/cancel`).catch(s.fail)}><Square fill="currentColor" /></button>
          : <button className="send" title="Send" aria-label="Send" disabled={busy || waitingForAgent || savingThinking || teamRunning || team.blocked || failed || !s.info}>{busy ? <i className="busy" /> : <SendHorizontal />}</button>}
      </div>
    </form>
  )
}
