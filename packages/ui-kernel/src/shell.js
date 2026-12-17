import { renderKeyChallenge } from './key-challenge.js'
import { renderApiApp } from './api-view.js'
import { renderCompactHeader, hasMobileShell } from './compact-header.js'
import { renderDisplayMenu, renderDisplayControls, renderRailPreferences } from './preferences.js'
import { renderPreferencesLink, renderPreferencesPage } from './theme-page.js'
import { renderBrandBar, renderPortalCard, renderPersonCard } from './rail-shell.js'
import { shellMessage as t, shellError, shellFlash, sourceText } from './shell-copy.js'
import { button, demoBar, html, mobileShell, raw, railLayout, summaryCard, toHtml } from '@highered/shared-ui'
import { mobileCards } from './mobile-cards.js'
import { renderBoxes } from './boxes.js'
import { renderAskFirst, renderKernelAnswer, kernelAnswerKind, leadSuggestions, ASK_INPUT_ID as ASK_INPUT_ID_, ASK_ANSWER_ID } from './ask-first.js'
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
/** The session scenario tools are for prototype and demonstration hosts only (8.2.17): never in a platform (real-data) session, whatever the debug or UAT switches say. */
const isDemoSession = (meta) => ['demo', 'design'].includes(String(meta.mode || '').trim().toLowerCase())
const shouldShowViewAs = (state, meta) => (meta.roles.length > 1 || meta.hostViews.length) && allowsViewAs(state, meta)

const ASK_INPUT_ID = ASK_INPUT_ID_
/** The module's own placeholder when it declares one; otherwise the kernel's. */
const askPlaceholder = (state, meta) => meta.placeholders[state.role] === sourceText('askPlaceholder') ? t(state, 'asks.placeholder') : meta.placeholders[state.role]

const renderTopbar = (state, meta, tools = '', hostView = null, compact = false) => !meta.roles.length ? html`<header class="topbar">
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
    ${button({ label: t(state, 'ask'), kind: 'primary', type: 'submit' })}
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
    ${canRecover ? html`${button({ label: t(state, 'openRole', { role: roleOf(state, meta).label }), data: { action: 'navigate', route: landing } })}` : html`<span class="muted">${t(state, 'operationsAlerted')}</span>`}
  </div>`
}

const renderRail = (state, meta, { who = true, preferencesOpen = false, cid = 'compact-navigation' } = {}) => {
  const role = roleOf(state, meta)
  return html`<nav class="rail" data-container="${cid}" aria-label="${t(state, 'main')}">
    ${who ? html`<p class="rail-who">${role.person}<small>${role.title}</small></p>` : ''}
    ${meta.routes[state.role].map((item) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${item.id}"
      ${state.route === item.id && !preferencesOpen ? raw('aria-current="page"') : ''}><span aria-hidden="true">${item.icon}</span>${routeLabelText(item.label, state)}</button>`)}
  </nav>`
}

/** Which mobile card an answer was asked about, when the ask came from one (8.2.8). */
const renderAbout = (state, meta, answer) => {
  const card = answer.about && mobileCards(state, meta).cards.find((item) => item.id === answer.about.card)
  return card ? html`<p class="muted mobile-about">${t(state, 'mobile.about', { card: card.title })}</p>` : ''
}

const renderAnswer = (state, meta) => {
  const answer = state.answer
  if (!answer) return ''
  if (kernelAnswerKind(answer)) return renderKernelAnswer(state, meta, answer)
  const extras = meta.answerExtras[state.role]?.(state, answer) || ''
  if (answer.kind === 'blocked') {
    const error = shellError(state, meta.errors[answer.code] ? answer.code : 'POLICY_DENIED', meta.errors[answer.code] || meta.errors.POLICY_DENIED)
    return html`<section class="card answer answer--blocked" id="${ASK_ANSWER_ID}" tabindex="-1" data-container="answer" role="alert" aria-label="${t(state, 'answerBlocked')}">
      <p class="eyebrow">${t(state, 'youAsked', { utterance: answer.utterance })}</p>
      ${renderAbout(state, meta, answer)}
      <h2>${error.title}</h2>
      <p>${error.message}</p>
      <p class="muted">${error.action}</p>
      <div class="row">
        ${extras}
        ${button({ label: t(state, 'dismiss'), data: { action: 'dismiss-answer' } })}
      </div>
    </section>`
  }
  return html`<section class="card answer" id="${ASK_ANSWER_ID}" tabindex="-1" data-container="answer" role="region" aria-label="${t(state, 'answer')}">
    <p class="eyebrow">${t(state, 'youAsked', { utterance: answer.utterance })}</p>
    ${renderAbout(state, meta, answer)}
    <h2>${answer.title}</h2>
    ${(answer.lines || []).map((line) => html`<p>${line}</p>`)}
    ${answer.note && html`<p class="muted">${answer.note}</p>`}
    <div class="row">
      ${answer.action?.route && button({ label: answer.action.label, kind: 'primary', data: { action: 'navigate', route: answer.action.route } })}
      ${answer.action?.ask && button({ label: answer.action.label, kind: 'primary', data: { action: 'ask-preset', text: answer.action.ask } })}
      ${extras}
      ${button({ label: t(state, 'dismiss'), data: { action: 'dismiss-answer' } })}
    </div>
  </section>`
}

const renderDrawer = (state, meta) => {
  if (!state.drawer) return ''
  const build = meta.drawers[state.drawer.topic]
  if (!build) return ''
  const { title, body } = build(state, state.drawer, meta)
  return html`<div class="scrim" data-action="close-drawer"></div>
  <aside class="drawer" data-container="drawer" aria-labelledby="drawer-title">
    <div class="row row--between"><h2 id="drawer-title">${title}</h2>${button({ label: t(state, 'close'), kind: 'quiet', data: { action: 'close-drawer' }, attributes: { id: 'drawer-close', 'aria-label': t(state, 'close') } })}</div>
    ${body}
  </aside>`
}

const renderFooter = (state, meta) => html`<footer class="proto-foot" data-container="prototype-footer">
  <p><strong>${t(state, 'prototype')}</strong> ${t(state, 'fixtureNotice')}</p>
  <div class="row">
    ${button({ label: t(state, 'resetDemo'), data: { action: 'reset' } })}
  </div>
  ${meta.tour.length > 0 && html`<details class="tour"><summary>${t(state, 'demoPath')}</summary><ol>${meta.tour.map((line) => html`<li>${line}</li>`)}</ol></details>`}
