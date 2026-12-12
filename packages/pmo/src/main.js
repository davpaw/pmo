import { createRepositoryRefresher } from './repository-client.js'
import { normalizedPrState } from './pull-requests.js'
/**
 * HigherEd PMO: a read-only view of the plan, the module catalog, the
 * guardrails and the agent brief for every step. Data files are bundled;
 * live git facts are optional (public/data/live.json, generated locally).
 */

import './style.css'
import { html, toHtml } from '@highered/shared-ui'
import rawPlan from '../data/plan.json'
import { expandPlan } from './archive-stub.js'
import catalog from '../data/catalog.generated.json'
import guardrails from '../data/guardrails.json'
import project from '../data/project.json'
import { snapshotState } from './snapshot.js'
import { indexPlan } from './plan.js'
import { resolvePlanRenames } from './renames.js'
import { DEFAULT_UI, NAV, pageTitle, parseRoute, renderRoute } from './views.js'
import { mountAgentPanel } from './agent-panel.js'
import { createArchitectureClient } from './architecture/client.js'
import { mountPlanEditor } from './plan-editor.js'
import { createEntityClient } from './entities.js'

const architecture = createArchitectureClient()
const entities = createEntityClient()
let unmountEntities = null
let unmountArchitecture = null
let unmountEditor = null
let renderVersion = 0
const app = document.querySelector('#app')
const ui = DEFAULT_UI()
const SCROLL_STORAGE_KEY = 'highered.pmo.scroll.v1'
const scrollByHash = (() => {
  try {
    const raw = window.sessionStorage.getItem(SCROLL_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
})()

const routeHash = () => window.location.hash || '#/overview'
const saveScroll = () => {
  scrollByHash[routeHash()] = window.scrollY
  try { window.sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(scrollByHash)) } catch {}
}
const restoreScroll = (hash, fallback = 0) => {
  const y = Number.isFinite(scrollByHash[hash]) ? scrollByHash[hash] : fallback
  requestAnimationFrame(() => { window.scrollTo(0, y) })
}
// Archived steps are bundled with the page and shown in full; the hash is verified by pmo validate, not here.
const archives = import.meta.glob('../data/archive/*.json', { eager: true, import: 'default' })
const archivedRecord = (stub) => archives[`../data/${stub.archived.file}`]?.steps?.find((step) => step?.id === stub.id) ?? null
const plan = resolvePlanRenames(expandPlan(rawPlan, archivedRecord), project.moduleRenames)
const ctx = { plan, index: indexPlan(plan), catalog, guardrails, project, live: null, hostname: window.location.hostname }

const frame = (route) => html`<div class="shell">
  <header class="topbar" id="top"><h1>HigherEd program management</h1>
    <span class="sub">Plan updated ${ctx.plan.updated}. Local checkout facts are shown under Git and rules. ${snapshotState(ctx.live, plan, Date.now(), catalog).detail} ${ctx.snapshotError ?? ''}</span><button type="button" class="button" data-refresh>Refresh facts</button></header>
  <nav class="nav" aria-label="Sections">${NAV.map(([key, label]) => html`<a href="#/${key}" ${route.name === key ? html`aria-current="page"` : ''}>${label}</a>`)}</nav>
  <main><h2 class="visually-hidden">${pageTitle(route)}</h2>${renderRoute(route, ctx, ui)}</main>
  <button type="button" class="back-to-top" data-back-top aria-label="Back to top">Top</button>
</div>`

const render = ({ preserveScroll = false } = {}) => {
  ctx.index.prNow = Date.now()
  const hash = routeHash()
  const previousY = window.scrollY
  const active = document.activeElement
  const focusKey = active?.dataset?.filter
  const caret = active?.selectionStart
  const route = parseRoute(hash)
  // Background facts must not discard a draft or reviewed confirmation.
  if ((route.name === 'edit' && unmountEditor) || (route.name === 'entities' && unmountEntities)) return
  unmountEntities?.()
  unmountEntities = null
  unmountArchitecture?.()
  unmountEditor?.()
  unmountEditor = null
  unmountArchitecture = null
  app.innerHTML = toHtml(frame(route))
  const version = ++renderVersion
  if (route.name === 'entities') {
    const host = app.querySelector('#entities-view')
    import('./entities/viewer.jsx').then(({ mountEntities }) => {
      if (version === renderVersion && host.isConnected) unmountEntities = mountEntities(host, entities, { repository: 'davpaw/HigherEd', onAsk: context => agentPanel?.setEntityContext(context) })
    }).catch(() => { if (version === renderVersion && host.isConnected) host.textContent = 'The entity browser could not load. Reload this page to retry.' })
  }
  if (route.name === 'edit') unmountEditor = mountPlanEditor(app.querySelector('#plan-editor'))
  if (route.name === 'architecture') {
    const host = app.querySelector('#architecture-view')
    import('./architecture/viewer.jsx').then(({ mountArchitecture }) => {
      if (version === renderVersion && host.isConnected) unmountArchitecture = mountArchitecture(host, architecture)
    }).catch(() => { if (version === renderVersion && host.isConnected) host.textContent = 'The architecture viewer could not load. Reload this page to retry.' })
  }
  document.title = `${pageTitle(route)} - HigherEd PMO`
  if (focusKey) {
    const next = app.querySelector(`[data-filter="${focusKey}"]`)
    next?.focus()
    if (typeof caret === 'number' && next?.setSelectionRange) next.setSelectionRange(caret, caret)
  }
  if (preserveScroll) restoreScroll(hash, previousY)
  else restoreScroll(hash, 0)
}

app.addEventListener('input', (event) => applyFilter(event.target))
app.addEventListener('change', (event) => applyFilter(event.target))
app.addEventListener('click', async (event) => {
  if (event.target.closest?.('[data-back-top]')) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  if (event.target.closest?.('[data-refresh]')) { await refreshFacts(); return }
  if (event.target.closest?.('[data-repository-refresh]')) { await refreshRepository(); return }
  if (event.target.closest?.('[data-pr-refresh]')) { await refreshPrs(true); return }
  const button = event.target.closest?.('[data-copy]')
  if (!button) return
  const text = document.getElementById(button.dataset.copy)?.textContent ?? ''
  const status = app.querySelector('[data-copy-status]')
  try {
    await navigator.clipboard.writeText(text)
    if (status) status.textContent = 'Copied.'
  } catch {
    if (status) status.textContent = 'Copy failed; select the text and copy it.'
  }
})

function applyFilter(target) {
  const key = target?.dataset?.filter
  if (!key) return
  const [group, field] = key.split('.')
  if (!ui[group] || !(field in ui[group])) return
  ui[group][field] = target.value
  render({ preserveScroll: true })
}

window.addEventListener('hashchange', () => {
  saveScroll()
  render()
  refreshFacts()
})

window.addEventListener('scroll', saveScroll, { passive: true })

render()

// The agent window sits outside #app so route changes do not clear the conversation.
const agentHost = document.querySelector('#agent')
const agentPanel = agentHost ? mountAgentPanel(agentHost, { onArchitecture: async (command) => {
  window.location.hash = '#/architecture'
  await architecture.load(command === 'refresh')
}, onEntities: async (command) => {
  window.location.hash = '#/entities'
  await entities.load(command === 'refresh')
} }) : null

// A failed or stale request never grants start eligibility. Static hosts remain read-only.
let snapshotRequest = 0
async function refreshFacts() {
  const request = ++snapshotRequest
  const route = parseRoute(window.location.hash)
  const query = route.name === 'steps' && /^\d+\.\d+\.\d+$/.test(route.arg) ? `?step=${encodeURIComponent(route.arg)}` : ''
  try {
    const response = await fetch(`/api/pmo/snapshot${query}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error('unavailable')
    const live = await response.json()
    if (request !== snapshotRequest) return
    ctx.live = { ...ctx.live, ...live, facts: live.facts, stepId: live.stepId }
    ctx.snapshotError = ''
  } catch {
    if (request !== snapshotRequest) return
    ctx.live = null
    ctx.snapshotError = 'Refresh failed. Static plan only; reload after rebuilding to update it.'
  }
  // Redrawing would remount the diagram and reset its pan and zoom.
  if (!['architecture', 'entities'].includes(parseRoute(window.location.hash).name)) render({ preserveScroll: true })
}
refreshFacts()
setInterval(refreshFacts, 30000)
// Live facts are optional; the app is fully usable without them.
fetch('/data/live.json', { cache: 'no-store' })
  .then((response) => (response.ok ? response.json() : null))
  .then((live) => {
    if (live && typeof live === 'object') {
      ctx.live = { ...live, ...ctx.live }
      if (!ctx.index.pullRequests || Date.parse(live.pullRequests?.checkedAt) > Date.parse(ctx.index.pullRequests.checkedAt)) {
        ctx.plan = live.pullRequests?.approvedPlan ? resolvePlanRenames(live.pullRequests.approvedPlan, project.moduleRenames) : plan
        ctx.index = indexPlan(ctx.plan, { pullRequests: live.pullRequests })
      }
      render({ preserveScroll: true })
    }
  })
  .catch(() => {})

let prRefresh = null
async function refreshPrs(force = false) {
  if (prRefresh) return prRefresh
  prRefresh = (async () => {
    try {
      const response = await fetch('/api/pmo/prs', { method: force ? 'POST' : 'GET', ...(force ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}), cache: 'no-store' })
      if (!response.ok) throw Error('unavailable')
      const state = normalizedPrState((await response.json()).pullRequests)
      if (!state) throw Error('state')
      ctx.plan = state.approvedPlan ? resolvePlanRenames(state.approvedPlan, project.moduleRenames) : plan
      ctx.index = indexPlan(ctx.plan, { pullRequests: state })
      ctx.prMessage = state.ok ? 'PR tracking refreshed.' : state.error
    } catch { ctx.prMessage = 'Local PR sync unavailable. Run npm run pmo -- prs sync and rebuild/refresh the PMO.' }
    render({ preserveScroll: true })
  })()
  try { await prRefresh } finally { prRefresh = null }
}
refreshPrs()
// Re-evaluate freshness even on a static site; local PMO instances also discover newly opened PRs.
setInterval(() => { ctx.index.prNow = Date.now(); refreshPrs() }, 60_000)

const refreshRepository = createRepositoryRefresher({ ctx, fetcher: (...args) => fetch(...args), render })
refreshRepository()
setInterval(refreshRepository, 60_000)
