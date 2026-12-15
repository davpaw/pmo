import { renderKeyChallenge } from './key-challenge.js'
import { renderApiApp } from './api-view.js'
import { renderCompactHeader, hasCompactHeader, hasRailHeader } from './compact-header.js'
import { renderDisplayMenu, renderDisplayControls } from './preferences.js'
import { shellMessage as t, shellError, shellFlash, sourceText } from './shell-copy.js'
import { askBox, demoBar, html, raw, railLayout, toHtml } from '@highered/shared-ui'
import { renderSessionBanner } from './reads.js'
import { routeLabelText } from './route-label.js'
import { activeStateLabel, hostViewEntryText, renderStateLabel, roleEntryText } from './state-label.js'

const roleOf = (state, meta) => meta.roles.find((role) => role.id === state.role) || meta.roles[0]
const renderUatBadge = (state) => {
  if (!state.runtime?.uatMode) return ''
  const uatId = state.runtime.uatId || 'unknown'
  return html`<button type="button" class="runtime-badge" data-action="copy-runtime-id" data-text="${uatId}" title="${t(state, 'copyUatCode')}" aria-label="${t(state, 'copyUatCode')}">UAT ${uatId}</button>`
}
const allowsViewAs = (state, meta) => {
  const mode = String(meta.mode || '').trim().toLowerCase()
  if (['demo', 'design', 'debug', 'uat'].includes(mode)) return true
  return Boolean(state.runtime?.debugMode || state.runtime?.uatMode)
}
const shouldShowViewAs = (state, meta) => (meta.roles.length > 1 || meta.hostViews.length) && allowsViewAs(state, meta)

