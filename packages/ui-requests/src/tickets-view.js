import { button, createFormatters, html, statusPill, textField } from '@highered/shared-ui'
import { plainOf, requestsMessage as m, requestsText as text } from './requests-copy.js'
import { TICKET_LIMITS } from '../../../src/contracts/service-tickets.js'

/**
 * Service tickets on the Requests screen and the office queue (step 8.10.19). The student's form, their own tickets with a reference,
 * status and the office's notes, and, for the office, the queue and one opened ticket with a note and close. Ticket words are shown as
 * held (escaped); the screen holds nothing about a ticket but what the platform sent. Only view state (the open form and its words)
 * is kept in the page and is cleared with the session.
 */
const TONES = Object.freeze({ open: 'ok', 'in-progress': 'warn', closed: 'neutral' })
const STATUSES = Object.keys(TONES)
const dateOf = (state, value) => { try { return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? plainOf(createFormatters(state?.preferences ?? {}).dateTime(value)) : '' } catch { return '' } }
const officeName = (office) => String(office ?? '').replace(/[-_]+/g, ' ').replace(/^./, (first) => first.toUpperCase())
const statusOf = (ticket) => (STATUSES.includes(ticket?.status) ? ticket.status : 'open')

export const ticketUiOf = (state) => state?.viewState?.ticketUi ?? {}

/** The form a ticket pill opens: the three fields, their limits and where the ticket goes. */
export const renderTicketForm = (state, pill) => {
  const ui = ticketUiOf(state)
  if (!ui.open || ui.open !== pill?.id) return ''
  const office = officeName(pill.office)
  const error = (field) => (ui.errors?.[field] ? m(state, `ticket.error.${field}`, { max: TICKET_LIMITS[field] }) : null)
  return html`<section class="card stack" aria-labelledby="ticket-form-title" data-ticket-form="${pill.id}">
    <div class="row row--between"><h3 id="ticket-form-title">${pill.title}</h3>${statusPill({ label: text(state, 'list.tag.ticket'), tone: 'info' })}</div>
    <p class="muted">${m(state, 'ticket.goesTo', { office })}</p>
    <form data-form="service-ticket" data-type="${pill.id}" class="stack" novalidate>
      ${textField({ id: 'ticket-what', name: 'what', label: m(state, 'ticket.what'), value: ui.values?.what ?? '', rows: 1, maxlength: TICKET_LIMITS.what + 40, error: error('what'), required: true })}
      ${textField({ id: 'ticket-where', name: 'where', label: m(state, 'ticket.where'), value: ui.values?.where ?? '', rows: 1, maxlength: TICKET_LIMITS.where + 40, error: error('where'), required: true })}
      ${textField({ id: 'ticket-detail', name: 'detail', label: m(state, 'ticket.detail'), value: ui.values?.detail ?? '', rows: 3, maxlength: TICKET_LIMITS.detail + 100, hint: m(state, 'ticket.hint', { max: TICKET_LIMITS.detail }), error: error('detail') })}
      ${ui.refused ? html`<p role="alert" data-ticket-refused><span class="ds-pill ds-pill--danger">${m(state, 'ticket.error.refused', { code: String(ui.refused).slice(0, 40) })}</span></p>` : ''}
      <div class="row">${button({ label: text(state, 'ticket.send'), kind: 'primary', type: 'submit' })}${button({ label: text(state, 'ticket.cancel'), data: { action: 'ticket-cancel' } })}</div>
    </form></section>`
}

/** The notice shown once a ticket was sent: its reference and who has it. */
export const renderTicketSent = (state) => {
  const sent = ticketUiOf(state).sent
  if (!sent) return ''
  return html`<section class="card stack" role="status" data-ticket-sent="${sent.reference}">
    <div class="row row--between"><h3>${m(state, 'ticket.sent')}</h3>${statusPill({ label: text(state, 'ticket.status.open'), tone: TONES.open })}</div>
    <p><strong>${m(state, 'ticket.reference', { reference: sent.reference })}</strong></p>
    <p class="muted">${m(state, 'ticket.with', { office: officeName(sent.office) })}</p></section>`
}

const ownCard = (ticket, state) => {
  const status = statusOf(ticket), when = dateOf(state, ticket.updatedAt)
  return html`<li class="card stack" data-ticket="${ticket.id}" data-ticket-status="${status}">
    <div class="row row--between"><h3>${ticket.what}</h3>${statusPill({ label: text(state, `ticket.status.${status}`), tone: TONES[status] })}</div>
    <p class="muted" data-ticket-line>${m(state, 'ticket.with', { office: officeName(ticket.office) })}${when ? html` · ${m(state, 'ticket.updated', { when })}` : ''}</p>
    <p class="muted" data-ticket-reference>${m(state, 'ticket.reference', { reference: ticket.reference })}</p>
    ${(Array.isArray(ticket.notes) ? ticket.notes : []).map((note) => html`<p data-ticket-note>${m(state, 'ticket.noteLine', { when: dateOf(state, note.at), text: String(note.text ?? '') })}</p>`)}
  </li>`
}

