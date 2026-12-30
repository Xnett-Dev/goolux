// The Harness Protocol from the browser's side. `local` is the harness on this computer; `active` is the one chosen in the
// connection menu, reached through the local one, so no page ever holds the address or token of a remote harness.
import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { NAME } from './brand'

const BASE = '/harness/v1'
declare global { interface Window { __TAURI__?: any } }

let origin = ''
let token = ''
let prefix = ''
let profileIdentity = ''
let profileRevision = 0
let notStarted = ''
/** How this page signs in: the desktop app's window, a browser on this computer with the server's token (#token=), another
 * device of yours with its own secret (docs/guide.md, "On your phone"), or one that is not paired yet. */
let mode: 'app' | 'shared' | 'here' | 'device' | 'pair' = 'here'
let pairCode = ''
let device: Device | null = null

type Link = { url: string; device: Device; revoked?: boolean }
let link: Link | null = null
const SOURCE = 'goolux-desktop-profile'
export const desktopLink = () => link
export const sharedDesktop = () => mode === 'shared'
export const profileKey = (key: string) => device ? `paired:${device.id}:${key}` : key
const address = (base: string, path: string) =>
  origin + (sharedDesktop() ? BASE + '/shared/' + encodeURIComponent(device!.id) : '') + base + BASE + path

// Only the packaged app can open this profile. Keep the host token on loopback, even while pairing.
async function desktopRequest(method: string, body?: { url: string; name: string; code: string }) {
  if (!window.__TAURI__ || !origin || !token) throw new Error('Open the desktop app to manage its pairing.')
  const check = method === 'DELETE' ? '?device_id=' + encodeURIComponent(link!.device.id) : ''
  const response = await fetch(origin + BASE + '/shared' + check, {
    method, credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(25000),
    headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  })
  if (method === 'GET' && response.status === 404) return null
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(result?.error?.message || 'Could not check this desktop’s pairing.')
  return result
}

export function chooseDesktop(shared: boolean) {
  localStorage.setItem(SOURCE, shared ? 'shared' : 'local')
  location.reload()
}

export async function pairDesktop(url: string, name: string, code: string) {
  await desktopRequest('POST', { url, name, code })
  chooseDesktop(true)
}

export async function unlinkDesktop() {
  const result = await desktopRequest('DELETE')
  if (!result.revoked) window.alert('Removed locally. Check Devices on the paired server to confirm removal.')
  chooseDesktop(false)
}

/** Where the pages are: '' at the root of a host, '/app' when a proxy serves them under /app/. The harness is there too. */
const root = () => location.pathname.replace(/\/[^/]*$/, '')
const SECRET = () => `xnloom-device:${root()}`

export async function start(): Promise<void> {
  if (window.__TAURI__) {
    mode = 'app'
    const found = await window.__TAURI__.core.invoke('server').catch((e: unknown) => { notStarted = String(e) })
    if (!found) return
    origin = found.url
    token = found.token
    try {
      const status = await desktopRequest('GET')
      if (status?.device?.id && status.url) {
        link = status
        if (localStorage.getItem(SOURCE) !== 'local') {
          mode = 'shared'
          device = status.device
          if (status.revoked) notStarted = 'This desktop was signed out. Use the local profile to pair again.'
        }
      }
    } catch (e) {
      if (localStorage.getItem(SOURCE) !== 'local') notStarted = e instanceof Error ? e.message : 'Could not check your shared profile.'
    }
    return
  }
  origin = root()
  // `goolux serve` prints an address with #token=...; it is kept for this tab only and leaves the address bar at once. A code
  // to pair this device (#pair=..., from the QR code) leaves it too.
  const asked = new URLSearchParams(location.hash.slice(1))
  const given = asked.get('token')
  pairCode = asked.get('pair') ?? ''
  if (given) sessionStorage.setItem('token', given)
  if (given || pairCode) history.replaceState(null, '', location.pathname)
  token = sessionStorage.getItem('token') ?? ''
  if (token) return
  if (localStorage.getItem(SECRET())) {
    mode = 'device'
    await renewDevice()
  } else {
    mode = 'pair'
  }
}

