import { html, raw, createFormatters, toHtml } from '@highered/shared-ui'
import { renderCompactHeader, hasCompactHeader } from './compact-header.js'
import { renderThemeMenu, renderThemeControl, renderPreferenceControls } from './preferences.js'
import { shellMessage as t } from './shell-copy.js'
import { renderConnectionStatus } from './mobile-runtime.js'
import { mobileMessage } from './mobile-copy.js'
import { renderReadNotice } from './reads.js'
import { activeStateLabel, hostViewEntryText, renderStateLabel, roleEntryText } from './state-label.js'

const label = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')
/** Escaped, bounded records; individual domains can replace this with their own presentation. */
const AGENT_FAILURE = { AGENT_UNAVAILABLE: 'agentUnavailable', AGENT_OUTPUT_REFUSED: 'agentRefused', ROLE_REQUIRED: 'agentNotAllowed' }
/** The server agent's answer: the draft with why, what it read and how it was made, or what happened and that nothing was drafted. */
export const renderAgentResult = (state) => {
  const submission = state.submission, data = submission.data || {}, info = data.agent || {}
  if (!['loaded', 'partial'].includes(submission.status)) {
    const key = AGENT_FAILURE[submission.code] || 'agentFailed'
    return html`<section class="card" data-agent-result="not-drafted"><h2>${t(state, 'agentNotDraftedTitle')}</h2><p role="status">${t(state, key)}</p><p>${t(state, 'agentDeclinedNothing')}</p></section>`
  }
  const label = info.label ? html`<p data-agent-label>${info.mode === 'live' ? t(state, 'agentModeLive') : t(state, 'agentModeRecorded')}: ${info.label}</p>` : ''
  const trace = html`<section data-agent-trace><h3>${t(state, 'agentLabel')}</h3>${label}<p>${t(state, 'agentReads', { reads: (info.reads || []).join(', ') })}</p><p>${t(state, 'agentPrompt', { version: info.promptVersion ?? '', ms: info.durationMs ?? '' })}</p></section>`
  if (data.declined) return html`<section class="card" data-agent-result="declined"><h2>${t(state, 'agentDeclinedTitle')}</h2><p role="status">${data.reason ?? ''}</p><p>${t(state, 'agentDeclinedNothing')}</p>${trace}</section>`
  const proposal = data.proposal || {}
  return html`<section class="card" data-agent-result="drafted"><h2>${t(state, 'agentDraftTitle')}</h2><p>${t(state, 'agentDraftStatus', { status: proposal.status ?? '' })}</p>
    <h3>${t(state, 'agentRationale')}</h3><p data-agent-rationale>${state.submission.stored?.rationale ?? ''}</p>
    ${(state.submission.stored?.citations || []).length ? html`<h3>${t(state, 'agentCitations')}</h3><ul data-agent-citations>${state.submission.stored.citations.map((c) => html`<li>${c.label ?? c.ref}</li>`)}</ul>` : ''}${trace}</section>`
}

