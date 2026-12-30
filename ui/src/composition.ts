// Owned by one harness window. No message, attachment, or retry key belongs in a saved layout.
import { useReducer, useState } from 'react'
import type { Thinking } from './api'
import type { Attachment } from './Composer'
import type { Preset } from './TeamPicker'

export type Selection = { workspaceId?: string | null; model?: string; agent?: string }
type Fields = Selection & {
  draft: string; files: Attachment[]; thinking: Thinking; mode?: string; team?: Preset
  sending: boolean; opening: boolean; saving: boolean; error: string
  retry?: { input: string; key: string; id: string }
}
const initial = (): Fields => ({ draft: '', files: [], thinking: 'auto', sending: false, opening: false, saving: false, error: '' })

// A stable owner also protects in-flight reads and submissions across a split, move or remount.
export class Editor {
  current = initial()
  constructor(private notify: () => void) {}
  update(values: Partial<Fields>) {
    this.current = { ...this.current, ...values }
    this.notify()
  }
  fail = (e: unknown) => this.update({ error: e instanceof Error ? e.message : String(e) })
}

export function useEditors() {
  const [entries] = useState(() => new Map<string, Editor>())
  const [, notify] = useReducer((n: number) => n + 1, 0)
  const editorFor = (pane: string, session?: string | null) => {
    const key = session ? 'chat:' + session : 'new:' + pane
    if (!entries.has(key)) entries.set(key, new Editor(notify))
    return entries.get(key)!
  }
  const bind = (pane: string, editor: Editor, id: string) => {
    if (entries.get('new:' + pane) !== editor) return
    entries.delete('new:' + pane)
    entries.set('chat:' + id, editor)
  }
  const unsent = [...entries.values()].some(({ current }) => current.draft || current.files.length)
  return { editorFor, bind, unsent }
}