/** A device trades its secret for a new access token. A secret that is refused was removed on the computer: the device is
 * signed out, and the page starts again at pairing. */
let renewing: Promise<boolean> | null = null
function renewDevice(): Promise<boolean> {
  renewing ??= (async () => {
    const secret = localStorage.getItem(SECRET())
    if (!secret) return false
    const answer = await fetch(origin + BASE + '/devices/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret }) }).catch(() => null)
    if (answer?.status === 401) return signedOut()
    const data = answer?.ok ? await answer.json().catch(() => null) : null
    if (!data?.token) return false
    token = data.token
    device = data.device
    return true
  })().finally(() => { renewing = null })
  return renewing
}

/** The page starts again at pairing; nothing waits for an answer meanwhile. */
function signedOut(): Promise<never> {
  localStorage.removeItem(SECRET())
  sessionStorage.setItem('signed-out', '1')
  location.reload()
  return new Promise(() => {})
}

/** In the desktop app: the server on this computer has a new address and token after it was restarted (after an update, say).
 * Ask the window for it again, which also starts it when it is not running; true when something changed. Requests that fail
 * together share one question, so only one server is started. On another device: a new access token. */
let finding: Promise<boolean> | null = null
function foundAgain(): Promise<boolean> {
  if (mode === 'device') return renewDevice()
  if (!window.__TAURI__) return Promise.resolve(false)
  finding ??= (async () => {
    const found = await window.__TAURI__.core.invoke('server').catch(() => null)
    if (!found || (found.url === origin && found.token === token)) return false
    origin = found.url
    token = found.token
    notStarted = ''
    return true
  })().finally(() => { finding = null })
  return finding
}

export interface Device { id: string; name: string; created_at: number; last_used_at: number | null; last_address: string | null }
/** This page waits for a pairing code. */
export const unpaired = () => mode === 'pair'
/** This page is another device of yours: no terminal, no settings that start programs on the computer, no other devices. */
export const isDevice = () => mode === 'device' || sharedDesktop()
export const thisDevice = () => device
/** The code from the address that opened the page (the QR code), and whether the device was just signed out. */
export const pairing = () => ({ code: pairCode, signedOut: sessionStorage.getItem('signed-out') === '1' })

export async function pair(code: string, name: string): Promise<void> {
  const answer = await fetch(origin + BASE + '/devices/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) })
    .catch(() => { throw new ApiError('unreachable', `${NAME} does not answer at this address`, 0) })
  const data = await answer.json().catch(() => null)
  if (!answer.ok) throw new ApiError(data?.error?.code ?? 'error', data?.error?.message ?? `The harness answered ${answer.status}`, answer.status)
  localStorage.setItem(SECRET(), data.secret)
  sessionStorage.removeItem('signed-out')
  mode = 'device'
  if (!await renewDevice()) throw new ApiError('unreachable', `${NAME} paired this device but does not answer now; open it again`, 0)
}

/** Sign this device out: its secret is removed on the computer too. */
export async function signOut(): Promise<void> {
  const confirmed = await request('', 'POST', '/devices/sign-out', {}).then(() => true, () => false)
  window.alert(confirmed ? 'The server confirmed sign-out.' : 'Sign-out was not confirmed. Remove this device on the computer.')
  localStorage.removeItem(SECRET())
  location.reload()
}

export function use(profile: Profile): void {
  const identity = JSON.stringify([profile.name, profile.url, profile.user, profile.channel, device?.id])
  if (identity !== profileIdentity) {
    profileIdentity = identity
    profileRevision++
  }
  prefix = profile.url === 'local' ? '' : `/connect/${encodeURIComponent(profile.name)}`
}

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message) }
}

type Target = string | { base: string; revision: number }
function checkedBase(target: Target): string {
  if (typeof target === 'string') return target
  if (target.revision !== profileRevision) throw new ApiError('profile_changed', 'The active harness changed. Check the conversation before sending again.', 409)
  return target.base
}

