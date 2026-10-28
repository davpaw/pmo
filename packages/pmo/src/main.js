/**
 * HigherEd PMO: a read-only view of the plan, the module catalog, the
 * guardrails and the agent brief for every step. Data files are bundled;
 * live git facts are optional (public/data/live.json, generated locally).
 */

import './style.css'
import { html, toHtml } from '@highered/shared-ui'
import plan from '../data/plan.json'
import catalog from '../data/catalog.generated.json'
import guardrails from '../data/guardrails.json'
import project from '../data/project.json'
import { snapshotState } from './snapshot.js'
import { indexPlan } from './plan.js'
import { DEFAULT_UI, NAV, pageTitle, parseRoute, renderRoute } from './views.js'
import { mountAgentPanel } from './agent-panel.js'

const app = document.querySelector('#app')
const ui = DEFAULT_UI()
const ctx = { plan, index: indexPlan(plan), catalog, guardrails, project, live: null, hostname: window.location.hostname }

const frame = (route) => html`<div class="shell">
  <header class="topbar"><h1>HigherEd program management</h1>
    <span class="sub">Bundled plan dated ${plan.updated}. ${snapshotState(ctx.live, plan, Date.now(), catalog).detail} ${ctx.snapshotError ?? ''}</span><button type="button" class="button" data-refresh>Refresh facts</button></header>
  <nav class="nav" aria-label="Sections">${NAV.map(([key, label]) => html`<a href="#/${key}" ${route.name === key ? html`aria-current="page"` : ''}>${label}</a>`)}</nav>
  <main><h2 class="visually-hidden">${pageTitle(route)}</h2>${renderRoute(route, ctx, ui)}</main>
</div>`

const render = () => {
  const active = document.activeElement
  const focusKey = active?.dataset?.filter
  const caret = active?.selectionStart
  const route = parseRoute(window.location.hash)
  app.innerHTML = toHtml(frame(route))
  document.title = `${pageTitle(route)} - HigherEd PMO`
  if (focusKey) {
    const next = app.querySelector(`[data-filter="${focusKey}"]`)
    next?.focus()
    if (typeof caret === 'number' && next?.setSelectionRange) next.setSelectionRange(caret, caret)
  }
}

app.addEventListener('input', (event) => applyFilter(event.target))
app.addEventListener('change', (event) => applyFilter(event.target))
app.addEventListener('click', async (event) => {
  if (event.target.closest?.('[data-refresh]')) { await refreshFacts(); return }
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
  render()
}

window.addEventListener('hashchange', () => {
  render()
  refreshFacts()
  window.scrollTo(0, 0)
})

render()

// The agent window sits outside #app so route changes do not clear the conversation.
const agentHost = document.querySelector('#agent')
if (agentHost) mountAgentPanel(agentHost)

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
    ctx.live = live
    ctx.snapshotError = ''
  } catch {
    if (request !== snapshotRequest) return
    ctx.live = null
    ctx.snapshotError = 'Refresh failed. Static plan only; reload after rebuilding to update it.'
  }
  render()
}
refreshFacts()
setInterval(refreshFacts, 30000)