/** The student's own tickets, from what the platform sent with their requests. Nothing is shown when they have none. */
export const renderOwnTickets = (data, state) => {
  const tickets = Array.isArray(data?.serviceTickets) ? data.serviceTickets : []
  if (!tickets.length) return ''
  const months = Number.isInteger(data.serviceTicketRetentionMonths) ? data.serviceTicketRetentionMonths : 12
  return html`<section class="stack" aria-labelledby="tickets-title" data-tickets>
    <h2 id="tickets-title">${m(state, 'ticket.listTitle')}</h2>
    <ul class="plain stack">${tickets.map((ticket) => ownCard(ticket, state))}</ul>
    <p class="muted" data-ticket-keep>${m(state, 'ticket.keep', { months })}</p></section>`
}

/** The office's queue (in the Decisions screen): one line per ticket and a button that opens it, which the platform records. */
export const renderTicketQueue = (data, state) => {
  const queue = data?.ticketQueue
  if (!Array.isArray(queue)) return ''
  return html`<section class="stack" aria-labelledby="ticket-queue-title" data-ticket-queue>
    <h3 id="ticket-queue-title">${m(state, 'ticket.queueTitle')}</h3>
    <p class="muted">${m(state, 'ticket.queueIntro')}</p>
    ${queue.length ? html`<ul class="plain stack">${queue.map((ticket) => {
      const status = statusOf(ticket)
      return html`<li class="card stack" data-ticket-row="${ticket.id}" data-ticket-status="${status}">
        <div class="row row--between"><h4>${ticket.what}</h4>${statusPill({ label: text(state, `ticket.status.${status}`), tone: TONES[status] })}</div>
        <p class="muted">${m(state, 'ticket.student', { id: String(ticket.studentId ?? '') })}</p>
        <p class="muted">${m(state, 'ticket.placeLine', { where: ticket.where, reference: ticket.reference })}</p>
        <div class="row">${button({ label: text(state, 'ticket.open'), attributes: { 'aria-label': text(state, 'ticket.openLabel', { reference: ticket.reference }) }, data: { action: 'ticket-read', id: ticket.id } })}</div>
      </li>`
    })}</ul>` : html`<p role="status">${m(state, 'ticket.queueEmpty')}</p>`}</section>`
}

/** One opened ticket for the office: what the student wrote, the notes so far, and a note and close. */
export const renderTicketDetail = (ticket, state) => {
  const status = statusOf(ticket), ui = ticketUiOf(state)
  const closed = status === 'closed'
  return html`<section class="card stack" aria-labelledby="ticket-detail-title" data-ticket-detail="${ticket.id}" data-ticket-status="${status}">
    <div class="row row--between"><h3 id="ticket-detail-title">${ticket.what}</h3>${statusPill({ label: text(state, `ticket.status.${status}`), tone: TONES[status] })}</div>
    <p class="muted">${m(state, 'ticket.student', { id: String(ticket.studentId ?? '') })}</p>
    <p class="muted">${m(state, 'ticket.placeLine', { where: ticket.where, reference: ticket.reference })}</p>
    <p class="muted">${m(state, 'ticket.opened', { when: dateOf(state, ticket.createdAt) })}</p>
    ${ticket.detail ? html`<p data-ticket-text>${ticket.detail}</p>` : ''}
    ${(Array.isArray(ticket.notes) ? ticket.notes : []).map((note) => html`<p data-ticket-note>${m(state, 'ticket.noteLine', { when: dateOf(state, note.at), text: String(note.text ?? '') })}</p>`)}
    ${closed ? '' : html`<form data-form="ticket-office" data-id="${ticket.id}" class="stack" novalidate>
      ${textField({ id: `ticket-note-${ticket.id}`, name: 'text', label: m(state, 'ticket.noteLabel'), rows: 3, maxlength: TICKET_LIMITS.note + 100, hint: m(state, 'ticket.noteHint'), error: ui.noteError === ticket.id ? m(state, 'ticket.error.note', { max: TICKET_LIMITS.note }) : null })}
      <div class="row">${button({ label: text(state, 'ticket.addNote'), type: 'submit', name: 'action', value: 'note' })}${button({ label: text(state, 'ticket.close'), kind: 'primary', type: 'submit', name: 'action', value: 'close' })}</div>
    </form>`}
  </section>`
}