async function request(target: Target, method: string, path: string, body?: unknown, again = true, signal?: AbortSignal): Promise<any> {
  const base = checkedBase(target)
  if (notStarted && !(again && await foundAgain())) throw new ApiError('not_started', `${NAME} could not start: ${notStarted}`, 0)
  checkedBase(target)  // Starting the local server may have yielded to a profile switch.
  let answer: Response
  const sentTo = origin, sentWith = token
  // Worth one more try when another request has found the server again meanwhile, or this one does.
  const renewed = async () => again && (origin !== sentTo || token !== sentWith || await foundAgain())
  try {
    answer = await fetch(address(base, path), {
      signal, redirect: 'error', cache: 'no-store',
      method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    if (method === 'GET' && await renewed()) return request(target, method, path, body, false, signal)
    throw new ApiError('unreachable', `${NAME} on this computer does not answer`, 0)
  }
  if (answer.status === 401 && await renewed()) return request(target, method, path, body, false, signal)
  const data = answer.status === 204 ? null : await answer.json().catch(() => null)
  if (sharedDesktop() && !answer.ok && ['signed_out', 'profile_changed'].includes(data?.error?.code)) {
    window.dispatchEvent(new Event('goolux-disconnected'))
  }
  if (!answer.ok) throw new ApiError(data?.error?.code ?? 'error', data?.error?.message ?? `The harness answered ${answer.status}`, answer.status)
  checkedBase(target)
  return data
}
const client = (base: () => Target) => ({
  get: (path: string, signal?: AbortSignal) => request(base(), 'GET', path, undefined, true, signal),
  post: (path: string, body: unknown = {}) => request(base(), 'POST', path, body),
  patch: (path: string, body: unknown) => request(base(), 'PATCH', path, body),
  put: (path: string, body: unknown) => request(base(), 'PUT', path, body),
  remove: (path: string) => request(base(), 'DELETE', path),
})
export const local = client(() => '')
export const active = client(() => prefix)

/** Keep a multi-request action on its original harness, even across retries. */
export function captureActive(): typeof active {
  const target = { base: prefix, revision: profileRevision }
  return client(() => target)
}

class Gone extends Error {}

/** The rows of an event stream, as they come. */
async function* rows(base: string, path: string, stop: AbortSignal): AsyncGenerator<any> {
  const answer = await fetch(address(base, path), { redirect: 'error', cache: 'no-store', headers: { Authorization: `Bearer ${token}` }, signal: stop })
  if (answer.status === 404) throw new Gone()
  if (!answer.ok || !answer.body) throw new Error(String(answer.status))
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    rest += value
    const blocks = rest.split('\n\n')
    rest = blocks.pop() ?? ''
    for (const block of blocks) {
      const line = block.split('\n').find(l => l.startsWith('data: '))
      if (line) yield JSON.parse(line.slice(6))
    }
  }
}

/** Read a stream until `tell` says it has ended or `stop` is aborted; a lost connection is taken up again from where it was. */
async function read(path: (after: number) => string, stop: AbortSignal, tell: (row: any) => { at: number; end?: boolean }, disconnected?: (lost: boolean) => void): Promise<void> {
  const base = prefix
  let at = 0
  let misses = 0
  let pause = 300
  while (!stop.aborted) {
    try {
      for await (const row of rows(base, path(at), stop)) {
        disconnected?.(false)
        const told = tell(row)
        if (told.at > at) { misses = 0; pause = 300 }
        if (told.end) return
        at = Math.max(at, told.at)
      }
    } catch (e) {
      if (e instanceof Gone) { if (!stop.aborted) disconnected?.(true); return }
      if (e instanceof TypeError || (e instanceof Error && e.message === '401')) await foundAgain()   // no answer, or a new token
    }
    if (stop.aborted) return
    disconnected?.(true)
    if (path(at).startsWith('/tasks/') && ++misses > 5) return
    await new Promise(r => setTimeout(r, pause))
    pause = Math.min(pause * 2, 5000)
  }
}

/** Every event of a task. */
export function follow(task: string, tell: (event: TaskEvent) => void, stop: AbortSignal, disconnected?: (lost: boolean) => void): Promise<void> {
  let seq = 0
  return read(after => `/tasks/${task}/events?after=${after}`, stop, (event: TaskEvent) => {
    if (event.seq > seq) { seq = event.seq; tell(event) }
    return { at: seq, end: event.type === 'finished' }
  }, disconnected)
}

/** What a terminal shows, and how it ended. */
export function watch(terminal: string, show: (bytes: Uint8Array) => void, ended: (code: number) => void, stop: AbortSignal): Promise<void> {
  let at = 0
  return read(after => `/terminals/${terminal}/output?after=${after}`, stop, (row: { data?: string; at?: number; exit_code?: number }) => {
    if (row.data) show(Uint8Array.from(atob(row.data), c => c.charCodeAt(0)))
    if (row.exit_code !== undefined) ended(row.exit_code)
    return { at: at = row.at ?? at, end: row.exit_code !== undefined }
  })
}

// -- shared data: a page asks for a path and gets it again when someone calls changed(path)
const waiting = new Set<(path: string) => void>()
export const changed = (...paths: string[]) => paths.forEach(p => waiting.forEach(tell => tell(p)))

/** Follow successful writes from the other windows using this server. Only refetch views that are open.
 * A foreground check also catches changes while an installed mobile app was suspended. */
export function useChanges() {
  useEffect(() => {
    type Tick = { started_at: number; changes: Record<string, number> }
    let previous: Tick | null = null
    let stopped = false
    let pending = false
    let refresh = false
    const poll = async () => {
      if (stopped || pending || document.hidden) return
      pending = true
      try {
        const now: Tick = await local.get('/info?changes=1', AbortSignal.timeout(8000))
        if (stopped || !now.changes) return
        const last = previous
        previous = now
        const all = refresh
        refresh = false
        if (!last && !all) return
        const newer = (group: string) => all || !last || now.started_at !== last.started_at || now.changes[group] !== last.changes[group]
        if (newer('sessions') || newer('workflows')) changed('/sessions', '/workflows/chat/')
        if (newer('memory')) changed('/memory')
        if (newer('settings')) changed('/settings', '/providers', '/models')
      } catch { refresh = true }
      finally { pending = false }
    }
    const resume = () => {
      if (!document.hidden) { refresh = true; void poll() }
    }
    void poll()
    const timer = setInterval(poll, 2500)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [])
}

export function useData<T>(path: string | null, from: typeof local = active, every = 0, forgetOnPause = false): { data: T | null; error: string; reload: () => void } {
  const [result, setResult] = useState<{ from: typeof local; path: string; data: T | null; error: string } | null>(null)
  const current = useRef<(() => void) | null>(null)
  const latest = useRef(0)
  const applied = useRef(0)
  const reload = useCallback((): void => {
    if (path === null || current.current !== reload) return
    const serial = ++latest.current
    // An answer is not urgent: React would otherwise take an answer that comes while an event is dispatched (WebKit runs such
    // promise callbacks inside it) for part of that event, and draw at once. If the event is typing, that drawing puts the old
    // text back into the message box before React has seen the new one, and the keystroke is lost.
    from.get(path).then(d => {
      if (serial <= applied.current) return
      applied.current = serial
      startTransition(() => setResult({ from, path, data: d, error: '' }))
    }, e => {
      if (serial <= applied.current) return
      applied.current = serial
      startTransition(() => setResult(old => ({
        from, path, data: old?.from === from && old.path === path ? old.data : null, error: e.message,
      })))
    })
  }, [path, from])
  useEffect(() => {
    if (path === null) {
      if (forgetOnPause) setResult(null)
      return
    }
    current.current = reload
    reload()
    const tell = (p: string) => { if (path.startsWith(p)) reload() }
    waiting.add(tell)
    const timer = every ? setInterval(() => { if (!document.hidden) reload() }, every) : 0
    return () => { current.current = null; applied.current = latest.current; waiting.delete(tell); clearInterval(timer) }
  }, [path, reload, every, forgetOnPause])
  // Never display another session's answer while this path loads, even for the render before effects run.
  const shown = result?.from === from && (path === null ? !forgetOnPause : result.path === path) ? result : null
  return { data: shown?.data ?? null, error: shown?.error ?? '', reload }
}

// -- what the protocol sends
export interface Profile { name: string; url: string; channel: string; user: string | null }
export interface CoreInfo { version: string; sha256: string }
export interface Info { protocol: number; server: string; version: string; core?: CoreInfo; name: string; user: string | null; capabilities: string[]; started_at?: number; channels?: string[]; channel?: string; modes: Record<string, string>; sandbox: string; provider_kinds: Record<string, { label: string; base_url: string | null; needs_key: boolean; local: boolean; sign_in?: boolean }> }
export interface Model { name: string; provider: string; id: string; local: boolean; context: number | null; vision: boolean | null; tools: boolean | null; embeddings: boolean; success: number | null; tokens_per_second: number | null; price: [number, number] | null; cost: number | null; cached: number | null }
export interface Agent { name: string; title: string; instructions: string; model: string; local_only: boolean; tools: string[] | null }
/** capability agents_live: what an agent of the harness does now (docs/protocol.md, "Agents at work") */
export interface AgentStep { at: number | null; text: string; tool: string | null; kind: 'step' | 'tool' | 'question' | 'problem' | 'done' }
export interface AgentTask { id: string; title: string; status: string; session_id: string | null; session: string | null; model: string | null; started_at: number | null; ended_at: number | null; reason: string | null }
export interface LiveAgent { name: string; title: string; description: string | null; model: string | null; state: 'idle' | 'queued' | 'working' | 'waiting' | 'failed' | 'off'; task: AgentTask | null; running: number; queued: number; step: AgentStep | null; active_at: number | null; problem: string | null }
export interface LiveAgents { agents: LiveAgent[]; at: number; source: string }
export interface AgentDetail extends LiveAgent { steps: AgentStep[]; recent: AgentTask[]; at: number }
export interface Provider { name: string; kind: string; base_url: string | null; local: boolean | null; has_key: boolean; is_local: boolean; enabled: boolean; context: number }
export interface SearchService { name: string; label: string; note: string; keys: string; needs_key: boolean; needs_address: boolean; sends_to: string | null; has_key: boolean }
export interface Settings { agents: Agent[]; profiles: Profile[]; profile: string; providers: Provider[]; mcp: { name: string; command: string[]; url: string | null; has_token: boolean }[]; default_model: string; local_only: boolean; prefer_local: boolean; search: string | null; search_url: string | null; search_problem: string | null; search_services: SearchService[]; embedding_model: string | null; max_cost: number | null; prices: Record<string, [number, number]>; check_tests?: boolean; check_seconds?: number; image_model?: string | null; image_seconds?: number; image_problem?: string | null }
export interface Workspace { id: string; name: string; path: string; mode: string; network: boolean; rules: string[] }
export interface SessionRow { id: string; title: string; agent: string; model: string | null; pinned: number; archived: number; updated_at: number; turns: number; last_status: string | null; workspace_id: string | null
  /** With the capability queue: what it does now, its running task and why that waits; who has it open; what its answers used. */
  status?: string; task_id?: string | null; queue?: string | null; clients?: Client[]; settings?: SessionSettings
  usage?: { input_tokens: number; output_tokens: number; cost: number | null; tokens_per_second: number | null } }
export interface Client { id: string; kind: string; name: string; since: number; seen: number }
export type Thinking = 'auto' | 'fast' | 'smart' | 'deep'
export interface SessionSettings { thinking?: Thinking; instructions?: string; memory?: boolean; skills?: string[]; tools?: string[]; mcp?: string[]; mode?: string; worktree?: { path: string; branch: string; from: string } }
export interface QueueRow { task_id: string; session_id: string; title: string; model: string; local: boolean; priority: 'interactive' | 'background'; reason?: string | null; position?: number }
export interface Queue { running: QueueRow[]; waiting: QueueRow[]; limits: { running: number; local_model: number; models: Record<string, number>; per_minute: Record<string, number> }; files: { path: string; task_id: string; session_id: string; title: string }[]; terminals: number }
export interface SavedLayout { id: string; name: string; client: string; data: any; sessions: string[]; updated_at: number }
/** What a session does now: working ones are being served by the harness, whether a window shows them or not. */
export const WORKING = ['queued', 'thinking', 'generating', 'executing', 'waiting_approval', 'learning', 'running', 'waiting']
export interface Usage { input_tokens: number; output_tokens: number; cached_tokens: number; tokens_per_second: number | null; first_token_ms: number | null; context_tokens: number; context_limit?: number | null }
export interface Picture { media_type: string; data?: string; id?: string; name?: string }
export interface Task { id: string; status: string; request: string; images: Picture[]; answer: string | null; reason: string | null; model: string | null; usage: Usage | null; details: Details; approvals?: Approval[]; actions?: Action[]; helpers?: { id: string; status: string; request: string; answer: string | null }[] }
/** Something the assistant was allowed to do, or not, after its answer. */
export interface Action { id: string; tool: string; status: string; result?: string }
export interface Details { workflow?: unknown; core?: CoreInfo; outcome?: { answer: 'answered' | 'partial' | 'none'; verification: 'unverified' | 'tests_passed' | 'tests_failed' }; approval_card?: { keys: string[] }; routing?: { model: string; reason: string }; skills?: string[]; memory?: string[]; context?: { limit: number | null }; where?: { model: string; tools: string; workspace: string | null }; tools?: { tool: string; status: string }[]; plan?: PlanStep[] | null; calls?: Measured[]; prepare_ms?: number; total_ms?: number; checks?: { tests?: TestCheck }; images?: Made[] }
/** Something that waits for your decision at a harness with an approvals inbox (capability inbox). Times in seconds. */
export interface InboxItem { key: string; source: string; source_label: string; title: string; detail: string | null; risk: string | null; level: number | null; code: string | null; requested_by: string | null; at: number | null; expires_at: number | null; open: string | null; note: string | null; can_approve: boolean; can_reject: boolean; confirm: boolean; here: boolean; fp: string; arguments?: unknown; arguments_text?: string | null; reason?: string | null }
export interface InboxResult { key: string; ok: boolean; status: number; title: string | null; message: string }
/** Pictures a tool made and saved in the open folder (capability image_tools). */
export interface Made { op: 'generate' | 'edit'; prompt: string; model: string; seconds: number; source?: string; images: { path: string; bytes: number; width?: number; height?: number }[] }
/** The project's tests, run before the answer when the task changed files. status: passed, failed, not_run (refused), unfinished (stopped), none (no tests found). */
export interface TestCheck { status: 'passed' | 'failed' | 'not_run' | 'unfinished' | 'none'; command?: string; by?: 'xnloom' | 'goolux' | 'assistant'; rounds?: number; seconds?: number; fixed?: boolean; reason?: string; exit_code?: number; output?: string }
/** A model call as it was measured. gen_source: 'server' when the model server timed it, 'client' when the harness's clock did.
 * A missing value was not measured; nothing here is an estimate. gpu: the GPU of the computer the model ran on, when its harness samples it. */
export interface Measured { id?: string; model: string; provider: string; local: boolean; status: 'ok' | 'error'; helper?: string; where?: string | null; total_ms: number; ttft_ms: number | null; load_ms: number | null; prompt_ms: number | null; gen_ms: number | null; pieces?: number; harness_ms?: number; input_tokens?: number | null; output_tokens?: number | null; cached_tokens?: number; gen_tps?: number | null; gen_source?: 'server' | 'client' | null; prompt_tps?: number; e2e_tps?: number; cost?: number; vram?: number; size?: number; average_tps?: number; average_of?: number; gpu?: Gpu & { host?: string } }
export interface PlanStep { text: string; status: 'pending' | 'active' | 'done' }
/** A file a task changed. `state`: as the task left it, changed by someone since, or put back by the user. */
export interface Change { path: string; created: boolean; diff: string; added: number; removed: number; state: 'here' | 'changed since' | 'undone' }
export interface Entry { name: string; path: string; kind: 'folder' | 'file' | 'closed'; size: number | null; generated: boolean }
export interface OpenFile { path: string; size: number; text?: string; version?: string; media_type?: string; data?: string; why?: string }
export interface Git { repository: boolean; branch?: string; upstream?: string | null; ahead?: number; behind?: number; more?: number; files?: { path: string; state: string; staged: boolean }[]; log?: { id: string; title: string; author: string; at: string }[] }
export interface Working { id: string; session_id: string; status: string; request: string; title: string; started_at: number | null }
export interface Session extends SessionRow { turns: any; workspace: Workspace | null }
export interface Approval { id: string; tool: string; source: string; reason: string; rule: string | null; arguments: Record<string, unknown>; preview: { diff?: string } | null; where: string }
export interface Skill { name: string; description?: string; enabled: boolean; source: string; error?: string; warnings?: string[]; label?: string | null; author?: string | null; license?: string | null; compatibility?: string | null; tools?: string[]; permissions?: string[]; requires?: string[]; dependencies?: string[]; missing?: string[] }
export interface Fact { id: string; scope: string; scope_id: string; key: string; content: string; source: string; uses: number }
export interface ToolRow { name: string; description: string; kind: string; source: string }
export interface Gpu { name?: string; percent: number | null; memory_used?: number | null; memory_total?: number | null; temperature?: number | null; power?: number | null }
export interface Metrics { cpu: number | null; memory_used: number | null; memory_total: number | null; disk_used?: number | null; disk_total?: number | null; uptime?: number | null; gpus: (Gpu & { name: string })[] }
/** A model server's memory and GPU as the harness measured it; unified: Apple's memory shared by the CPU and the GPU. */
export interface Inference extends Gpu { host: string; unified?: boolean | null; models?: string[]; at?: number }
export type Health = 'ok' | 'degraded' | 'failed' | 'off'
/** Improvements the harness found: proposed, tested and made active. */
export interface Improvements { proposed: number; tested: number | null; active: number }
/** What the harness does now (GET /activity): every value measured or counted, null where it cannot be known. */
export interface Activity {
  at: number; host?: string; version?: string; resources?: Metrics | null; inference?: Inference[]
  activity?: { sessions?: number; active_sessions?: number; running?: number; queued?: number; waiting?: number; agents?: number; helpers?: number
    tools_today?: number | null; tools_failed_today?: number | null; models?: number; models_loaded?: number | null; mcp_connected?: number | null; mcp_servers?: number | null
    tools?: number; skills?: number; facts?: number }
  today?: { calls: number; failed: number; input_tokens: number; output_tokens: number; remote_calls: number; cost: number | null; unpriced_calls?: number }
  speeds?: [number, number][]; average_tps?: number | null
  learning?: { engine: boolean; enabled?: boolean | null; worker?: 'running' | 'idle' | 'off' | null; interval_minutes?: number | null; last_run_at?: number | null
    next_run_at?: number | null; facts?: number | null; facts_24h?: number | null; experiences?: number | null; experience_days?: number | null; personal_skills?: number | null
    improvements?: { skills?: Improvements | null; tools?: Improvements | null; profiles?: Improvements | null } } | null
  health?: { key: string; state: Health; detail: string }[]
  sessions?: { rows: { id: string; title: string; status: string; queue: string | null; model: string | null; clients: Client[]; helpers: number }[]
    running: number; queued: number; background: number; terminals: number; clients: number }
}
/** at: when the harness noted it, in seconds since 1970 on its own clock. */
export interface TaskEvent { seq: number; at?: number; type: string; data: any }