export const renderApiRecord = (value, depth = 0, preferences = {}) => {
  if (depth > 6) return html`<p>${t(preferences, 'furtherDetail')}</p>`
  if (value === null || value === undefined) return html`<span>${t(preferences, 'notProvided')}</span>`
  if (Array.isArray(value)) return value.length ? html`<ul>${value.slice(0, 100).map((item) => html`<li>${renderApiRecord(item, depth + 1, preferences)}</li>`)}</ul>${value.length > 100 ? html`<p role="status">${t(preferences, 'showing', { shown: toHtml(createFormatters(preferences).number(100)), total: toHtml(createFormatters(preferences).number(value.length)) })}</p>` : ''}` : html`<p>${t(preferences, 'emptyRecord')}</p>`
  if (typeof value === 'object') return html`<dl>${Object.entries(value).map(([key, item]) => html`<dt>${label(key)}</dt><dd>${renderApiRecord(item, depth + 1, preferences)}</dd>`)}</dl>`
  return html`<span>${String(value)}</span>`
}
const resourceView = (resource, result, state, config) => {
  if (result?.status === 'no-result' && !result.stale && config.domain?.renderEmpty) return html`<section class="card"><h2>${resource.label}</h2>${renderReadNotice({ label: resource.label }, result, resource.id, state.preferences)}${config.domain.renderEmpty(resource.id, result.data, state)}</section>`
  if (!result && state.connection?.online === false) return html`<section class="card"><h2>${resource.label}</h2><p>${mobileMessage('offline', state.locale)}</p></section>`
  if (!result || !['loaded', 'partial'].includes(result.status)) return renderReadNotice({ label: resource.label }, result || { status: 'loading' }, resource.id, state.preferences)
  const custom = config.domain?.render?.(resource.id, result.data, state)
  return html`<section class="card" data-stale="${String(Boolean(result.stale))}"><h2>${resource.label}</h2>${result.stale ? html`<p role="status">${mobileMessage('stale', state.preferences?.language || state.locale)}</p>` : ''}${result.status === 'partial' ? renderReadNotice({ label: resource.label }, result, resource.id, state.preferences) : ''}${custom ?? renderApiRecord(result.data?.data ?? result.data, 0, state.preferences)}</section>`
}
export const renderApiApp = (state, meta, tools = '') => {
  const config = meta.platform[state.role]
  const allowed = meta.roles.filter((role) => state.actor && meta.platform[role.id]?.roles?.some((id) => state.actor.roles.includes(id)))
  const ready = state.identity.status === 'loaded' && allowed.length
  const views = ready ? (meta.hostViews || []).filter((view) => view.audience.some((id) => state.actor.roles.includes(id))) : []
  const hostView = state.hostView && views.find((view) => view.id === state.hostView)
  const drawer = hostView && state.drawer && meta.drawers?.[state.drawer.topic]?.(state, state.drawer, meta)
  const compact = hasCompactHeader(state, meta)
  const requestBlocked = !ready ? t(state, state.actor ? 'read.denied.message' : 'signInContinue')
    : config.readOnly ? t(state, 'readOnly')
      : !state.connection.online ? mobileMessage('offline', state.preferences?.language || state.locale)
        : state.connection.needsRefresh ? mobileMessage('refreshNeeded', state.preferences?.language || state.locale)
          : state.connection.uncertain ? mobileMessage('uncertain', state.preferences?.language || state.locale)
            : state.busy ? mobileMessage('busy', state.preferences?.language || state.locale) : ''
  const navigation = html`<nav class="rail" aria-label="${t(state, 'main')}">${ready ? meta.routes[state.role].map(route => html`<button type="button" class="rail-item" data-action="navigate" data-route="${route.id}" ${route.id === state.route ? raw('aria-current="page"') : ''}>${route.label}</button>`) : ''}</nav>`
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
    ${compact ? renderCompactHeader(state, {
      stateLabel: activeStateLabel(state, meta, hostView), placeholder: t(state, 'askCollege'), homeRoute: meta.roles.find(role => role.id === state.role)?.landing, disabledReason: requestBlocked,
      menu: html`<p data-private>${state.actor?.id || t(state, 'signInContinue')}</p>
        ${allowed.length > 1 || views.length ? html`<label>${t(state, 'workspace')} <select id="role-select" data-change="role">${views.map((view) => html`<option value="view:${view.id}" ${hostView?.id === view.id ? raw('selected') : ''}>${hostViewEntryText(state, view)}</option>`)}${allowed.map((role) => html`<option value="${role.id}" ${!hostView && state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>` : ''}
        ${navigation}
        <button type="button" class="btn" data-action="api-refresh">${t(state, 'refresh')}</button>
        <div class="compact-menu-settings">${renderThemeControl(state)}${renderPreferenceControls(state)}</div>
        ${renderConnectionStatus(state)}${tools}`,
    }) : html`<header class="topbar"><div class="brand"><span>HigherEd</span>${renderStateLabel(state, activeStateLabel(state, meta, hostView))}</div><p>${state.actor?.id || t(state, 'signInContinue')}</p>
      ${allowed.length > 1 || views.length ? html`<label>${t(state, 'workspace')} <select id="role-select" data-change="role">${views.map((view) => html`<option value="view:${view.id}" ${hostView?.id === view.id ? raw('selected') : ''}>${hostViewEntryText(state, view)}</option>`)}${allowed.map((role) => html`<option value="${role.id}" ${!hostView && state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>` : ''}
      <button class="btn" data-action="api-refresh">${t(state, 'refresh')}</button>
      ${renderThemeMenu(state)}${renderPreferenceControls(state)}
    </header>`}
    ${compact ? '' : renderConnectionStatus(state)}
    ${hostView ? html`<div class="layout layout--host ${drawer ? 'has-drawer' : ''}"><main id="main" tabindex="-1">${hostView.view(state, meta)}</main>
      ${drawer ? html`<aside class="drawer" aria-labelledby="drawer-title"><div class="row row--between"><h2 id="drawer-title">${drawer.title}</h2><button type="button" id="drawer-close" class="btn btn--quiet" data-action="close-drawer" aria-label="${t(state, 'close')}">${t(state, 'close')}</button></div>${drawer.body}</aside>` : ''}</div>` : html`
    <div class="layout ${compact ? 'layout--compact' : ''}">${compact ? '' : navigation}
    <main id="main" tabindex="-1">
      ${!ready ? html`${renderReadNotice({ label: toHtml(t(state, 'yourAccount')) }, state.identity, '', state.preferences)}${state.connection?.online === false ? '' : html`<a class="btn" href="${meta.loginUrl}">${t(state, 'signIn')}</a>`}` : html`
        ${config.readOnly ? html`<p>${t(state, 'readOnly')}</p>` : html`${compact ? '' : html`<form class="intent" data-form="ask"><label for="intent-input">${t(state, 'askCollege')}</label><input id="intent-input" name="utterance" maxlength="280" /><button class="btn" type="submit">${t(state, 'ask')}</button></form>`}
        ${state.answer && !['loaded', 'partial'].includes(state.answer.status) ? renderReadNotice({ label: toHtml(t(state, 'yourRequest')) }, state.answer, '', state.preferences) : ''}
        ${state.suggestion ? html`<section class="card"><h2>${state.suggestion.label}</h2><p>${state.suggestion.effect === 'read' ? t(state, 'readCurrent') : t(state, 'submitExplanation')}</p><button class="btn" data-action="api-submit" ${state.submission ? raw('disabled') : ''}>${state.suggestion.effect === 'read' ? t(state, 'readRecord') : t(state, 'submitRequest')}</button></section>` : ''}
        ${state.answer?.status === 'loaded' && !state.suggestion ? html`<p role="status">${state.answer.data?.clarify || t(state, 'noService')}</p>` : ''}
        ${state.submission?.agent && state.submission.status !== 'loading' && state.submission.status !== 'session-expired' ? renderAgentResult(state) : ''}
        ${state.submission && !(state.submission.agent && state.submission.status !== 'loading' && state.submission.status !== 'session-expired') ? (['loaded', 'partial'].includes(state.submission.status) ? html`<section class="card"><h2>${t(state, 'serverResponse')}</h2>${renderApiRecord(state.submission.data, 0, state.preferences)}</section>` : renderReadNotice({ label: toHtml(t(state, 'yourSubmission')) }, state.submission, '', state.preferences)) : ''}
        `}
        ${state.detail ? resourceView({ id: 'detail', label: toHtml(t(state, 'details')) }, state.detail, state, config) : ''}
        ${(config.routes?.[state.route] || []).map((resource) => resourceView(resource, state.resources[resource.id], state, config))}
        ${!(config.routes?.[state.route]?.length) ? html`<p role="status">${t(state, 'notConnected')}</p>` : ''}
      `}
      ${state.flash ? html`<p role="status">${state.flash.text}</p>` : ''}
      <footer class="proto-foot"><p>${t(state, 'connectedFooter')}</p></footer>
    </main></div>`}`
}
