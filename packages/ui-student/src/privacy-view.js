import { button, html, statusPill } from '@highered/shared-ui'
import { CONSENT_SCOPES, fieldChips } from '@highered/ui-requests'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE } from '../../../src/contracts/support-appointment-consent.js'
import { acceptanceText } from './acceptance-copy.js'
import { plainOf } from './schedule-copy.js'
import { formattersFor } from './schedule-model.js'

/**
 * The Privacy screen: what the assistant may use, who can open the record, what the assistant saw, and who opened the
 * record, each said in whole translated messages (G-036). Every switch is named by its permission and its state; turning one
 * off says which features stop; an access entry shows who, what, why and when and can be reported; and an assistant
 * suggestion to change a permission only points here, so the change happens when the student turns the switch.
 */
export const text = (state, id, values) => acceptanceText(state, id, values)
/** The scope for sharing a support appointment with staff (8.27.46): a staff-facing choice the connected platform holds, listed beside the record-access switch. */
export const SUPPORT_SCOPE = Object.freeze({ id: SUPPORT_APPOINTMENT_CONSENT_SCOPE })
/** Every switch the connected Privacy screen can save: the shared scopes and the support appointment scope. */
export const CONNECTED_SCOPES = Object.freeze([...CONSENT_SCOPES, SUPPORT_SCOPE])
export const scopeKey = (id) => (id === 'records-release' ? 'records' : id === SUPPORT_APPOINTMENT_CONSENT_SCOPE ? 'support' : String(id).replace('ai-context:', ''))
export const emptyPrivacyUi = () => ({ reporting: null, details: false })
export const privacyUiOf = (state) => ({ ...emptyPrivacyUi(), ...state.privacyUi })
export const scopeName = (state, id) => text(state, `privacy.scope.${scopeKey(id)}.label`)
export const when = (state, at) => formattersFor(state).dateTime(at)

/** Each switch shows its name and state; what it releases, what stays hidden and what stops working show under Show details. */
export const switchRow = (state, scope, action = 'toggle-consent', details = privacyUiOf(state).details) => {
  const key = scopeKey(scope.id), on = Boolean(state.consent[scope.id])
  return html`<li class="consent" data-scope-row="${scope.id}">
    <div><strong id="privacy-label-${key}">${scopeName(state, scope.id)}</strong>
      ${details ? html`<p>${text(state, `privacy.scope.${key}.releases`)}</p>
      <p class="muted">${text(state, 'privacy.hidden', { what: text(state, `privacy.scope.${key}.hidden`) })}</p>
      ${on ? '' : html`<p data-stops="${key}" role="note">${text(state, 'privacy.stops', { what: text(state, `privacy.scope.${key}.stops`) })}</p>`}` : ''}</div>
    <button type="button" class="switch" role="switch" aria-checked="${String(on)}" aria-labelledby="privacy-label-${key} privacy-state-${key}" data-action="${action}" data-scope="${scope.id}">
      <span class="switch-text" id="privacy-state-${key}">${text(state, on ? 'privacy.on' : 'privacy.off')}</span></button>
  </li>`
}

/** Show or hide the detail under each permission and the note about who can open the record. */
export const detailsToggle = (state, ui) => html`<p>${button({ label: text(state, ui.details ? 'privacy.details.hide' : 'privacy.details.show'), kind: 'quiet', data: { action: 'privacy-details' }, attributes: { 'aria-expanded': String(Boolean(ui.details)) } })}</p>`

export const suggestion = (state) => {
  const item = state.privacySuggestion
  if (!item || !CONSENT_SCOPES.some((scope) => scope.id === item.scope)) return ''
  const on = Boolean(state.consent[item.scope]), scope = scopeName(state, item.scope)
  return html`<section class="card stack" role="group" aria-labelledby="privacy-suggest-title" data-privacy-suggestion="${item.scope}" data-privacy-suggestion-on="${String(on)}">
    <h2 id="privacy-suggest-title">${text(state, 'privacy.suggest.title')}</h2>
    <p>${text(state, on ? 'privacy.suggest.ready' : 'privacy.suggest.body', { question: item.text, scope })}</p>
    <div class="row">${on ? button({ label: text(state, 'privacy.suggest.ask'), kind: 'primary', data: { action: 'privacy-ask' } }) : ''}${button({ label: text(state, 'privacy.suggest.dismiss'), data: { action: 'privacy-dismiss' } })}</div>
  </section>`
}

