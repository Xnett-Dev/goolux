import { expect, test } from '@playwright/test'
import { type Desk, type Split, bindSession, chat, closePane, closeTab, move, newTab, panes, read, reopen, reorder, resize, split, swap } from '../src/layout'

// The tree of tabs and panes, without a browser: splits nest without limit, closing keeps the rest whole, and a kept copy is checked.

const desk = (...tabs: ReturnType<typeof newTab>[]): Desk => ({ tabs, active: tabs[0].id, closed: [] })

test('splits nest, resize, swap, close and come back', () => {
  const a = chat('a'), b = chat('b'), c = chat('c')
  let root = split(a, a.id, 'row', b)
  root = split(root, b.id, 'column', c)
  expect(panes(root).map(p => p.session)).toEqual(['a', 'b', 'c'])
  const outer = root as Split
  expect(outer.split).toBe('row')
  expect((outer.children[1] as Split).split).toBe('column')
  root = resize(root, outer.id, [3, 1])
  expect((root as Split).sizes).toEqual([0.75, 0.25])
  expect((resize(root, outer.id, [1, 0]) as Split).sizes[1]).toBeGreaterThan(0.05)     // never squeezed to nothing
  let d = desk({ ...newTab(a), root })
  d = swap(d, a.id, c.id)
  expect(panes(d.tabs[0].root).map(p => p.session)).toEqual(['c', 'b', 'a'])
  d = closePane(d, b.id)
  expect(panes(d.tabs[0].root).map(p => p.session)).toEqual(['c', 'a'])
  expect((d.tabs[0].root as Split).children).toHaveLength(2)        // the split of one that was left became that one
  d = reopen(d)
  expect(panes(d.tabs[0].root).map(p => p.session).sort()).toEqual(['a', 'b', 'c'])
})

test('tabs close without losing anything, reorder, keep pinned ones first, and take panes from each other', () => {
  const one = newTab(chat('one')), two = newTab(chat('two')), three = newTab(chat('three'))
  let d = desk(one, two, three)
  d = reorder(d, three.id, one.id)
  expect(d.tabs.map(t => t.id)).toEqual([three.id, one.id, two.id])
  d = { ...d, tabs: d.tabs.map(t => t.id === two.id ? { ...t, pinned: true } : t) }
  expect(closeTab(d, two.id)).toBe(d)
  d = closeTab(d, three.id)
  expect(d.tabs.map(t => t.id)).toEqual([one.id, two.id])
  d = reopen(d)
  expect(d.tabs.at(-1)!.id).toBe(three.id)
  d = move(d, panes(three.root)[0].id, one.id)
  expect(d.tabs.find(t => t.id === three.id)).toBeUndefined()      // emptied, so gone
  expect(panes(d.tabs.find(t => t.id === one.id)!.root).map(p => p.session)).toEqual(['one', 'three'])
  const last = desk(newTab())
  expect(closeTab(last, last.tabs[0].id).tabs).toHaveLength(1)    // the window is never left without a tab
})

test('a kept desk is read back, and a broken one is not used', () => {
  const a = chat('a')
  const d = desk({ ...newTab(a), root: split(a, a.id, 'row', chat('b')) })
  expect(read(JSON.parse(JSON.stringify(d)))).toEqual(d)
  expect(read(null)).toBeNull()
  expect(read({ tabs: [{ id: 'x', root: { id: 'y', kind: 'nonsense' } }] })).toBeNull()
  expect(read({ tabs: [{ id: 'x', focus: 'gone', root: { id: 'y', kind: 'chat' } }], active: 'nope' })).toMatchObject({ active: 'x', tabs: [{ focus: 'y' }] })
})

test('late session creation binds the original closed pane without taking focus or replacing a different session', () => {
  const a = chat(), b = chat('other')
  const original = { ...newTab(a), root: split(a, a.id, 'row', b) }
  const closed = closePane(desk(original), a.id)
  const bound = bindSession(closed, a.id, null, 'owned')
  expect(bound.tabs[0].focus).toBe(b.id)
  const shown = reopen(bound)
  expect(panes(shown.tabs[0].root).map(p => p.session).sort()).toEqual(['other', 'owned'])
  expect(bindSession(shown, a.id, null, 'late')).toBe(shown)
  const again = closePane(shown, a.id)
  const elsewhere = newTab(chat('owned'))
  const restored = reopen({ ...again, tabs: [...again.tabs, elsewhere] })
  expect(restored.active).toBe(elsewhere.id)
  expect(restored.tabs.flatMap(t => panes(t.root)).map(p => p.session)).toEqual(['other', 'owned'])
})

test('restoring overlapping layouts keeps unique conversations and repairs reused pane identifiers', () => {
  const a = chat('a'), b = { ...chat('b'), id: a.id }
  const first = newTab(a), second = newTab(b), duplicate = newTab(chat('a'))
  const restored = read({ ...desk(first, second, duplicate), active: duplicate.id })!
  const shown = restored.tabs.flatMap(t => panes(t.root))
  expect(shown.map(p => p.session)).toEqual(['a', 'b'])
  expect(new Set(shown.map(p => p.id)).size).toBe(2)
  expect(restored.active).toBe(first.id)
})
