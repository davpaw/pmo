import { button, eyebrow, html, raw, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { NEED_MAX, SUPPORT_TYPES, casesOf, emptySupportUi, supportRequestsOf } from './support-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'
import { renderSupportBooking } from './support-booking-view.js'

/**
 * The Support screen: the kinds of support as real choices with who helps, the student's own words turned into a suggested
 * kind they can change, a choice of what to share, a review before anything is sent, and the student's support requests. No
 * time is offered or implied: the office agrees one after the student confirms (connected, the open times come from the platform and booking is in support-booking-view.js, 8.27.30).
 * Connected, the draft lives in the host's view state and the requests are the platform's proposals; in the demonstration
 * both are local. Words are in support-copy.js and dates use the shared formatters (G-036).
 */
const TONE = { awaiting_approval: 'warn', approved: 'ok', rejected: 'danger', executed: 'ok', expired: 'neutral', other: 'neutral' }
const m = (state, id, values) => acceptanceView(state, id, values)
const text = (state, id, values) => acceptanceText(state, id, values)
export const supportUiOf = (state) => ({ ...emptySupportUi(), ...(state.resources ? state.viewState?.supportUi : state.supportUi) })
const dateText = (state, value) => (value ? plainOf(formattersFor(state).date(value, { dateStyle: 'long' })) : '')

const notice = (state, ui) => {
  if (!ui.notice) return ''
  if (ui.notice.kind === 'sent') return html`<p role="status" data-support-notice="sent">${m(state, 'support.sent')}</p>`
  if (ui.notice.kind === 'sentDemo') return html`<p role="status" data-support-notice="sent">${m(state, 'support.sentDemo')}</p>`
  const key = `support.reason.${ui.notice.code}`, known = acceptanceText(state, key) !== key
  return html`<p role="alert" data-support-notice="refused"><span class="ds-pill ds-pill--danger">${m(state, 'support.error.refused', { reason: text(state, known ? key : 'support.reason.other') })}</span></p>`
}

const errorLine = (state, ui) => ui.errors?.form ? html`<p id="support-error" role="alert"><span class="ds-pill ds-pill--danger">${m(state, `support.error.${ui.errors.form}`, { max: NEED_MAX })}</span></p>` : ''

const form = (state, ui) => html`<form data-form="support-request" class="stack" novalidate>
  <fieldset class="stack" aria-describedby="${ui.errors?.form ? 'support-error' : ''}">
    <legend><h2>${m(state, 'support.types')}</h2></legend>
    <ul class="plain grid">${SUPPORT_TYPES.map((type) => html`<li class="card" data-support-type="${type}">
      <label><input type="radio" name="type" value="${type}" ${ui.type === type ? raw('checked') : ''} /> <strong>${m(state, `support.type.${type}`)}</strong></label>
      <p>${m(state, `support.type.${type}.desc`)}</p>
      <p class="muted">${m(state, 'support.who', { who: text(state, `support.type.${type}.who`) })}</p>
    </li>`)}</ul>
  </fieldset>
  <section class="stack" aria-labelledby="support-say-title">
    <h2 id="support-say-title">${m(state, 'support.say.title')}</h2>
    <label for="support-need">${m(state, 'support.say.label')}</label>
    <textarea id="support-need" name="need" rows="4" maxlength="${NEED_MAX + 200}" aria-describedby="support-need-hint">${ui.need}</textarea>
    <p class="muted" id="support-need-hint">${m(state, 'support.say.hint', { max: NEED_MAX })}</p>
    ${ui.suggestion === null || ui.suggestion === undefined ? '' : ui.suggestion
      ? html`<p role="status" data-support-suggestion="${ui.suggestion}">${m(state, 'support.suggest.found', { type: text(state, `support.type.${ui.suggestion}`) })}</p>`
      : html`<p role="status" data-support-suggestion="none">${m(state, 'support.suggest.none')}</p>`}
    <label><input type="checkbox" name="share" ${ui.share ? raw('checked') : ''} aria-describedby="support-share-hint" /> ${m(state, 'support.share.label')}</label>
    <p class="muted" id="support-share-hint">${m(state, 'support.share.hint')}</p>
  </section>
  ${errorLine(state, ui)}
  <div class="row">
    ${button({ label: text(state, 'support.say.button'), type: 'submit', name: 'step', value: 'suggest' })}
    ${button({ label: text(state, 'support.review.button'), kind: 'primary', type: 'submit', name: 'step', value: 'review' })}
  </div>
</form>`

const review = (state, ui) => html`<section class="card stack" role="group" aria-labelledby="support-review-title" data-support-review>
  <h2 id="support-review-title">${m(state, 'support.review.title')}</h2>
  <p>${m(state, 'support.review.type', { type: text(state, `support.type.${ui.type}`) })}</p>
  <p>${ui.share && ui.need.trim() ? m(state, 'support.review.shared', { need: ui.need.trim() }) : m(state, 'support.review.notShared')}</p>
  <p class="muted">${m(state, 'support.review.next')}</p>
  <div class="row">
    ${button({ label: text(state, 'support.send'), kind: 'primary', data: { action: 'support-send' } })}
    ${button({ label: text(state, 'support.edit'), data: { action: 'support-edit' } })}
  </div>
</section>`

const requests = (state) => {
  const items = supportRequestsOf(state)
  return html`<section class="card stack" aria-labelledby="support-requests-title" data-support-requests>
    <h2 id="support-requests-title">${m(state, 'support.requests.title')}</h2>
    ${items.length === 0 ? html`<p>${m(state, 'support.requests.none')}</p>` : html`<ul class="plain">${items.map((item) => html`<li data-support-request="${item.id}">
      ${m(state, 'support.requests.item', { date: dateText(state, item.at) })}
      ${statusPill({ label: text(state, `support.status.${item.status}`), tone: TONE[item.status] ?? 'neutral' })}
      <span class="muted">${m(state, 'support.requests.noTime')}</span></li>`)}</ul>`}
  </section>`
}

const cases = (state) => {
  const items = casesOf(state)
  return items.length === 0 ? '' : html`<section class="card stack" aria-labelledby="support-cases-title" data-support-cases>
    <h2 id="support-cases-title">${m(state, 'support.cases.title')}</h2>
    <ul class="plain">${items.map((item) => html`<li>${m(state, 'support.cases.item', { category: item.category, status: item.status, owner: item.owner })}</li>`)}</ul>
  </section>`
}

export const renderAcademicSupport = (state) => {
  const ui = supportUiOf(state)
  return html`<div class="stack" data-support>
    <header>${eyebrow({ text: text(state, 'support.eyebrow') })}<h1>${m(state, 'support.title')}</h1><p>${m(state, 'support.intro')}</p></header>
    ${notice(state, ui)}
    ${renderSupportBooking(state)}
    ${ui.confirm && ui.type ? review(state, ui) : form(state, ui)}
    ${requests(state)}
    ${cases(state)}
  </div>`
}
