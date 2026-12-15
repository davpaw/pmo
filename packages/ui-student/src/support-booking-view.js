import { button, html, statusPill } from '@highered/shared-ui'
import { acceptanceText, acceptanceView } from './acceptance-copy.js'
import { SUPPORT_TYPES } from './support-model.js'
import { SLOT_STATES, appointmentsOf, bookingUiOf, slotsOf, upcomingOf } from './support-booking-model.js'
import { formattersFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/**
 * Booking on the connected Support screen (8.27.30): the open times the platform holds for one kind of support, a review the
 * student confirms, and the student's own appointments with reschedule and cancel (each a request the office decides). Only
 * what the platform returned is drawn; with no slot read there is nothing to offer and the screen says so. Words are in
 * support-booking-copy.js; dates and times use the shared formatters in the student's locale and time zone (G-036).
 */
const m = (state, id, values) => acceptanceView(state, id, values)
const text = (state, id, values) => acceptanceText(state, id, values)
const TONE = { requested: 'warn', confirmed: 'ok', declined: 'danger', cancelled: 'neutral' }
const WHEN = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
export const whenText = (state, instant) => plainOf(formattersFor(state).date(instant, WHEN))
const typeName = (state, type) => text(state, `support.type.${type}`)

const notice = (state, ui) => {
  const item = ui.notice
  if (!item) return ''
  if (item.kind === 'refused') {
    const key = `sbook.notice.${item.code}`, known = acceptanceText(state, key) !== key
    return html`<p role="alert" data-booking-notice="refused" data-booking-notice-code="${known ? item.code : 'other'}"><span class="ds-pill ds-pill--danger">${m(state, known ? key : 'sbook.notice.other')}</span></p>
      ${item.code === 'CONSENT_REQUIRED' ? html`<p><button type="button" class="ds-button ds-button--secondary" data-action="navigate" data-route="trust">${m(state, 'sbook.privacy')}</button></p>` : ''}`
  }
  return html`<p role="status" data-booking-notice="${item.kind}">${m(state, `sbook.notice.${item.kind}`, { type: typeName(state, item.type), when: whenText(state, item.at) })}</p>`
}

const typePicker = (state, ui) => html`<div role="group" aria-labelledby="booking-type-label" class="stack">
  <p id="booking-type-label"><strong>${m(state, 'sbook.type')}</strong></p>
  <div class="row">${SUPPORT_TYPES.map((type) => html`<button type="button" class="ds-button ds-button--${ui.type === type ? 'primary' : 'secondary'}" data-action="booking-type" data-type="${type}" aria-pressed="${String(ui.type === type)}">${typeName(state, type)}</button>`)}</div>
</div>`

const slotList = (state, ui) => {
  const read = slotsOf(state, ui.type)
  if (read.state === SLOT_STATES.loading) return html`<p role="status" data-slots-state="loading">${m(state, 'sbook.loading')}</p>`
  if (read.state === SLOT_STATES.unavailable) return html`<p role="status" data-slots-state="unavailable">${m(state, 'sbook.unavailable')}</p>`
  if (!read.slots.length) return html`<p role="status" data-slots-state="none">${m(state, 'sbook.none')}</p>`
  return html`<section class="stack" aria-labelledby="booking-slots-title" data-support-slots="${ui.type}">
    <h3 id="booking-slots-title">${m(state, 'sbook.slots', { type: typeName(state, ui.type) })}</h3>
    <ul class="plain row">${read.slots.map((slot) => html`<li data-slot-item="${slot.id}"><button type="button" class="ds-button ds-button--secondary" data-action="booking-pick" data-slot="${slot.id}"><time datetime="${slot.startAt}">${m(state, 'sbook.choose', { when: whenText(state, slot.startAt) })}</time></button></li>`)}</ul>
  </section>`
}

const find = (state, id) => appointmentsOf(state).items.find((item) => item.id === id)

const review = (state, ui) => {
  const slot = ui.slotId ? slotsOf(state, ui.type).slots.find((item) => item.id === ui.slotId) : null
  const appointment = ui.appointmentId ? find(state, ui.appointmentId) : null
  let lines
  if (ui.mode === 'book' && slot) lines = [m(state, 'sbook.review.line', { type: typeName(state, ui.type), when: whenText(state, slot.startAt) }), m(state, 'sbook.review.next')]
  else if (ui.mode === 'reschedule' && slot && appointment) lines = [m(state, 'sbook.review.reschedule', { type: typeName(state, appointment.type), from: whenText(state, appointment.slot.startAt), when: whenText(state, slot.startAt) }), m(state, 'sbook.review.rescheduleNext')]
  else if (['cancel', 'withdraw'].includes(ui.mode) && appointment) lines = [m(state, `sbook.review.${ui.mode}`, { type: typeName(state, appointment.type), when: whenText(state, appointment.slot.startAt) }), m(state, `sbook.review.${ui.mode}Next`)]
  if (!lines) return null
  return html`<section class="card stack" role="group" aria-labelledby="booking-review-title" data-booking-review="${ui.mode}">
    <h3 id="booking-review-title">${m(state, 'sbook.review.title')}</h3>
    <p>${lines[0]}</p><p class="muted">${lines[1]}</p>
    <div class="row">
      ${button({ label: text(state, 'sbook.confirm'), kind: 'primary', data: { action: 'booking-confirm' } })}
      ${button({ label: text(state, 'sbook.back'), data: { action: 'booking-back' } })}
    </div>
  </section>`
}

const appointmentRow = (state, item) => {
  const when = whenText(state, item.slot.startAt), type = typeName(state, item.type), active = ['requested', 'confirmed'].includes(item.status)
  return html`<li class="stack" data-appointment="${item.id}" data-appointment-status="${item.status}">
    <div class="row row--between"><strong><time datetime="${item.slot.startAt}">${m(state, 'sappt.item', { type, when })}</time></strong>${statusPill({ label: text(state, `sappt.status.${item.status}`), tone: TONE[item.status] ?? 'neutral' })}</div>
    ${item.pending ? html`<p role="status" data-appointment-pending="${item.pending.kind}">${item.pending.kind === 'reschedule' ? m(state, 'sappt.pending.reschedule', { when: whenText(state, item.pending.slot.startAt) }) : m(state, 'sappt.pending.cancel')}</p>` : ''}
    ${active && !item.pending ? html`<div class="row">
      ${item.status === 'confirmed' ? button({ label: text(state, 'sappt.reschedule', { type, when }), data: { action: 'booking-reschedule', appointment: item.id } }) : ''}
      ${button({ label: text(state, item.status === 'confirmed' ? 'sappt.cancel' : 'sappt.withdraw', { type, when }), data: { action: 'booking-cancel', appointment: item.id } })}
    </div>` : ''}
  </li>`
}

const appointments = (state) => {
  const read = appointmentsOf(state), upcoming = upcomingOf(state), earlier = read.items.filter((item) => !upcoming.includes(item))
  return html`<section class="card stack" aria-labelledby="appointments-title" data-support-appointments>
    <h2 id="appointments-title">${m(state, 'sappt.title')}</h2>
    ${read.state === SLOT_STATES.loading ? html`<p role="status">${m(state, 'sappt.loading')}</p>`
      : read.state === SLOT_STATES.unavailable ? html`<p role="status" data-appointments-state="unavailable">${m(state, 'sappt.unavailable')}</p>`
      : upcoming.length === 0 ? html`<p data-appointments-state="none">${m(state, 'sappt.none')}</p>`
      : html`<ul class="plain stack">${upcoming.map((item) => appointmentRow(state, item))}</ul>`}
    ${earlier.length ? html`<h3>${m(state, 'sappt.past.title')}</h3><ul class="plain stack">${earlier.map((item) => appointmentRow(state, item))}</ul>` : ''}
  </section>`
}

/** The booking section and the student's appointments. Only drawn connected: the demonstration holds no slots. */
export const renderSupportBooking = (state) => {
  if (!state.resources) return ''
  const ui = bookingUiOf(state), shown = review(state, ui)
  return html`<section class="card stack" aria-labelledby="booking-title" data-support-booking>
    <h2 id="booking-title">${m(state, 'sbook.title')}</h2>
    <p>${m(state, 'sbook.intro')}</p>
    ${notice(state, ui)}
    ${shown ?? html`${ui.mode === 'reschedule' ? html`<p>${button({ label: text(state, 'sbook.back'), data: { action: 'booking-back' } })}</p>` : typePicker(state, ui)}${slotList(state, ui)}`}
  </section>${appointments(state)}`
}

/** The student's upcoming support appointments on the connected Schedule, with whether the office has accepted each. Nothing is drawn when there are none or the read failed. */
export const renderScheduleAppointments = (state) => {
  const items = upcomingOf(state)
  if (!items.length) return ''
  return html`<section class="card stack" aria-labelledby="schedule-appointments-title" data-schedule-appointments>
    <h3 id="schedule-appointments-title">${m(state, 'sappt.scheduleTitle')}</h3>
    <p class="muted">${m(state, 'sappt.scheduleNote')}</p>
    <ul class="plain stack">${items.map((item) => html`<li data-schedule-appointment="${item.id}"><div class="row row--between"><strong><time datetime="${item.slot.startAt}">${m(state, 'sappt.item', { type: typeName(state, item.type), when: whenText(state, item.slot.startAt) })}</time></strong>${statusPill({ label: text(state, `sappt.status.${item.status}`), tone: TONE[item.status] ?? 'neutral' })}</div></li>`)}</ul>
  </section>`
}
