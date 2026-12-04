import { html, raw } from '@highered/shared-ui'
import { renderConnectionStatus } from './mobile-runtime.js'
import { mobileMessage } from './mobile-copy.js'
import { renderReadNotice } from './reads.js'

const label = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')
/** Escaped, bounded records; individual domains can replace this with their own presentation. */
export const renderApiRecord = (value, depth = 0) => {
  if (depth > 6) return html`<p>Open the owning record for further detail.</p>`
  if (value === null || value === undefined) return html`<span>Not provided</span>`
  if (Array.isArray(value)) return value.length ? html`<ul>${value.slice(0, 100).map((item) => html`<li>${renderApiRecord(item, depth + 1)}</li>`)}</ul>${value.length > 100 ? html`<p role="status">Showing 100 of ${value.length} items. This display is incomplete.</p>` : ''}` : html`<p>Nothing on file.</p>`
  if (typeof value === 'object') return html`<dl>${Object.entries(value).map(([key, item]) => html`<dt>${label(key)}</dt><dd>${renderApiRecord(item, depth + 1)}</dd>`)}</dl>`
  return html`<span>${String(value)}</span>`
}
const resourceView = (resource, result, state, config) => {
  if (!result && state.connection?.online === false) return html`<section class="card"><h2>${resource.label}</h2><p>${mobileMessage('offline', state.locale)}</p></section>`
  if (!result || !['loaded', 'partial'].includes(result.status)) return renderReadNotice({ label: resource.label }, result || { status: 'loading' }, resource.id)
  const custom = config.domain?.render?.(resource.id, result.data, state)
  return html`<section class="card" data-stale="${Boolean(result.stale)}"><h2>${resource.label}</h2>${result.stale ? html`<p role="status">${mobileMessage('stale', state.locale)}</p>` : ''}${result.status === 'partial' ? renderReadNotice({ label: resource.label }, result, resource.id) : ''}${custom ?? renderApiRecord(result.data?.data ?? result.data)}</section>`
}
export const renderApiApp = (state, meta) => {
  const config = meta.platform[state.role]
  const allowed = meta.roles.filter((role) => state.actor && meta.platform[role.id]?.roles?.some((id) => state.actor.roles.includes(id)))
  const ready = state.identity.status === 'loaded' && allowed.length
  const views = ready ? (meta.hostViews || []).filter((view) => view.audience.some((id) => state.actor.roles.includes(id))) : []
  const hostView = state.hostView && views.find((view) => view.id === state.hostView)
  const drawer = hostView && state.drawer && meta.drawers?.[state.drawer.topic]?.(state, state.drawer, meta)
  return html`<a class="skip" href="#main">Skip to content</a>
    <header class="topbar"><div class="brand">HigherEd</div><p>${state.actor?.id || 'Sign in to continue'}</p>
      ${allowed.length > 1 || views.length ? html`<label>Workspace <select id="role-select" data-change="role">${views.map((view) => html`<option value="view:${view.id}" ${hostView?.id === view.id ? raw('selected') : ''}>${view.label}</option>`)}${allowed.map((role) => html`<option value="${role.id}" ${!hostView && state.role === role.id ? raw('selected') : ''}>${role.label}</option>`)}</select></label>` : ''}
      <button class="btn" data-action="api-refresh">Refresh session and records</button>
    </header>
    ${renderConnectionStatus(state)}
    ${hostView ? html`<div class="layout layout--host ${drawer ? 'has-drawer' : ''}"><main id="main" tabindex="-1">${hostView.view(state, meta)}</main>
      ${drawer ? html`<aside class="drawer" aria-labelledby="drawer-title"><div class="row row--between"><h2 id="drawer-title">${drawer.title}</h2><button type="button" id="drawer-close" class="btn btn--quiet" data-action="close-drawer" aria-label="Close">Close</button></div>${drawer.body}</aside>` : ''}</div>` : html`
    <div class="layout"><nav class="rail" aria-label="Main">${ready ? meta.routes[state.role].map((route) => html`<button class="rail-item" data-action="navigate" data-route="${route.id}" ${route.id === state.route ? raw('aria-current="page"') : ''}>${route.label}</button>`) : ''}</nav>
    <main id="main" tabindex="-1">
      ${!ready ? html`${renderReadNotice({ label: 'your account' }, state.identity)}${state.connection?.online === false ? '' : html`<a class="btn" href="${meta.loginUrl}">Sign in with your college</a>`}` : html`
        ${config.readOnly ? html`<p>Read-only workspace. Evidence is supplied by the server.</p>` : html`<form class="intent" data-form="ask"><label for="intent-input">Ask your college</label><input id="intent-input" name="utterance" maxlength="280" /><button class="btn" type="submit">Ask</button></form>
        ${state.answer && !['loaded', 'partial'].includes(state.answer.status) ? renderReadNotice({ label: 'your request' }, state.answer) : ''}
        ${state.suggestion ? html`<section class="card"><h2>${state.suggestion.label}</h2><p>${state.suggestion.effect === 'read' ? 'Read the current record.' : 'Submit a request for the owning service to review. Approval and execution are separate.'}</p><button class="btn" data-action="api-submit" ${state.submission ? raw('disabled') : ''}>${state.suggestion.effect === 'read' ? 'Read record' : 'Submit request'}</button></section>` : ''}
        ${state.answer?.status === 'loaded' && !state.suggestion ? html`<p role="status">${state.answer.data?.clarify || 'No service was selected. Please describe the request more specifically.'}</p>` : ''}
        ${state.submission ? (['loaded', 'partial'].includes(state.submission.status) ? html`<section class="card"><h2>Server response</h2>${renderApiRecord(state.submission.data)}</section>` : renderReadNotice({ label: 'your submission' }, state.submission)) : ''}
        `}
        ${state.detail ? resourceView({ id: 'detail', label: 'Details' }, state.detail, state, config) : ''}
        ${(config.routes?.[state.route] || []).map((resource) => resourceView(resource, state.resources[resource.id], state, config))}
        ${!(config.routes?.[state.route]?.length) ? html`<p role="status">This screen is not yet connected to a service.</p>` : ''}
      `}
      ${state.flash ? html`<p role="status">${state.flash.text}</p>` : ''}
      <footer class="proto-foot"><p>Connected to the college platform. Permissions and changes are checked by the server.</p></footer>
    </main></div>`}`
}
