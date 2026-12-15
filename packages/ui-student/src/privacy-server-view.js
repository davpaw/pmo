import { button, html } from '@highered/shared-ui'
import { CONSENT_SCOPES, requestResources } from '@highered/ui-requests'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { plainOf } from './schedule-copy.js'
import { CONNECTED_SCOPES, SUPPORT_SCOPE, emptyPrivacyUi, scopeName, suggestion, switchRow, text, when } from './privacy-view.js'

/**
 * The connected Privacy screen (8.27.33). It draws only what the platform returns: the person's permissions and their
 * history from the consent resource, the access log, and the person's own access reports. Each switch saves through the
 * consent endpoint; an access entry shows who, what, why and when and can be reported once, as a governed request the
 * privacy office decides. Actors and reasons are shown as the server holds them. An assistant suggestion only opens this
 * screen: nothing changes until the student turns the switch.
 */
export const CONSENT_PATH = '/v1/platform/consent'
export const ACCESS_REPORTS_PATH = '/v1/platform/access-reports'
export const reportsResource = Object.freeze({ id: 'access-reports', label: 'Your access reports', path: ACCESS_REPORTS_PATH })
export const PRIVACY_READS = Object.freeze([requestResources.consent, requestResources.access, reportsResource])

const held = (state, id) => state.resources?.[id]
const codeOf = (item) => (!item || item.status === 'loading' ? 'loading' : ['loaded', 'partial', 'no-result'].includes(item.status) ? 'ready' : 'unavailable')
export const bodyOf = (item) => (item?.data?.data ?? item?.data) ?? null

/** The state the shared Privacy pieces draw from: the server's consent, the host's view state, and the server's history. */
export const privacyShown = (state) => {
  const consent = bodyOf(held(state, 'consent')), view = state.viewState ?? {}
  return {
    ...state,
    consent: Object.fromEntries(CONNECTED_SCOPES.map((scope) => [scope.id, Array.isArray(consent?.scopes) && consent.scopes.includes(scope.id)])),
    consentHistory: (Array.isArray(consent?.history) ? consent.history : []).filter((item) => CONNECTED_SCOPES.some((scope) => scope.id === item.scope)),
    privacySuggestion: view.privacySuggestion ?? null,
    privacyUi: { ...emptyPrivacyUi(), ...view.privacyUi },
  }
}

/** What the unit is called in the registry the platform publishes, or its id when it is not listed. Shown as held. */
const unitLabel = (id) => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.id === id)?.label ?? String(id ?? '')

const reportLine = (state, report) => {
  const kind = report.status === 'upheld' || report.status === 'dismissed' ? report.status : 'waiting'
  return html`<p role="status" data-reported="${report.entryId}" data-report-status="${kind}">${text(state, `privacy.server.report.${kind}`, { date: plainOf(when(state, report.reportedAt)), decided: report.decidedAt ? plainOf(when(state, report.decidedAt)) : '' })}</p>
    ${report.rationale ? html`<p><span class="muted">${text(state, 'privacy.server.report.reason')}</span> ${report.rationale}</p>` : ''}`
}

const entry = (state, item, ui, reports) => {
  const done = reports.find((report) => report.entryId === item.id)
  return html`<li data-log-entry="${item.id}">
    <div class="row row--between"><strong>${item.byActorId}</strong>${item.via === 'proxy' ? html`<span class="chip chip--neutral">${text(state, 'privacy.log.viaProxy')}</span>` : ''}</div>
    <dl class="stack">
      <div><dt class="muted">${text(state, 'privacy.log.what')}</dt><dd>${unitLabel(item.workUnitId)}</dd></div>
      <div><dt class="muted">${text(state, 'privacy.log.why')}</dt><dd>${item.reason ?? ''}</dd></div>
      <div><dt class="muted">${text(state, 'privacy.log.when')}</dt><dd><time datetime="${item.at}">${when(state, item.at)}</time></dd></div>
    </dl>
    ${done ? reportLine(state, done)
      : ui.reporting === item.id ? html`<form data-form="privacy-report-server" data-entry="${item.id}" class="stack" novalidate>
          <h3 id="report-title-${item.id}">${text(state, 'privacy.report.title', { actor: item.byActorId })}</h3>
          <label for="report-note-${item.id}">${text(state, 'privacy.report.label')}</label>
          <textarea id="report-note-${item.id}" name="note" maxlength="500" rows="3" aria-describedby="report-note-help-${item.id}"></textarea>
          <p class="muted" id="report-note-help-${item.id}">${text(state, 'privacy.server.reportNote')}</p>
          <div class="row"><button type="submit" class="btn btn--primary">${text(state, 'privacy.report.send')}</button>${button({ label: text(state, 'privacy.report.cancel'), data: { action: 'privacy-report-cancel' } })}</div>
        </form>`
      : html`<p>${button({ label: text(state, 'privacy.report.open', { actor: item.byActorId }), data: { action: 'privacy-report-open', entry: item.id } })}</p>`}
  </li>`
}

