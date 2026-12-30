// Tabs, and in each a tree of splits with panes at its leaves: what the window shows, kept between starts and saved as a
// layout in the harness. Only plain data, changed by the pure functions below, so that it is easy to test and to keep.

export type PaneKind = 'chat' | 'terminal' | 'sessions' | 'queue' | 'files' | 'changes'
/** A chat pane holds a session (null: a new one, not started yet); a terminal its id on the harness and the folder it is in. */
export interface Pane { id: string; kind: PaneKind; session?: string | null; terminal?: string; workspace?: string | null }
export interface Split { id: string; split: 'row' | 'column'; sizes: number[]; children: Node[] }
export type Node = Pane | Split
export interface Tab { id: string; title?: string; root: Node; focus: string; zoom?: string | null; pinned?: boolean }
export interface Desk { tabs: Tab[]; active: string; closed: Closed[] }
/** What was closed, to bring it back: a whole tab, or one pane of a tab. */
export type Closed = { tab: Tab } | { pane: Pane; from: string }

// Two windows may create their first panes in the same millisecond and later share a layout.
const windowId = crypto.getRandomValues(new Uint32Array(4)).join('-')
let made = 0
export const newId = (what: string) => `${what}-${windowId}-${(made++).toString(36)}`
export const isSplit = (node: Node): node is Split => 'split' in node
export const chat = (session: string | null = null): Pane => ({ id: newId('pane'), kind: 'chat', session })
export const newTab = (pane: Pane = chat()): Tab => ({ id: newId('tab'), root: pane, focus: pane.id })
export const start = (): Desk => { const tab = newTab(); return { tabs: [tab], active: tab.id, closed: [] } }
const CLOSED_KEPT = 20

/** Every pane of a tree, in reading order. */
export function panes(node: Node): Pane[] {
  return isSplit(node) ? node.children.flatMap(panes) : [node]
}

export function findPane(desk: Desk, id: string): { tab: Tab; pane: Pane } | null {
  for (const tab of desk.tabs) {
    const pane = panes(tab.root).find(p => p.id === id)
    if (pane) return { tab, pane }
  }
  return null
}

function map(node: Node, change: (node: Node) => Node | null): Node | null {
  const changed = change(node)
  if (changed !== node || !isSplit(node)) return changed
  const children = node.children.map(c => map(c, change))
  if (children.every((c, i) => c === node.children[i])) return node
  const kept = children.flatMap((c, i) => c ? [[c, node.sizes[i]] as const] : [])
  if (!kept.length) return null
  if (kept.length === 1) return kept[0][0]       // a split of one is that one
  const sum = kept.reduce((n, [, s]) => n + s, 0)
  return { ...node, children: kept.map(([c]) => c), sizes: kept.map(([, s]) => s / sum) }
}

/** The pane split in two: the new one beside it (row: to the right, column: below), or before it. */
export function split(root: Node, at: string, way: 'row' | 'column', pane: Pane, before = false): Node {
  return map(root, node => {
    if (isSplit(node) || node.id !== at) return node
    return { id: newId('split'), split: way, sizes: [0.5, 0.5], children: before ? [pane, node] : [node, pane] }
  }) ?? pane
}

/** The tree without the pane; null when it was the last. */
export function remove(root: Node, id: string): Node | null {
  return map(root, node => !isSplit(node) && node.id === id ? null : node)
}

export function replace(root: Node, id: string, change: (pane: Pane) => Pane): Node {
  return map(root, node => !isSplit(node) && node.id === id ? change(node) : node)!
}

/** A reply may arrive after the sender moved, closed or selected another conversation. Never change focus. */
export function bindSession(desk: Desk, paneId: string, expected: string | null, id: string): Desk {
  if (!id || id === expected) return desk
  const matches = (p: Pane) => p.id === paneId && p.kind === 'chat' && (p.session ?? null) === expected
  const bind = (p: Pane): Pane => ({ ...p, session: id })
  const update = (tab: Tab): Tab => ({ ...tab, root: replace(tab.root, paneId, bind) })
  const open = findPane(desk, paneId)
  if (open) {
    if (!matches(open.pane) || sessionsOf(desk).includes(id)) return desk
    return { ...desk, tabs: desk.tabs.map(t => t === open.tab ? update(t) : t) }
  }
  const found = desk.closed.find(c => 'tab' in c ? panes(c.tab.root).some(matches) : matches(c.pane))
  if (!found) return desk
  const entry = 'tab' in found ? { tab: update(found.tab) } : { ...found, pane: bind(found.pane) }
  return { ...desk, closed: desk.closed.map(c => c === found ? entry : c) }
}

