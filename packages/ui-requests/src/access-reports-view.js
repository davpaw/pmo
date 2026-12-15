import { button, decisionCard, html } from '@highered/shared-ui'
import { requestsMessage as m, requestsText as text } from './requests-copy.js'
import { dateOf } from './requests-view.js'

/**
 * The access administrator's queue (step 8.27.37), drawn from `accessReportQueue` on the platform inbox, which the server returns
 * only to the deciding role. Each report shows the one entry the student reported and the student's own note, nothing else (no
 * student id). Uphold and Dismiss are the form's two submit buttons and need a reason and a ticked confirmation; a drafted
 * reason only fills the reason box (G-037). The person who made the access cannot decide it; the server enforces that.
 */
export const ACCESS_REASON_MIN = 10

const fact = (state, key, value, label) => html`<div><dt>${m(state, label)}</dt><dd data-access-fact="${key}">${value || m(state, 'accessReports.unstated')}</dd></div>`

export const accessReportCard = (report, state) => {
  const entry = report.entry ?? {}
  const body = html`<p class="muted" data-access-reported>${m(state, 'accessReports.reportedOn')} ${dateOf(state, report.reportedAt)}</p>
    <section aria-label="${text(state, 'accessReports.entry')}" data-access-entry><dl class="api-facts">
      ${fact(state, 'who', entry.byActorId, 'accessReports.who')}
      ${fact(state, 'what', entry.workUnitId, 'accessReports.what')}
      ${fact(state, 'why', entry.reason, 'accessReports.why')}
      ${fact(state, 'when', dateOf(state, entry.at), 'accessReports.when')}
    </dl></section>
    <section aria-label="${text(state, 'accessReports.note')}"><p class="muted">${m(state, 'accessReports.note')}</p>
      ${report.note ? html`<blockquote data-access-note>${report.note}</blockquote>` : html`<p data-access-note>${m(state, 'accessReports.noNote')}</p>`}</section>`
  const note = html`<label class="row"><input type="checkbox" name="confirm" value="yes" required /> <span>${m(state, 'accessReports.confirm')}</span></label>
    <p role="alert" data-access-error="needConfirm" hidden>${m(state, 'accessReports.needConfirm')}</p>
    <p role="alert" data-access-error="needReason" hidden>${m(state, 'accessReports.needReason')}</p>
    <p class="muted">${m(state, 'accessReports.draftNote')}</p>
    <div class="row" data-reason-drafts>
      ${button({ label: text(state, 'accessReports.draftUphold'), data: { action: 'requests-draft-reason', text: text(state, 'accessReports.draftTextUphold') } })}
      ${button({ label: text(state, 'accessReports.draftDismiss'), data: { action: 'requests-draft-reason', text: text(state, 'accessReports.draftTextDismiss') } })}
    </div>`
  return decisionCard({
    id: report.id, title: text(state, 'accessReports.card', { id: report.id }), headingLevel: 4, body,
    form: { kind: 'api-access-report', data: { id: report.id }, maxlength: 500 },
    reasonId: `reason-${report.id}`, reasonName: 'rationale', reasonLabel: text(state, 'accessReports.reasonLabel'), note,
    actions: [{ id: 'uphold', label: text(state, 'accessReports.uphold'), kind: 'approve' }, { id: 'dismiss', label: text(state, 'accessReports.dismiss'), kind: 'decline' }],
  })
}

/** Nothing is drawn for a role the server did not send the queue to. */
export const renderAccessReportQueue = (data, state) => {
  if (!Array.isArray(data?.accessReportQueue)) return ''
  const queue = data.accessReportQueue
  return html`<section class="stack" aria-labelledby="access-reports-title" data-access-reports>
    <h3 id="access-reports-title">${m(state, 'accessReports.title')}</h3>
    <p>${m(state, 'accessReports.intro')}</p>
    <p data-access-count>${m(state, 'accessReports.count', { count: queue.length })}</p>
    ${queue.length ? queue.map((report) => accessReportCard(report, state)) : html`<p data-access-empty>${m(state, 'accessReports.empty')}</p>`}
  </section>`
}

/** The decision form: the reason and the confirmation are checked before anything is sent; the server checks them again. */
export const decideAccessReport = (store, form, event) => {
  const decision = event.submitter?.value
  if (!['uphold', 'dismiss'].includes(decision)) return { ok: false, code: 'UNKNOWN_DECISION' }
  const rationale = String(form.elements.rationale?.value ?? '').trim()
  const confirmed = Boolean(form.elements.confirm?.checked)
  const fail = (code, id) => { for (const slot of form.querySelectorAll('[data-access-error]')) slot.hidden = slot.dataset.accessError !== id; return { ok: false, code } }
  if (!confirmed) return fail('CONFIRMATION_REQUIRED', 'needConfirm')
  if (rationale.replace(/\s+/g, ' ').length < ACCESS_REASON_MIN) return fail('REASON_REQUIRED', 'needReason')
  for (const slot of form.querySelectorAll('[data-access-error]')) slot.hidden = true
  return store.change(`/v1/platform/access-reports/${encodeURIComponent(form.dataset.id)}/decide`, { decision, rationale })
}