const renderTopbar = (state, meta, tools = '', hostView = null, compact = hasCompactHeader(state, meta)) => !meta.roles.length ? html`<header class="topbar">
  <div class="brand"><span class="brand-mark" aria-hidden="true">H</span><span>${hostView.label}</span>${renderStateLabel(state, activeStateLabel(state, meta, hostView))}</div>
  ${renderDisplayMenu(state)}
</header>` : compact ? renderCompactHeader(state, {
  stateLabel: activeStateLabel(state, meta, hostView),
  placeholder: t(state, 'askPlaceholder'), homeRoute: roleOf(state, meta).landing,
  menu: html`${renderRail(state, meta)}
    ${shouldShowViewAs(state, meta) ? html`<label for="role-select">${t(state, 'viewAs')}<select id="role-select" data-change="role">${meta.hostViews.map(view => html`<option value="view:${view.id}">${hostViewEntryText(state, view)}</option>`)}${meta.roles.map(role => html`<option value="${role.id}" ${state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>` : ''}
    <div class="compact-menu-settings">${renderDisplayControls(state)}</div>
    <section aria-label="${t(state, 'channels')}" title="${t(state, 'channelHint')}"><ul class="channels"><li class="channel is-active">${t(state, 'web')}</li><li class="channel">${t(state, 'sms')}</li><li class="channel">${t(state, 'voice')}</li></ul></section>
    ${tools}`,
}) : html`<header class="topbar">
  <div class="brand"><span class="brand-mark" aria-hidden="true">H</span><span>HigherEd</span>${renderStateLabel(state, activeStateLabel(state, meta, hostView))}</div>
  <form class="intent" data-form="ask" role="search">
    <label class="sr-only" for="intent-input">${t(state, 'askLabel')}</label>
    <input id="intent-input" name="utterance" type="text" maxlength="280" autocomplete="off"
      placeholder="${meta.placeholders[state.role] === sourceText('askPlaceholder') ? t(state, 'askPlaceholder') : meta.placeholders[state.role]}" />
    <button type="submit" class="btn btn--primary">${t(state, 'ask')}</button>
  </form>
  <ul class="channels" aria-label="${t(state, 'channels')}" title="${t(state, 'channelHint')}">
    <li class="channel is-active">${t(state, 'web')}</li><li class="channel">${t(state, 'sms')}</li><li class="channel">${t(state, 'voice')}</li>
  </ul>
  ${shouldShowViewAs(state, meta) ? html`<div class="role-switch">
    <label for="role-select">${t(state, 'viewAs')}</label>
    <select id="role-select" data-change="role">
      ${meta.hostViews.map((view) => html`<option value="view:${view.id}" ${state.hostView === view.id ? raw('selected') : ''}>${hostViewEntryText(state, view)}</option>`)}
      ${meta.roles.map((role) => html`<option value="${role.id}" ${!state.hostView && state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}
    </select>
  </div>` : html`<p class="role-switch"><strong>${roleOf(state, meta).label}</strong></p>`}
  ${renderDisplayMenu(state)}
</header>`

const renderBanner = (state, meta) => {
  if (state.platform.mode !== 'degraded') return ''
  const canRecover = meta.grants[state.role].includes('platform.recover')
  const landing = roleOf(state, meta).landing
  return html`<div class="banner" role="alert">
    <p><strong>${t(state, 'pausedTitle')}</strong> ${t(state, 'pausedMessage')}</p>
    ${canRecover ? html`<button type="button" class="btn" data-action="navigate" data-route="${landing}">${t(state, 'openRole', { role: roleOf(state, meta).label })}</button>` : html`<span class="muted">${t(state, 'operationsAlerted')}</span>`}
  </div>`
}

const renderRail = (state, meta) => {
  const role = roleOf(state, meta)
  return html`<nav class="rail" aria-label="${t(state, 'main')}">
    <p class="rail-who">${role.person}<small>${role.title}</small></p>
    ${meta.routes[state.role].map((item) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${item.id}"
      ${state.route === item.id ? raw('aria-current="page"') : ''}><span aria-hidden="true">${item.icon}</span>${routeLabelText(item.label, state)}</button>`)}
  </nav>`
}

const renderAnswer = (state, meta) => {
  const answer = state.answer
  if (!answer) return ''
  const extras = meta.answerExtras[state.role]?.(state, answer) || ''
  if (answer.kind === 'blocked') {
    const error = shellError(state, meta.errors[answer.code] ? answer.code : 'POLICY_DENIED', meta.errors[answer.code] || meta.errors.POLICY_DENIED)
    return html`<section class="card answer answer--blocked" role="alert" aria-label="${t(state, 'answerBlocked')}">
      <p class="eyebrow">${t(state, 'youAsked', { utterance: answer.utterance })}</p>
      <h2>${error.title}</h2>
      <p>${error.message}</p>
      <p class="muted">${error.action}</p>
      <div class="row">
        ${extras}
        <button type="button" class="btn" data-action="dismiss-answer">${t(state, 'dismiss')}</button>
      </div>
    </section>`
  }
  return html`<section class="card answer" role="region" aria-label="${t(state, 'answer')}">
    <p class="eyebrow">${t(state, 'youAsked', { utterance: answer.utterance })}</p>
    <h2>${answer.title}</h2>
    ${(answer.lines || []).map((line) => html`<p>${line}</p>`)}
    ${answer.note && html`<p class="muted">${answer.note}</p>`}
    <div class="row">
      ${answer.action?.route && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="${answer.action.route}">${answer.action.label}</button>`}
      ${answer.action?.ask && html`<button type="button" class="btn btn--primary" data-action="ask-preset" data-text="${answer.action.ask}">${answer.action.label}</button>`}
      ${extras}
      <button type="button" class="btn btn--quiet" data-action="dismiss-answer">${t(state, 'dismiss')}</button>
    </div>
  </section>`
}

const renderDrawer = (state, meta) => {
  if (!state.drawer) return ''
  const build = meta.drawers[state.drawer.topic]
  if (!build) return ''
  const { title, body } = build(state, state.drawer, meta)
  return html`<div class="scrim" data-action="close-drawer"></div>
  <aside class="drawer" aria-labelledby="drawer-title">
    <div class="row row--between"><h2 id="drawer-title">${title}</h2><button type="button" id="drawer-close" class="btn btn--quiet" data-action="close-drawer" aria-label="${t(state, 'close')}">${t(state, 'close')}</button></div>
    ${body}
  </aside>`
}

const renderFooter = (state, meta) => html`<footer class="proto-foot">
  <p><strong>${t(state, 'prototype')}</strong> ${t(state, 'fixtureNotice')}</p>
  <div class="row">
    <button type="button" class="btn btn--quiet" data-action="reset">${t(state, 'resetDemo')}</button>
  </div>
  ${meta.tour.length > 0 && html`<details class="tour"><summary>${t(state, 'demoPath')}</summary><ol>${meta.tour.map((line) => html`<li>${line}</li>`)}</ol></details>`}
</footer>`

/** A host view: the same top bar, no role rail, the view across the full width. */
const renderHostView = (state, meta, hostView) => html`<a class="skip" href="#main">${t(state, 'skip')}</a>
${renderTopbar(state, meta, '', hostView)}
${renderBanner(state, meta)}
<div class="layout layout--host ${state.drawer ? 'has-drawer' : ''}">
  <main id="main" tabindex="-1">${hostView.view(state, meta)}${renderFooter(state, meta)}</main>
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`

/** Renders the whole app for the current role from what the loaded modules declare. */
export const renderApp = (state, meta, tools = '') => {
  if (state.atlasChallenge) return renderKeyChallenge(state)
  if (state.remote) return renderApiApp(state, meta, tools)
  const hostView = state.hostView && meta.hostViews.find((view) => view.id === state.hostView)
  if (hostView) return renderHostView(state, meta, hostView)
  if (hasRailHeader(state, meta)) return renderRailApp(state, meta, tools)
  const routes = meta.routes[state.role]
  const view = meta.views[state.role][routes.some((item) => item.id === state.route) ? state.route : roleOf(state, meta).landing]
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
${renderTopbar(state, meta, tools)}
${renderBanner(state, meta)}
${renderSessionBanner(state, meta)}
<div class="layout ${hasCompactHeader(state, meta) ? 'layout--compact' : ''} ${state.drawer ? 'has-drawer' : ''}">
  ${hasCompactHeader(state, meta) ? '' : renderRail(state, meta)}
  <main id="main" tabindex="-1">${renderAnswer(state, meta)}${view(state, meta)}${renderFooter(state, meta)}</main>
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`
}

/** The view-as choice for the demo bar; the same options as the compact menu, under its own id so both can be in the page. */
const renderRailViewAs = (state, meta) => html`<label for="rail-role-select">${t(state, 'viewAs')} <select id="rail-role-select" data-change="role">${meta.hostViews.map(view => html`<option value="view:${view.id}">${hostViewEntryText(state, view)}</option>`)}${meta.roles.map(role => html`<option value="${role.id}" ${state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>`

/**
 * The rail layout (8.2.5, headerLayout 'rail'). At 768px and wider: demo bar, then a rail (who, ask box, routes) beside the view.
 * Below 768px: the compact header. Both are in the page and style.css shows one, so a resize needs no re-render; the ids differ.
 */
const renderRailApp = (state, meta, tools) => {
  const role = roleOf(state, meta)
  const view = meta.views[state.role][meta.routes[state.role].some(item => item.id === state.route) ? state.route : role.landing]
  const stateLabel = activeStateLabel(state, meta, null)
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
<div class="rail-narrow">${renderTopbar(state, meta, tools, null, true)}</div>
<div class="rail-wide-bar">${demoBar({ label: t(state, 'prototype'), controls: shouldShowViewAs(state, meta) ? [renderRailViewAs(state, meta)] : [], note: stateLabel ? renderStateLabel(state, stateLabel) : '' })}</div>
${renderBanner(state, meta)}
${renderSessionBanner(state, meta)}
<div class="layout-rail ${state.drawer ? 'has-drawer' : ''}">
  ${railLayout({
    railLabel: t(state, 'main'),
    rail: html`<p class="rail-who">${role.person}<small>${role.title}</small></p>
      ${askBox({ id: 'rail-ask-input', label: t(state, 'askLabel'), placeholder: t(state, 'askPlaceholder'), submitLabel: t(state, 'ask') })}
      ${renderRail(state, meta)}`,
    main: html`${renderAnswer(state, meta)}${view(state, meta)}${renderFooter(state, meta)}`,
  })}
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`
}

export const renderAppHtml = (state, meta) => toHtml(renderApp(state, meta))
