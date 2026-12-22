import { renderKeyChallenge } from './key-challenge.js'
import { button, demoBar, html, linkButton, raw, railLayout, createFormatters, lookupInput, mobileShell, summaryCard, toHtml } from '@highered/shared-ui'
import { renderCompactHeader, hasMobileShell } from './compact-header.js'
import { renderDisplayMenu, renderDisplayControls } from './preferences.js'
import { renderPreferencesLink, renderPreferencesPage } from './theme-page.js'
import { renderLogOutLink, renderLogOutMenuItem } from './log-out.js'
import { renderBrandBar, renderPortalCard, renderPersonCard } from './rail-shell.js'
import { shellMessage as t } from './shell-copy.js'
import { renderConnectionStatus } from './mobile-runtime.js'
import { mobileMessage } from './mobile-copy.js'
import { mobileCards } from './mobile-cards.js'
import { renderReadNotice } from './reads.js'
import { routesFor } from './route-access.js'
import { renderBoxes } from './boxes.js'
import { renderAskFirst, renderKernelAnswer, kernelAnswerKind, leadSuggestions, ASK_INPUT_ID } from './ask-first.js'
import { routeLabelText } from './route-label.js'
import { READ_PARAMETER_TYPES } from '../../../src/contracts/contextual-read.js'
import { READ_PRESENTERS } from './read-presenters.js'
import { activeStateLabel, hostViewEntryText, renderStateLabel, roleEntryText } from './state-label.js'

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