/** New sizes of a split's parts, as shares; each keeps at least a tenth. */
export function resize(root: Node, id: string, sizes: number[]): Node {
  const sum = sizes.reduce((a, b) => a + b, 0)
  const fair = sizes.map(s => Math.max(0.1, s / sum))
  const total = fair.reduce((a, b) => a + b, 0)
  return map(root, node => isSplit(node) && node.id === id && sizes.length === node.children.length ? { ...node, sizes: fair.map(s => s / total) } : node)!
}

/** Two panes change places, in one tree or across tabs. */
export function swap(desk: Desk, a: string, b: string): Desk {
  const one = findPane(desk, a)?.pane, two = findPane(desk, b)?.pane
  if (!one || !two || a === b) return desk
  return { ...desk, tabs: desk.tabs.map(t => ({ ...t, root: replace(replace(t.root, a, () => ({ ...two, id: '\u0000' })), b, () => one) })).map(t => ({ ...t, root: replace(t.root, '\u0000', () => two) })) }
}

/** A pane taken out of its tab and put beside the focused pane of another (a tab left empty is closed). */
export function move(desk: Desk, id: string, to: string): Desk {
  const found = findPane(desk, id)
  const target = desk.tabs.find(t => t.id === to)
  if (!found || !target || found.tab.id === to) return desk
  const tabs = desk.tabs.flatMap(t => {
    if (t.id === found.tab.id) {
      const root = remove(t.root, id)
      return root ? [{ ...t, root, focus: t.focus === id ? panes(root)[0].id : t.focus, zoom: t.zoom === id ? null : t.zoom }] : []
    }
    if (t.id === to) return [{ ...t, root: split(t.root, t.focus, 'row', found.pane), focus: id, zoom: null }]
    return [t]
  })
  return { ...desk, tabs, active: to }
}

export function closePane(desk: Desk, id: string): Desk {
  const found = findPane(desk, id)
  if (!found) return desk
  const root = remove(found.tab.root, id)
  if (!root) return closeTab(desk, found.tab.id)
  const tabs = desk.tabs.map(t => t.id === found.tab.id ? { ...t, root, focus: t.focus === id ? panes(root)[0].id : t.focus, zoom: t.zoom === id ? null : t.zoom } : t)
  return { ...desk, tabs, closed: [{ pane: found.pane, from: found.tab.id }, ...desk.closed].slice(0, CLOSED_KEPT) }
}

/** Closing a tab only takes it off the screen: what its sessions do goes on in the harness. A pinned tab stays. */
export function closeTab(desk: Desk, id: string): Desk {
  const at = desk.tabs.findIndex(t => t.id === id)
  if (at < 0 || desk.tabs[at].pinned) return desk
  const tabs = desk.tabs.filter(t => t.id !== id)
  const closed = [{ tab: desk.tabs[at] }, ...desk.closed].slice(0, CLOSED_KEPT)
  if (!tabs.length) { const tab = newTab(); return { tabs: [tab], active: tab.id, closed } }
  return { tabs, closed, active: desk.active === id ? tabs[Math.min(at, tabs.length - 1)].id : desk.active }
}

export function reopen(desk: Desk): Desk {
  const [last, ...rest] = desk.closed
  if (!last) return desk
  // Restore after all open tabs so an existing owner always wins, even if the pane came from the first tab.
  const tab = 'tab' in last ? last.tab : newTab(last.pane)
  const restored = restore([...desk.tabs, tab], tab, rest)
  if ('tab' in last) return restored
  const added = restored.tabs.find(t => t.id === tab.id)
  return added ? move(restored, added.focus, last.from) : restored
}

/** Tabs in a new order: the dragged one put where another is. Pinned tabs stay before the others. */
export function reorder(desk: Desk, id: string, before: string): Desk {
  const tab = desk.tabs.find(t => t.id === id)
  if (!tab || id === before) return desk
  const rest = desk.tabs.filter(t => t.id !== id)
  const at = rest.findIndex(t => t.id === before)
  rest.splice(at < 0 ? rest.length : at, 0, tab)
  return { ...desk, tabs: [...rest.filter(t => t.pinned), ...rest.filter(t => !t.pinned)] }
}