const noticeOf = (state, notice) => {
  if (!notice) return ''
  const scope = notice.scope ? scopeName(state, notice.scope) : ''
  const id = notice.kind === 'saved' ? `privacy.server.saved.${notice.enabled ? 'on' : 'off'}` : notice.kind === 'saveFailed' ? 'privacy.server.saveFailed' : `privacy.server.${notice.kind}`
  return html`<p role="status" data-privacy-notice="${notice.kind}" class="notice">${text(state, id, { scope })}</p>`
}

export const renderPrivacyConnected = (state) => {
  const shown = privacyShown(state), ui = shown.privacyUi
  const consentCode = codeOf(held(state, 'consent')), logCode = codeOf(held(state, 'access')), reportsCode = codeOf(held(state, 'access-reports'))
  const head = html`<header><h1 id="privacy-title">${text(state, 'privacy.title')}</h1><p class="muted">${text(state, 'privacy.server.intro')}</p></header>`
  if (consentCode === 'loading' && logCode === 'loading') return html`<div class="stack" data-privacy="server" data-privacy-status="loading">${head}<p role="status">${text(state, 'privacy.server.loading')}</p></div>`
  const assistant = CONSENT_SCOPES.filter((scope) => scope.id !== 'records-release'), staff = CONSENT_SCOPES.find((scope) => scope.id === 'records-release')
  const reports = reportsCode === 'ready' ? (bodyOf(held(state, 'access-reports'))?.reports ?? []) : []
  const entries = logCode === 'ready' ? [...(bodyOf(held(state, 'access'))?.accesses ?? [])].reverse() : []
  const history = shown.consentHistory
  return html`<div class="stack" data-privacy="server" data-privacy-status="ready">
    ${head}
    ${noticeOf(state, state.viewState?.privacyNotice)}
    ${consentCode === 'ready' ? suggestion(shown) : ''}
    ${consentCode === 'ready' ? html`<section class="card" aria-labelledby="consent-title">
      <h2 id="consent-title">${text(state, 'privacy.assistant.title')}</h2><p class="muted">${text(state, 'privacy.assistant.intro')}</p>
      <ul class="plain consent-list">${assistant.map((scope) => switchRow(shown, scope, 'privacy-toggle'))}</ul>
      ${history.length ? html`<details><summary>${text(state, 'privacy.history.title', { count: history.length })}</summary>
        <ul class="plain">${history.map((item) => html`<li>${when(state, item.at)} · ${text(state, item.enabled ? 'privacy.history.on' : 'privacy.history.off', { scope: scopeName(state, item.scope) })}</li>`)}</ul></details>` : ''}
    </section>
    <section class="card" aria-labelledby="staff-title">
      <h2 id="staff-title">${text(state, 'privacy.staff.title')}</h2><p class="muted">${text(state, 'privacy.staff.intro')}</p>
      <ul class="plain consent-list">${staff ? switchRow(shown, staff, 'privacy-toggle') : ''}${switchRow(shown, SUPPORT_SCOPE, 'privacy-toggle')}</ul>
      <p class="notice">${text(state, 'privacy.staff.note')}</p>
    </section>` : html`<section class="card" aria-labelledby="consent-title"><h2 id="consent-title">${text(state, 'privacy.assistant.title')}</h2><p role="status" data-privacy-consent="${consentCode}">${text(state, consentCode === 'loading' ? 'privacy.server.loading' : 'privacy.server.consentUnavailable')}</p></section>`}
    <section class="card" aria-labelledby="log-title">
      <h2 id="log-title">${text(state, 'privacy.log.title')}</h2>
      ${logCode === 'ready' ? html`<p class="muted">${text(state, 'privacy.server.logNote')}</p>${entries.length ? html`<ol class="log stack">${entries.map((item) => entry(state, item, ui, reports))}</ol>` : html`<p class="muted">${text(state, 'privacy.log.empty')}</p>`}`
        : html`<p role="status" data-privacy-log="${logCode}">${text(state, logCode === 'loading' ? 'privacy.server.loading' : 'privacy.server.logUnavailable')}</p>`}
      <p class="notice">${text(state, 'privacy.health')}</p>
    </section>
  </div>`
}
