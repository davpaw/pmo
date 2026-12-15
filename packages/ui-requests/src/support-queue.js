import { button, createFormatters, decisionCard, html, raw } from '@highered/shared-ui'
import { requestsMessage as m, requestsText as text, plainOf } from './requests-copy.js'

/**
 * Support appointment requests in the Decisions screen (step 8.27.41). The platform returns `supportAppointmentQueue` only
 * to the role that decides: the advisor gets advising requests, the support coach learning-center and tutoring requests.
 * Each card shows the request and the time, never the student's other records. Accept and decline are one form: the deciding
 * person ticks a confirmation, a decline needs a reason, and a drafted reason only fills the box (G-037). Nothing is
 * recorded until the form is submitted; the server checks the same rules again.
 */
const TYPES = ['advising', 'learning-center', 'tutoring']
const CHANGES = ['book', 'reschedule', 'cancel']
const timeOf = (state, value) => { try { return plainOf(createFormatters(state?.preferences ?? {}).dateTime(value)) } catch { return '' } }
export const supportUiOf = (state) => state?.viewState?.supportUi ?? {}

export const supportCard = (item, state, error) => {
  const type = TYPES.includes(item.type) ? item.type : null, change = CHANGES.includes(item.change) ? item.change : 'book'
  const id = `support-${item.id}`
  const range = (slot) => ({ start: timeOf(state, slot?.startAt), end: timeOf(state, slot?.endAt) })
  return decisionCard({
    id, title: type ? m(state, `support.type.${type}`) : item.type, headingLevel: 4, withForm: false,
    body: html`<div data-support-request="${item.id}" data-support-type="${item.type}" data-support-change="${change}">
      <p>${m(state, `support.change.${change}`)}</p>
      <dl class="api-facts">
        <div><dt>${m(state, 'support.student', { id: item.studentId })}</dt><dd>${m(state, 'support.slot', range(item.slot))}</dd></div>
        ${item.from ? html`<div><dt>${m(state, 'support.from', range(item.from))}</dt></div>` : ''}
        ${item.requestedAt ? html`<div><dt>${m(state, 'support.requested', { when: timeOf(state, item.requestedAt) })}</dt></div>` : ''}
      </dl>
      <form class="stack" data-form="support-decide" data-id="${item.id}">
        <label for="reason-${id}">${m(state, 'support.reasonLabel')}</label>
        <textarea id="reason-${id}" name="rationale" rows="3" maxlength="500"></textarea>
        <p class="muted">${m(state, 'support.draftNote')}</p>
        <div class="row">${button({ label: text(state, 'support.draftDecline'), data: { action: 'requests-draft-reason', text: text(state, 'support.draftText') } })}</div>
        <label><input type="checkbox" name="confirmed" value="yes" />${m(state, 'support.confirm')}</label>
        ${error ? html`<p role="alert" data-support-error="${error}">${m(state, `support.error.${error}`)}</p>` : ''}
        <div class="row">
          ${button({ label: text(state, 'support.accept'), kind: 'approve', type: 'submit', name: 'decision', value: 'accept' })}
          ${button({ label: text(state, 'support.decline'), kind: 'decline', type: 'submit', name: 'decision', value: 'decline' })}
        </div></form></div>`,
  })
}

/** The section, or nothing when the platform did not send the queue (this person does not decide support requests). */
export const renderSupportQueue = (data, state) => {
  const queue = data?.supportAppointmentQueue
  if (!Array.isArray(queue)) return ''
  const ui = supportUiOf(state)
  return html`<section class="stack" aria-labelledby="support-queue-title" data-support-queue>
    <h3 id="support-queue-title">${m(state, 'support.heading')}</h3>
    <p data-support-count>${m(state, 'support.count', { count: queue.length })}</p>
    <p class="muted">${m(state, 'support.scope')}</p>
    ${queue.map((item) => supportCard(item, state, ui.error?.id === item.id ? ui.error.code : ''))}</section>`
}

export const supportQueueBindings = {
  submit: {
    'support-decide': (store, form, event) => {
      const decision = event.submitter?.value
      if (!['accept', 'decline'].includes(decision)) return
      const id = form.dataset.id
      const reason = String(form.elements.rationale?.value ?? '').trim()
      const refuse = (code) => { store.setViewState({ supportUi: { error: { id, code } } }); return { ok: false, code } }
      if (!form.elements.confirmed?.checked) return refuse('confirm')
      if (decision === 'decline' && !reason) return refuse('reason')
      store.setViewState({ supportUi: {} })
      return store.change(`/v1/platform/support-appointments/${encodeURIComponent(id)}/decide`, { decision, confirmed: true, ...(decision === 'decline' ? { reason } : {}) })
    },
  },
}