export function changeTab(desk: Desk, id: string, change: (tab: Tab) => Tab): Desk {
  const tabs = desk.tabs.map(t => t.id === id ? change(t) : t)
  return { ...desk, tabs: [...tabs.filter(t => t.pinned), ...tabs.filter(t => !t.pinned)] }
}

/** The sessions a desk shows, each once. */
export function sessionsOf(desk: Desk): string[] {
  return [...new Set(desk.tabs.flatMap(t => panes(t.root)).flatMap(p => p.kind === 'chat' && p.session ? [p.session] : []))]
}

/** Keep the first pane showing a conversation. An ID collision alone must not discard unrelated work. */
function restore(input: Tab[], active: Tab, history: Closed[]): Desk {
  const ids = { tab: new Set<string>(), pane: new Set<string>() }
  const unique = (id: string, kind: keyof typeof ids) => {
    const used = ids[kind]
    while (used.has(id)) id = newId(kind)
    used.add(id)
    return id
  }
  const owners = new Map<string, string>()
  let activeId = active.id
  const restoreTab = (tab: Tab, open: boolean): Tab[] => {
    const old = panes(tab.root)
    const selected = old.find(p => p.id === tab.focus)
    const zoomed = old.find(p => p.id === tab.zoom)
    let focus: string | undefined, zoom: string | null = null
    const root = map(tab.root, node => {
      if (isSplit(node)) return node
      const session = node.kind === 'chat' && node.session
      if (open && session && owners.has(session)) return null
      const id = unique(node.id, 'pane')
      if (open && session) owners.set(session, id)
      if (node === selected) focus = id
      if (node === zoomed) zoom = id
      return node.id === id ? node : { ...node, id }
    })
    if (!root) return []
    const id = unique(tab.id, 'tab')
    if (tab === active) activeId = id
    const restored: Tab = { ...tab, id, root, focus: zoom ?? focus ?? panes(root)[0].id }
    if (tab.zoom != null) restored.zoom = isSplit(root) ? zoom : null
    return [restored]
  }
  const tabs = input.flatMap(t => restoreTab(t, true))
  // A closed entry may refer to a live session. Defer that choice until it is actually reopened.
  const closed = history.map(c => 'tab' in c ? { tab: restoreTab(c.tab, false)[0] }
    : { ...c, pane: { ...c.pane, id: unique(c.pane.id, 'pane') } })
  const previous = panes(active.root)
  const selected = previous.find(p => p.id === active.zoom) ?? previous.find(p => p.id === active.focus) ?? previous[0]
  const owner = selected?.kind === 'chat' && selected.session ? owners.get(selected.session) : undefined
  const tab = owner ? tabs.find(t => panes(t.root).some(p => p.id === owner)) : tabs.find(t => t.id === activeId)
  if (tab && owner && tab.focus !== owner) { tab.focus = owner; tab.zoom = null }
  return { tabs, active: (tab ?? tabs[0]).id, closed }
}

/** A kept or saved desk, checked: anything that does not fit is left out rather than breaking the window. */
export function read(value: unknown): Desk | null {
  const good = (node: any): boolean => node && typeof node.id === 'string' && ('split' in node
    ? (node.split === 'row' || node.split === 'column') && Array.isArray(node.children) && node.children.length > 1 && node.children.every(good)
      && Array.isArray(node.sizes) && node.sizes.length === node.children.length && node.sizes.every((n: number) => Number.isFinite(n) && n > 0)
    : ['chat', 'terminal', 'sessions', 'queue', 'files', 'changes'].includes(node.kind) && (node.session == null || typeof node.session === 'string'))
  const valid = (t: Tab) => t && typeof t.id === 'string' && good(t.root)
  const desk = value as Desk
  if (!desk || !Array.isArray(desk.tabs) || !desk.tabs.length) return null
  const tabs = desk.tabs.filter(valid)
  if (!tabs.length) return null
  const closed = Array.isArray(desk.closed) ? desk.closed.slice(0, CLOSED_KEPT).filter(c => c && typeof c === 'object'
    && ('tab' in c ? valid(c.tab) : typeof c.from === 'string' && good(c.pane) && !isSplit(c.pane))) : []
  return restore(tabs, tabs.find(t => t.id === desk.active) ?? tabs[0], closed)
}