</footer>`

/**
 * A host view (8.2.16): the same brand bar and left rail as the role screens, with the view across the main column. The rail has
 * no role navigation, ask box or person here: it holds the institution card, the view's name, the session tools and the display
 * choices. Below 768px the compact top bar stays, as it was.
 */
const renderHostView = (state, meta, hostView, options = {}) => html`<a class="skip" href="#main">${t(state, 'skip')}</a>
<div class="rail-narrow">${renderTopbar(state, meta, '', hostView)}</div>
${renderBrandBar(state)}
${renderBanner(state, meta)}
<div class="layout-rail layout--host-rail ${state.drawer ? 'has-drawer' : ''}">
  ${railLayout({
    railLabel: t(state, 'main'),
    rail: html`${renderPortalCard(state)}${renderPersonCard(hostView.label, '')}${renderPreferencesLink(state, { open: options.preferences?.open })}${renderSessionTools(state, meta, hostView)}${renderRailPreferences(state)}`,
    main: options.preferences?.open ? renderPreferencesPage(state, options.preferences.view) : html`${hostView.view(state, meta)}${renderFooter(state, meta)}`,
  })}
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`

/** Renders the whole app for the current role from what the loaded modules declare. */
export const renderApp = (state, meta, tools = '', options = {}) => {
  if (state.atlasChallenge) return renderKeyChallenge(state)
  if (state.remote) return renderApiApp(state, meta, tools, options)
  const hostView = state.hostView && meta.hostViews.find((view) => view.id === state.hostView)
  if (hostView) return renderHostView(state, meta, hostView, options)
  if (options.narrow && hasMobileShell(state, meta) && !options.preferences?.open) return renderMobileHome(state, meta, tools, options)
  return renderRailApp(state, meta, tools, options)
}

/**
 * The mobile shell (8.2.8), for a module that declares mobile cards, below 768px, on its landing screen: header with a hamburger,
 * the AI section first (ask box, suggested questions), then at most 5 summary cards. Nothing else is on the home screen; the
 * navigation, display choices, view-as and the prototype notice are behind the hamburger. Every card can be asked about and
 * carries its context to the ask action; the assistant proposes, the person decides (G-037). `options.narrow` comes from the
 * host's width query, so the two layouts are never in the page together and no id repeats.
 */
const renderMobileHome = (state, meta, tools, { menuOpen = false } = {}) => {
  const role = roleOf(state, meta)
  const { cards, withheld } = mobileCards(state, meta)
  const stateLabel = activeStateLabel(state, meta, null)
  const placeholder = meta.placeholders[state.role] === sourceText('askPlaceholder') ? t(state, 'askPlaceholder') : meta.placeholders[state.role]
  const menu = html`<div class="rail"><p class="rail-who">${role.person}<small>${role.title}</small></p>
    ${meta.routes[state.role].map((item) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${item.id}" ${state.route === item.id ? raw('aria-current="page"') : ''}><span aria-hidden="true">${item.icon}</span>${routeLabelText(item.label, state)}</button>`)}</div>
    ${shouldShowViewAs(state, meta) ? html`<label for="role-select">${t(state, 'viewAs')}<select id="role-select" data-change="role">${meta.hostViews.map(view => html`<option value="view:${view.id}">${hostViewEntryText(state, view)}</option>`)}${meta.roles.map(item => html`<option value="${item.id}" ${state.role === item.id ? raw('selected') : ''}>${roleEntryText(state, meta, item)}</option>`)}</select></label>` : ''}
    <div class="compact-menu-settings">${renderDisplayControls(state)}</div>
    ${renderFooter(state, meta)}`
  const stack = cards.map((card) => html`<div class="mobile-card" data-card-module="${card.context.module}" data-card-role="${card.context.role}" data-card-id="${card.context.card}" data-card-route="${card.context.route}">${summaryCard({
    id: `mobile-card-${card.id}`, title: card.title, value: card.summary, headingLevel: 2,
    open: { label: t(state, 'mobile.openCard', { card: card.title }), data: { action: 'navigate', route: card.route } },
    ask: { label: t(state, 'mobile.askCard', { card: card.title }), text: card.questions[0] },
  })}</div>`)
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
${renderBanner(state, meta)}
${renderSessionBanner(state, meta)}
<div class="mobile-home ${state.drawer ? 'has-drawer' : ''}">
  ${mobileShell({
    title: role.label, menuLabel: t(state, 'menu'), menu, menuOpen, headerExtra: stateLabel ? renderStateLabel(state, stateLabel) : '',
    aiLabel: t(state, 'mobile.ai'), cardsLabel: t(state, 'mobile.cards'),
    ask: { id: 'mobile-ask-input', label: t(state, 'askLabel'), placeholder, submitLabel: t(state, 'ask'), suggestions: [...leadSuggestions(state), ...new Set(cards.map((card) => card.questions[0]))] },
    answer: html`${tools}<p class="muted mobile-ai-note">${t(state, 'mobile.aiNote')}</p>${renderAnswer(state, meta)}${withheld.length ? html`<p class="muted" role="status">${t(state, 'mobile.withheld')}</p>` : ''}`,
    cards: stack,
  })}
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`
}

/** The view-as choice for the rail; the same options as the compact menu, under its own id so both can be in the page. */
const renderRailViewAs = (state, meta) => html`<label for="rail-role-select">${t(state, 'viewAs')} <select id="rail-role-select" data-change="role">${meta.hostViews.map(view => html`<option value="view:${view.id}" ${state.hostView === view.id ? raw('selected') : ''}>${hostViewEntryText(state, view)}</option>`)}${meta.roles.map(role => html`<option value="${role.id}" ${!state.hostView && state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>`

/** The session tools in the rail (8.2.17): the prototype notice, then, in a prototype or demonstration host only, the scenario (View as) choice and Reset demo, and the state label. */
const renderSessionTools = (state, meta, hostView) => {
  const stateLabel = activeStateLabel(state, meta, hostView)
  const demo = isDemoSession(meta)
  const controls = demo ? [...(shouldShowViewAs(state, meta) ? [renderRailViewAs(state, meta)] : []), button({ label: t(state, 'resetDemo'), data: { action: 'reset' }, attributes: { id: 'rail-reset' } })] : []
  return demoBar({ label: t(state, 'prototype'), regionLabel: t(state, 'rail.session'), controls, note: stateLabel ? renderStateLabel(state, stateLabel) : '' })
}

/**
 * The rail layout (8.2.5, headerLayout 'rail'). At 768px and wider: the brand bar across the top, then a rail (institution, person, ask box, routes, session tools, display choices) beside the view.
 * Below 768px: the compact header. Both are in the page and style.css shows one, so a resize needs no re-render; the ids differ.
 */
const renderRailApp = (state, meta, tools, options = {}) => {
  const role = roleOf(state, meta)
  const view = meta.views[state.role][meta.routes[state.role].some(item => item.id === state.route) ? state.route : role.landing]
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
<div class="rail-narrow">${renderTopbar(state, meta, tools, null, true)}</div>
${renderBrandBar(state)}
${renderBanner(state, meta)}
${renderSessionBanner(state, meta)}
<div class="layout-rail ${state.drawer ? 'has-drawer' : ''}">
  ${railLayout({
    railLabel: t(state, 'main'),
    rail: html`${renderPortalCard(state)}${renderPersonCard(role.person, role.title)}
      ${renderRail(state, meta, { who: false, preferencesOpen: options.preferences?.open, cid: 'navigation' })}${renderPreferencesLink(state, { open: options.preferences?.open })}${renderSessionTools(state, meta, null)}${renderRailPreferences(state)}`,
    main: options.preferences?.open ? renderPreferencesPage(state, options.preferences.view) : html`${renderAskFirst(state, meta, { ask: { id: ASK_INPUT_ID, placeholder: askPlaceholder(state, meta) }, answer: renderAnswer(state, meta), below: renderBoxes(state, meta) })}${view(state, meta)}${renderFooter(state, meta)}`,
  })}
  ${renderDrawer(state, meta)}
</div>
${renderUatBadge(state)}
<div class="live" role="status" aria-live="polite">${state.flash && html`<p class="toast toast--${state.flash.tone}">${shellFlash(state)}</p>`}</div>`
}

export const renderAppHtml = (state, meta) => toHtml(renderApp(state, meta))