const entry = (state, item, ui, reports) => {
  const done = reports.find((report) => report.entry === item.id), denied = String(item.outcome).startsWith('denied')
  return html`<li data-log-entry="${item.id}">
    <div class="row row--between"><strong>${item.actor}</strong>${statusPill({ label: text(state, denied ? 'privacy.log.denied' : 'privacy.log.allowed'), tone: denied ? 'danger' : 'ok' })}</div>
    <dl class="stack">
      <div><dt class="muted">${text(state, 'privacy.log.what')}</dt><dd>${item.what}</dd></div>
      <div><dt class="muted">${text(state, 'privacy.log.why')}</dt><dd>${item.reason}</dd></div>
      <div><dt class="muted">${text(state, 'privacy.log.when')}</dt><dd><time datetime="${item.at}">${when(state, item.at)}</time></dd></div>
    </dl>
    ${done ? html`<p role="status" data-reported="${item.id}">${text(state, 'privacy.log.reported', { date: plainOf(when(state, done.at)) })}</p>`
      : ui.reporting === item.id ? html`<form data-form="privacy-report" data-entry="${item.id}" class="stack" novalidate>
          <h3 id="report-title-${item.id}">${text(state, 'privacy.report.title', { actor: item.actor })}</h3>
          <label for="report-note-${item.id}">${text(state, 'privacy.report.label')}</label>
          <textarea id="report-note-${item.id}" name="note" maxlength="500" rows="3" aria-describedby="report-demo-${item.id}"></textarea>
          <p class="muted" id="report-demo-${item.id}">${text(state, 'privacy.report.demo')}</p>
          <div class="row">${button({ label: text(state, 'privacy.report.send'), kind: 'primary', type: 'submit' })}${button({ label: text(state, 'privacy.report.cancel'), data: { action: 'privacy-report-cancel' } })}</div>
        </form>`
      : html`<p>${button({ label: text(state, 'privacy.report.open'), data: { action: 'privacy-report-open', entry: item.id }, attributes: { 'aria-label': `${text(state, 'privacy.report.open')}: ${item.actor}` } })}</p>`}
  </li>`
}

export const renderPrivacy = (state) => {
  const ui = privacyUiOf(state), reports = state.accessReports ?? [], assistant = CONSENT_SCOPES.filter((scope) => scope.id !== 'records-release'), staff = CONSENT_SCOPES.find((scope) => scope.id === 'records-release')
  const history = state.consentHistory ?? []
  return html`<div class="stack" data-privacy>
    <header><h1>${text(state, 'privacy.title')}</h1>${detailsToggle(state, ui)}</header>
    ${suggestion(state)}
    <section class="card" aria-labelledby="consent-title">
      <h2 id="consent-title">${text(state, 'privacy.assistant.title')}</h2>
      <ul class="plain consent-list">${assistant.map((scope) => switchRow(state, scope))}</ul>
      ${history.length ? html`<details><summary>${text(state, 'privacy.history.title', { count: history.length })}</summary>
        <ul class="plain">${history.map((item) => html`<li>${when(state, item.at)} · ${text(state, item.enabled ? 'privacy.history.on' : 'privacy.history.off', { scope: scopeName(state, item.scope) })}</li>`)}</ul></details>` : ''}
    </section>
    <section class="card" aria-labelledby="staff-title">
      <h2 id="staff-title">${text(state, 'privacy.staff.title')}</h2>
      <ul class="plain consent-list">${staff ? switchRow(state, staff) : ''}</ul>
      ${ui.details ? html`<p class="notice">${text(state, 'privacy.staff.note')}</p>` : ''}
    </section>
    <section class="card" aria-labelledby="saw-title">
      <h2 id="saw-title">${text(state, 'privacy.saw.title')}</h2>
      ${state.lastAI ? html`<p>${text(state, 'privacy.saw.question', { question: state.lastAI.question })}</p>
        <h3>${text(state, 'privacy.saw.sent')}</h3><div class="chips">${fieldChips(state.lastAI.sent, 'ok')}</div>
        <h3>${text(state, 'privacy.saw.held')}</h3><div class="chips">${fieldChips(state.lastAI.withheld, 'neutral')}</div>`
        : html`<p class="muted">${text(state, 'privacy.saw.empty')}</p>`}
    </section>
    <section class="card" aria-labelledby="log-title">
      <h2 id="log-title">${text(state, 'privacy.log.title')}</h2>
      ${(state.accessLog ?? []).length ? html`<ol class="log stack">${state.accessLog.map((item) => entry(state, item, ui, reports))}</ol>` : html`<p class="muted">${text(state, 'privacy.log.empty')}</p>`}
      <p class="notice">${text(state, 'privacy.health')}</p>
    </section>
  </div>`
}
