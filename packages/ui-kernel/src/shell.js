import { renderApiApp } from './api-view.js'
import { THEME_OPTIONS } from '@highered/shared-personalization'
import { html, raw, themeMenu, toHtml } from '@highered/shared-ui'
import { renderSessionBanner } from './reads.js'

const roleOf = (state, meta) => meta.roles.find((role) => role.id === state.role) || meta.roles[0]

const renderTopbar = (state, meta) => html`<header class="topbar">
  <div class="brand"><span class="brand-mark" aria-hidden="true">H</span><span>HigherEd <small>Pilot</small></span></div>
  <form class="intent" data-form="ask" role="search">
    <label class="sr-only" for="intent-input">Ask or tell me anything</label>
    <input id="intent-input" name="utterance" type="text" maxlength="280" autocomplete="off"
      placeholder="${meta.placeholders[state.role]}" />
    <button type="submit" class="btn btn--primary">Ask</button>
  </form>
  <ul class="channels" aria-label="Channels" title="SMS and voice give the same answers. Approving there needs a one-time code.">
    <li class="channel is-active">Web</li><li class="channel">SMS</li><li class="channel">Voice</li>
  </ul>
  ${meta.roles.length > 1 || meta.hostViews.length ? html`<div class="role-switch">
    <label for="role-select">View as</label>
    <select id="role-select" data-change="role">
      ${meta.hostViews.map((view) => html`<option value="view:${view.id}" ${state.hostView === view.id ? raw('selected') : ''}>${view.label}</option>`)}
      ${meta.roles.map((role) => html`<option value="${role.id}" ${!state.hostView && state.role === role.id ? raw('selected') : ''}>${role.label}</option>`)}
    </select>
  </div>` : html`<p class="role-switch"><strong>${roleOf(state, meta).label}</strong></p>`}
  ${themeMenu({ options: THEME_OPTIONS, current: state.theme })}
</header>`

const renderBanner = (state, meta) => {
  if (state.platform.mode !== 'degraded') return ''
  const canRecover = meta.grants[state.role].includes('platform.recover')
  const landing = roleOf(state, meta).landing
  return html`<div class="banner" role="alert">
    <p><strong>Changes are paused.</strong> The audit record failed its integrity check. You can still read, and turn permissions off.</p>
    ${canRecover ? html`<button type="button" class="btn" data-action="navigate" data-route="${landing}">Open ${roleOf(state, meta).label}</button>` : html`<span class="muted">Operations has been alerted.</span>`}
  </div>`
}

const renderRail = (state, meta) => {
  const role = roleOf(state, meta)
  return html`<nav class="rail" aria-label="Main">
    <p class="rail-who">${role.person}<small>${role.title}</small></p>
    ${meta.routes[state.role].map((item) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${item.id}"
      ${state.route === item.id ? raw('aria-current="page"') : ''}><span aria-hidden="true">${item.icon}</span>${item.label}</button>`)}
  </nav>`
}

const renderAnswer = (state, meta) => {
  const answer = state.answer
  if (!answer) return ''
  const extras = meta.answerExtras[state.role]?.(state, answer) || ''
  if (answer.kind === 'blocked') {
    const error = meta.errors[answer.code] || meta.errors.POLICY_DENIED
    return html`<section class="card answer answer--blocked" role="alert" aria-label="Answer blocked">
      <p class="eyebrow">You asked: “${answer.utterance}”</p>
      <h2>${error.title}</h2>
      <p>${error.message}</p>
      <p class="muted">${error.action}</p>
      <div class="row">
        ${extras}
        <button type="button" class="btn" data-action="dismiss-answer">Dismiss</button>
      </div>
    </section>`
  }
  return html`<section class="card answer" role="region" aria-label="Answer">
    <p class="eyebrow">You asked: “${answer.utterance}”</p>
    <h2>${answer.title}</h2>
    ${(answer.lines || []).map((line) => html`<p>${line}</p>`)}
    ${answer.note && html`<p class="muted">${answer.note}</p>`}
    <div class="row">
      ${answer.action?.route && html`<button type="button" class="btn btn--primary" data-action="navigate" data-route="${answer.action.route}">${answer.action.label}</button>`}
      ${answer.action?.ask && html`<button type="button" class="btn btn--primary" data-action="ask-preset" data-text="${answer.action.ask}">${answer.action.label}</button>`}
      ${extras}
      <button type="button" class="btn btn--quiet" data-action="dismiss-answer">Dismiss</button>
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
    <div class="row row--between"><h2 id="drawer-title">${title}</h2><button type="button" id="drawer-close" class="btn btn--quiet" data-action="close-drawer" aria-label="Close">Close</button></div>
    ${body}
  </aside>`
}

const renderFooter = (state, meta) => html`<footer class="proto-foot">
  <p><strong>Prototype.</strong> Fixture data, no network. Nothing here changes a real record.</p>
  <div class="row">
    <button type="button" class="btn btn--quiet" data-action="reset">Reset demo</button>
  </div>
  ${meta.tour.length > 0 && html`<details class="tour"><summary>Demo path</summary><ol>${meta.tour.map((line) => html`<li>${line}</li>`)}</ol></details>`}
</footer>`

/** A host view: the same top bar, no role rail, the view across the full width. */
const renderHostView = (state, meta, hostView) => html`<a class="skip" href="#main">Skip to content</a>
${renderTopbar(state, meta)}
${renderBanner(state, meta)}
<div class="layout layout--host ${state.drawer ? 'has-drawer' : ''}">
  <main id="main" tabindex="-1">${hostView.view(state, meta)}${renderFooter(state, meta)}</main>
  ${renderDrawer(state, meta)}
</div>
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${state.flash.text}</p>`}</div>`

/** Renders the whole app for the current role from what the loaded modules declare. */
export const renderApp = (state, meta) => {
  if (state.remote) return renderApiApp(state, meta)
  const hostView = state.hostView && meta.hostViews.find((view) => view.id === state.hostView)
  if (hostView) return renderHostView(state, meta, hostView)
  const routes = meta.routes[state.role]
  const view = meta.views[state.role][routes.some((item) => item.id === state.route) ? state.route : roleOf(state, meta).landing]
  return html`<a class="skip" href="#main">Skip to content</a>
${renderTopbar(state, meta)}
${renderBanner(state, meta)}
${renderSessionBanner(state, meta)}
<div class="layout ${state.drawer ? 'has-drawer' : ''}">
  ${renderRail(state, meta)}
  <main id="main" tabindex="-1">${renderAnswer(state, meta)}${view(state, meta)}${renderFooter(state, meta)}</main>
  ${renderDrawer(state, meta)}
</div>
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${state.flash.text}</p>`}</div>`
}

export const renderAppHtml = (state, meta) => toHtml(renderApp(state, meta))