/** A key turned into a label: "enrollmentId" becomes "Enrollment ID". */
const ACRONYMS = new Map([['id', 'ID'], ['ids', 'IDs'], ['url', 'URL'], ['gpa', 'GPA'], ['ssn', 'SSN'], ['ai', 'AI']])
const humanize = (key) => {
  const words = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().split(/\s+/).filter(Boolean)
    .map((word) => (/^[A-Z0-9]{2,}$/.test(word) ? word : ACRONYMS.get(word.toLowerCase()) ?? word.toLowerCase()))
  const label = words.join(' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/
/** Keys whose numbers and codes are names, not quantities: never given digit grouping. */
const NAMING_KEY = /(?:^|\b|[a-z])(?:id|ids|code|number|year|term|section|zip|postal|phone)$/i
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{5,}$/
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const scalarCell = (value, key, preferences) => {
  if (value === null || value === undefined) return html`<span class="api-muted">${t(preferences, 'notProvided')}</span>`
  if (typeof value === 'boolean') return html`<span>${t(preferences, value ? 'recordYes' : 'recordNo')}</span>`
  const format = createFormatters(preferences)
  if (typeof value === 'number') return Number.isFinite(value) && !NAMING_KEY.test(String(key)) ? html`<span class="api-number">${format.number(value)}</span>` : html`<span>${String(value)}</span>`
  const text = String(value)
  if (ISO_DATETIME.test(text) && !Number.isNaN(Date.parse(text))) return html`<span>${format.dateTime(text)}</span>`
  if (ISO_DATE.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return html`<span>${format.date(text)}</span>`
  if (IDENTIFIER.test(text) && /\d/.test(text) && !/\s/.test(text)) return html`<code class="api-id">${text}</code>`
  return html`<span>${text}</span>`
}
const COLUMN_LIMIT = 10
const ROW_LIMIT = 100
/** Records as readable facts and tables: a record is a labelled facts grid, a list of records is a table, everything is escaped. */
export const renderApiRecord = (value, depth = 0, preferences = {}, key = '') => {
  if (depth > 6) return html`<p>${t(preferences, 'furtherDetail')}</p>`
  if (value === null || value === undefined || typeof value !== 'object') return scalarCell(value, key, preferences)
  if (Array.isArray(value)) {
    if (!value.length) return html`<p class="api-muted">${t(preferences, 'emptyRecord')}</p>`
    const shown = value.slice(0, ROW_LIMIT)
    const note = value.length > ROW_LIMIT ? html`<p role="status">${t(preferences, 'showing', { shown: toHtml(createFormatters(preferences).number(ROW_LIMIT)), total: toHtml(createFormatters(preferences).number(value.length)) })}</p>` : ''
    if (shown.every(isRecord)) {
      const columns = [...new Set(shown.flatMap((row) => Object.keys(row)))].slice(0, COLUMN_LIMIT)
      return html`<div class="api-table-wrap" role="group" aria-label="${t(preferences, 'recordTable')}" tabindex="0"><table class="data api-table"><thead><tr>${columns.map((column) => html`<th scope="col">${humanize(column)}</th>`)}</tr></thead><tbody>${shown.map((row) => html`<tr>${columns.map((column) => html`<td>${renderApiRecord(row[column], depth + 1, preferences, column)}</td>`)}</tr>`)}</tbody></table></div>${note}`
    }
    // A short list of short words (meeting days, tags) reads as one line, not a column of bullets.
    if (value.length <= 12 && shown.every((item) => typeof item === 'string' && item.length <= 14 && !ISO_DATE.test(item))) return html`<span class="api-inline">${createFormatters(preferences).list(shown, { style: 'narrow', type: 'unit' })}</span>`
    return html`<ul class="api-list">${shown.map((item) => html`<li>${renderApiRecord(item, depth + 1, preferences, key)}</li>`)}</ul>${note}`
  }
  const entries = Object.entries(value)
  if (!entries.length) return html`<p class="api-muted">${t(preferences, 'emptyRecord')}</p>`
  const simple = entries.filter(([, item]) => !(item !== null && typeof item === 'object'))
  const nested = entries.filter(([, item]) => item !== null && typeof item === 'object')
  return html`${simple.length ? html`<dl class="api-facts">${simple.map(([name, item]) => html`<div class="api-fact"><dt>${humanize(name)}</dt><dd>${scalarCell(item, name, preferences)}</dd></div>`)}</dl>` : ''}${nested.map(([name, item]) => html`<section class="api-nested"><h3>${humanize(name)}</h3>${renderApiRecord(item, depth + 1, preferences, name)}</section>`)}`
}
/** One page h1 per connected route (step 8.2.10): the route's label, unless the module draws its own h1 in the route's content. */
const pageHeading = (state, meta, ready, content) => {
  const route = ready ? (meta.routes[state.role] || []).find((item) => item.id === state.route) : null
  if (!route || /<h1[\s>]/i.test(toHtml(content))) return content
  return html`<h1 id="page-title" class="page-title">${routeLabelText(route.label, state)}</h1>${content}`
}
const resourceView = (resource, result, state, config) => {
  if (result?.status === 'no-result' && !result.stale && config.domain?.renderEmpty) return html`<section class="card"><h2>${resource.label}</h2>${renderReadNotice({ label: resource.label }, result, resource.id, state.preferences)}${config.domain.renderEmpty(resource.id, result.data, state)}</section>`
  if (!result && state.connection?.online === false) return html`<section class="card"><h2>${resource.label}</h2><p>${mobileMessage('offline', state.locale)}</p></section>`
  if (!result || !['loaded', 'partial'].includes(result.status)) return renderReadNotice({ label: resource.label }, result || { status: 'loading' }, resource.id, state.preferences)
  const custom = config.domain?.render?.(resource.id, result.data, state)
  return html`<section class="card" data-stale="${String(Boolean(result.stale))}"><h2>${resource.label}</h2>${result.stale ? html`<p role="status">${mobileMessage('stale', state.preferences?.language || state.locale)}</p>` : ''}${result.status === 'partial' ? renderReadNotice({ label: resource.label }, result, resource.id, state.preferences) : ''}${custom ?? renderApiRecord(result.data?.data ?? result.data, 0, state.preferences)}</section>`
}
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
const shouldShowWorkspaceSwitch = (state, meta, allowed, views) => (allowed.length > 1 || views.length) && allowsViewAs(state, meta)
const READ_LOOKUP_SUGGESTIONS = Object.freeze({
  subject: ['person-1', 'student-1', 'applicant-1'],
  accessReason: ['Student success review', 'Accreditation audit', 'Records verification'],
  major: ['Computer Science', 'Biology', 'Business Administration'],
  revisionId: ['2026-FALL', '2027-SPRING', 'v1'],
})
const readInputControl = (state, item, value, hasError = false, errorId = '') => {
  const suggestions = READ_LOOKUP_SUGGESTIONS[item.type] || []
  if (suggestions.length > 0) {
    return lookupInput({
      id: `read-input-${item.name}`,
      name: item.name,
      value,
      maxlength: READ_PARAMETER_TYPES[item.type]?.maxLength ?? 200,
      options: suggestions,
      autocomplete: 'on',
      ariaInvalid: hasError,
      ariaDescribedBy: hasError ? errorId : '',
      aiPrompt: item.type === 'accessReason'
        ? 'Suggest an appropriate access reason for this contextual read request.'
        : item.type === 'subject'
          ? 'Suggest a valid person record reference for this contextual read request.'
          : `Suggest a valid ${item.name} value for this contextual read request.`,
    })
  }
  return html`<input id="read-input-${item.name}" name="${item.name}" value="${value}" maxlength="${READ_PARAMETER_TYPES[item.type]?.maxLength ?? 200}" autocomplete="off" ${hasError ? raw(`aria-invalid="true" aria-describedby="${errorId}"`) : ''}>`
}
/** The typed inputs of a contextual read: labels and errors come from the shell catalogue, limits from the read contract. */
const renderReadInputs = (state) => {
  const suggestion = state.suggestion
  const problems = new Map((suggestion.errors || []).map((item) => [item.field, item.code]))
  return html`<section class="card" aria-labelledby="read-inputs-title"><h2 id="read-inputs-title">${suggestion.label}</h2><p>${t(state, 'readInputsIntro')}</p>
    <form data-form="read-inputs">
      ${suggestion.parameters.map((item) => html`<div class="field"><label for="read-input-${item.name}">${t(state, item.label)}</label>
        ${readInputControl(state, item, suggestion.values?.[item.name] ?? '', problems.has(item.name), `read-error-${item.name}`)}
        ${problems.has(item.name) ? html`<p id="read-error-${item.name}" role="alert" class="field-error">${t(state, `read.error.${problems.get(item.name)}`)}</p>` : ''}</div>`)}
      ${button({ label: t(state, 'readRecord'), type: 'submit', disabled: Boolean(state.submission) })}
    </form></section>`
}

/** A route with no resource list draws the module's own view only when the module names it in platform.screens ({ route: { reads } }, 8.27.20); the reads load for the view but are not listed. Every other such route keeps the not-connected line. */
export const ownScreen = (config, route) => Boolean(config?.screens && Object.hasOwn(config.screens, route)) && !config.routes?.[route]?.length

/**
 * A resource-list route may name a module-owned section ({ sections: { route: { render(state, meta), ownsDetail?(state) } } }, 4.8.19).
 * Its reads are listed in the route with `quiet: true`: they load like any other but are not drawn as cards, and the section draws
 * from them. While `ownsDetail` is true the section also draws the loaded detail, so the generic detail card is left out. A route
 * with no section draws exactly as before.
 */
const sectionOwnsDetail = (config, state) => config.sections?.[state.route]?.ownsDetail?.(state) === true

/** The answer to an ask, from the compact header or the mobile shell: the notice, the suggestion to confirm, then the submission's result. */
const renderAskOutcome = (state, meta) => kernelAnswerKind(state.answer) ? renderKernelAnswer(state, meta, state.answer) : html`  ${state.answer && !['loaded', 'partial'].includes(state.answer.status) ? renderReadNotice({ label: toHtml(t(state, 'yourRequest')) }, state.answer, '', state.preferences) : ''}
  ${state.suggestion ? (state.suggestion.effect === 'read' && state.suggestion.parameters?.length ? renderReadInputs(state) : html`<section class="card"><h2>${state.suggestion.label}</h2><p>${state.suggestion.effect === 'read' ? t(state, 'readCurrent') : t(state, 'submitExplanation')}</p>${button({ label: state.suggestion.effect === 'read' ? t(state, 'readRecord') : t(state, 'submitRequest'), data: { action: 'api-submit' }, disabled: Boolean(state.submission) })}</section>`) : ''}
  ${state.answer?.status === 'loaded' && !state.suggestion ? html`<p role="status">${state.answer.data?.clarify || t(state, 'noService')}</p>` : ''}
  ${state.submission?.agent && state.submission.status !== 'loading' && state.submission.status !== 'session-expired' ? renderAgentResult(state) : ''}
  ${state.submission && !(state.submission.agent && state.submission.status !== 'loading' && state.submission.status !== 'session-expired') ? (['loaded', 'partial'].includes(state.submission.status) ? (state.submission.workUnitId && READ_PRESENTERS[state.submission.workUnitId]?.(state.submission.data, state)) || html`<section class="card"><h2>${t(state, 'serverResponse')}</h2>${renderApiRecord(state.submission.data, 0, state.preferences)}</section>` : renderReadNotice({ label: toHtml(t(state, 'yourSubmission')), workUnitId: state.submission.workUnitId }, state.submission, '', state.preferences)) : ''}`

/**
 * The mobile shell in the connected host (8.2.11): the same header, hamburger, AI section and card stack as the demonstration host.
 * The ask goes through the same governed path (the route read, then an explicit submit), with the same sign-in, refresh and busy
 * guards; the card context is checked by the host against the role's own cards. The session, consent and read rules are unchanged:
 * a card whose read the session denied is withheld, and the screens, the refresh and the display choices are behind the hamburger.
 */
const renderApiMobileHome = (state, meta, tools, { menuOpen = false } = {}) => {
  const role = meta.roles.find((item) => item.id === state.role)
  const { cards, withheld } = mobileCards(state, meta)
  const allowed = meta.roles.filter((item) => state.actor && meta.platform[item.id]?.roles?.some((id) => state.actor.roles.includes(id)))
  const views = (meta.hostViews || []).filter((view) => view.audience.some((id) => state.actor.roles.includes(id)))
  const stateLabel = activeStateLabel(state, meta, null)
  const menu = html`<p data-private>${state.actor.id}</p>
    ${shouldShowWorkspaceSwitch(state, meta, allowed, views) ? html`<label>${t(state, 'workspace')} <select id="role-select" data-change="role">${views.map((view) => html`<option value="view:${view.id}">${hostViewEntryText(state, view)}</option>`)}${allowed.map((item) => html`<option value="${item.id}" ${state.role === item.id ? raw('selected') : ''}>${roleEntryText(state, meta, item)}</option>`)}</select></label>` : ''}
    <div class="rail">${routesFor(meta.routes[state.role], state.actor).map((route) => html`<button type="button" class="rail-item" data-action="navigate" data-route="${route.id}" ${route.id === state.route ? raw('aria-current="page"') : ''}>${routeLabelText(route.label, state)}</button>`)}</div>
    ${button({ label: t(state, 'refresh'), data: { action: 'api-refresh' } })}
    ${renderLogOutMenuItem(state, meta)}
    <div class="compact-menu-settings">${renderDisplayControls(state)}</div>
    <p class="muted">${t(state, 'connectedFooter')}</p>`
  const about = state.answer?.about && cards.find((card) => card.id === state.answer.about.card)
  const stack = cards.map((card) => html`<div class="mobile-card" data-card-module="${card.context.module}" data-card-role="${card.context.role}" data-card-id="${card.context.card}" data-card-route="${card.context.route}">${summaryCard({
    id: `mobile-card-${card.id}`, title: card.title, value: card.summary, headingLevel: 2,
    open: { label: t(state, 'mobile.openCard', { card: card.title }), data: { action: 'navigate', route: card.route } },
    ask: { label: t(state, 'mobile.askCard', { card: card.title }), text: card.questions[0] },
  })}</div>`)
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
<div class="mobile-home ${state.drawer ? 'has-drawer' : ''}">
  ${mobileShell({
    title: role.label, menuLabel: t(state, 'menu'), menu, menuOpen, headerExtra: stateLabel ? renderStateLabel(state, stateLabel) : '',
    aiLabel: t(state, 'mobile.ai'), cardsLabel: t(state, 'mobile.cards'),
    ask: { id: 'intent-input', label: t(state, 'askLabel'), placeholder: t(state, 'askCollege'), submitLabel: t(state, 'ask'), suggestions: [...leadSuggestions(state), ...new Set(cards.map((card) => card.questions[0]))] },
    answer: html`${tools}${renderConnectionStatus(state)}<p class="muted mobile-ai-note">${t(state, 'mobile.aiNote')}</p>${about ? html`<p class="muted mobile-about">${t(state, 'mobile.about', { card: about.title })}</p>` : ''}${renderAskOutcome(state, meta)}${withheld.length ? html`<p class="muted" role="status">${t(state, 'mobile.withheld')}</p>` : ''}${state.flash ? html`<p role="status">${state.flash.text}</p>` : ''}`,
    cards: stack,
  })}
</div>${renderUatBadge(state)}`
}

export const renderApiApp = (state, meta, tools = '', options = {}) => {
  if (state.atlasChallenge) return renderKeyChallenge(state)
  if (options.narrow && hasMobileShell(state, meta) && !options.preferences?.open) return renderApiMobileHome(state, meta, tools, options)
  const config = meta.platform[state.role] || { readOnly: true }
  const allowed = meta.roles.filter((role) => state.actor && meta.platform[role.id]?.roles?.some((id) => state.actor.roles.includes(id)))
  const views = state.identity.status === 'loaded' && state.actor ? (meta.hostViews || []).filter((view) => view.audience.some((id) => state.actor.roles.includes(id))) : []
  const ready = state.identity.status === 'loaded' && (allowed.length || (!meta.roles.length && views.length))
  const hostView = state.hostView && views.find((view) => view.id === state.hostView)
  const drawer = hostView && state.drawer && meta.drawers?.[state.drawer.topic]?.(state, state.drawer, meta)
  const compact = !state.hostView
  const requestBlocked = !ready ? t(state, state.actor ? 'read.denied.message' : 'signInContinue')
    : config.readOnly ? t(state, 'readOnly')
      : !state.connection.online ? mobileMessage('offline', state.preferences?.language || state.locale)
        : state.connection.needsRefresh ? mobileMessage('refreshNeeded', state.preferences?.language || state.locale)
          : state.connection.uncertain ? mobileMessage('uncertain', state.preferences?.language || state.locale)
            : state.busy ? mobileMessage('busy', state.preferences?.language || state.locale) : ''
  const navigation = html`<nav class="rail" aria-label="${t(state, 'main')}">${ready ? routesFor(meta.routes[state.role], state.actor).map(route => html`<button type="button" class="rail-item" data-action="navigate" data-route="${route.id}" ${route.id === state.route && !options.preferences?.open ? raw('aria-current="page"') : ''}>${routeLabelText(route.label, state)}</button>`) : ''}</nav>`
  const workspace = (scope = '') => shouldShowWorkspaceSwitch(state, meta, allowed, views) ? html`<label for="${scope}role-select">${t(state, 'workspace')} <select id="${scope}role-select" data-change="role">${views.map((view) => html`<option value="view:${view.id}" ${hostView?.id === view.id ? raw('selected') : ''}>${hostViewEntryText(state, view)}</option>`)}${allowed.map((role) => html`<option value="${role.id}" ${!hostView && state.role === role.id ? raw('selected') : ''}>${roleEntryText(state, meta, role)}</option>`)}</select></label>` : ''
  const activeRole = meta.roles.find((role) => role.id === state.role)
  const stateLabel = activeStateLabel(state, meta, hostView)
  const narrowHeader = compact ? renderCompactHeader(state, {
      stateLabel, placeholder: t(state, 'askCollege'), homeRoute: activeRole?.landing, disabledReason: requestBlocked,
      menu: html`<p data-private>${state.actor?.id || t(state, 'signInContinue')}</p>
        ${workspace()}
        ${navigation}
        ${button({ label: t(state, 'refresh'), data: { action: 'api-refresh' } })}
        ${renderLogOutMenuItem(state, meta)}
        <div class="compact-menu-settings">${renderDisplayControls(state)}</div>
        ${renderConnectionStatus(state)}${tools}`,
    }) : html`<header class="${hostView ? 'topbar topbar--host' : 'topbar'}"><div class="brand"><span>HigherEd</span>${renderStateLabel(state, stateLabel)}</div><p>${state.actor?.id || t(state, 'signInContinue')}</p>
      ${workspace()}
      ${button({ label: t(state, 'refresh'), data: { action: 'api-refresh' } })}
      ${renderDisplayMenu(state)}
    </header>`
  // From 768px: the brand bar and the left rail, the same as the demonstration host (8.2.16). The ids of the rail's controls differ from the narrow header's.
  const rail = html`${renderPortalCard(state)}${renderPersonCard(state.actor?.id || t(state, 'signInContinue'), ready && !hostView ? activeRole?.label : '', true)}
    ${requestBlocked ? html`<p class="muted" role="status">${requestBlocked}</p>` : ''}
    ${hostView ? '' : navigation}
    ${renderPreferencesLink(state, { open: options.preferences?.open })}${renderLogOutLink(state, meta)}
    ${demoBar({ label: t(state, 'prototype'), regionLabel: t(state, 'rail.session'), controls: [workspace('rail-'), button({ label: t(state, 'refresh'), data: { action: 'api-refresh' } })], note: renderStateLabel(state, stateLabel) })}
    ${renderConnectionStatus(state)}${tools}`
  const content = options.preferences?.open ? renderPreferencesPage(state, options.preferences.view, meta.views?.[state.role]?.preferencesSection?.(state, meta) ?? '') : hostView ? hostView.view(state, meta) : html`
      ${ready && !config.readOnly && !requestBlocked ? renderAskFirst(state, meta, { ask: { id: ASK_INPUT_ID, placeholder: t(state, 'askCollege') }, answer: renderAskOutcome(state, meta), below: html`${renderBoxes(state, meta)}${meta.views?.[state.role]?.askPanel?.(state, meta) ?? ''}` }) : ''}
      ${!ready && state.identity?.status === 'signing-in' ? html`<p role="status">${t(state, 'signingIn')}</p>` : !ready ? html`${renderReadNotice({ label: toHtml(t(state, 'yourAccount')) }, state.identity, '', state.preferences)}${state.connection?.online === false ? '' : html`${linkButton({ label: t(state, 'signIn'), href: meta.loginUrl })}`}` : pageHeading(state, meta, ready, html`
        ${config.readOnly ? html`<p>${t(state, 'readOnly')}</p>` : ''}
        ${ready && !config.readOnly && !requestBlocked ? '' : renderAskOutcome(state, meta)}
        ${state.detail && !sectionOwnsDetail(config, state) ? resourceView({ id: 'detail', label: toHtml(t(state, 'details')) }, state.detail, state, config) : ''}
        ${(config.routes?.[state.route] || []).filter((resource) => !resource.quiet).map((resource) => resourceView(resource, state.resources[resource.id], state, config))}
        ${config.sections?.[state.route]?.render ? config.sections[state.route].render(state, meta) : ''}
        ${!(config.routes?.[state.route]?.length) ? (ownScreen(config, state.route) ? meta.views?.[state.role]?.[state.route]?.(state, meta) : html`<p role="status">${t(state, 'notConnected')}</p>`) : ''}
      `)}
      ${state.flash ? html`<p role="status">${state.flash.text}</p>` : ''}
      <footer class="proto-foot"><p>${t(state, 'connectedFooter')}</p></footer>`
  return html`<a class="skip" href="#main">${t(state, 'skip')}</a>
    <div class="rail-narrow">${narrowHeader}</div>
    ${renderBrandBar(state)}
    <div class="layout-rail ${drawer ? 'has-drawer' : ''}">
      ${railLayout({ railLabel: t(state, 'main'), rail, main: content })}
      ${drawer ? html`<aside class="drawer" aria-labelledby="drawer-title"><div class="row row--between"><h2 id="drawer-title">${drawer.title}</h2>${button({ label: t(state, 'close'), kind: 'quiet', data: { action: 'close-drawer' }, attributes: { id: 'drawer-close', 'aria-label': t(state, 'close') } })}</div>${drawer.body}</aside>` : ''}
    </div>${renderUatBadge(state)}`
}
