import { randomInt } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { DEFAULT_RETENTION_MONTHS, SERVICE_TICKET_UNIT, TICKET_LIMITS, ticketInputProblems, ticketSettingsProblems, ticketText } from '../../../src/contracts/service-tickets.js'

/**
 * Service tickets (step 8.10.19), kept by the platform.
 *
 * A student raises a ticket on a type the college published (kind ticket); it goes to the one office that type names. Only that
 * student and staff whose role the college mapped to that office read it. Anyone else is answered as if it does not exist, and the
 * attempt is audited. Every read is audited with who read it and for which office; the audit never holds the ticket's text. The
 * office reads, notes (the student sees the note) and closes. A closed ticket is removed once the college's retention period has
 * passed (12 months when setup set none); removal is audited by count. No model reads a ticket: nothing here is reachable by an
 * agent or a model route (G-006).
 */
export const SERVICE_TICKETS_KEY = 'service-tickets-v1'
const MAX_TICKETS = 20000
const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export class ServiceTicketError extends Error {
  constructor(message, code = 'SERVICE_TICKET_INVALID', status = 400) { super(message); this.name = 'ServiceTicketError'; this.code = code; this.status = status }
}

const addMonths = (iso, months) => { const date = new Date(iso); date.setUTCMonth(date.getUTCMonth() + months); return date.getTime() }

export const createServiceTicketStore = ({ storage, audit = null, now = () => new Date().toISOString(), requestTypes, key = SERVICE_TICKETS_KEY } = {}) => {
  if (!storage || !requestTypes) throw new TypeError('createServiceTicketStore needs storage and the request types.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return { tickets: [], settings: { offices: {}, retentionMonths: DEFAULT_RETENTION_MONTHS }, serial: 0 }
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new ServiceTicketError('The service ticket store is unreadable. Restore it from backup before starting.', 'SERVICE_TICKET_STORE_CORRUPT', 500) }
    if (!parsed || !Array.isArray(parsed.tickets) || typeof parsed.settings !== 'object') throw new ServiceTicketError('The service ticket store is not in the expected shape.', 'SERVICE_TICKET_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()
  const save = () => storage.setItem(key, JSON.stringify(state))
  const record = (type, actor, ticket, payload = {}) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'service-ticket', id: ticket?.id ?? 'none' }], actor: { kind: 'person', id: actor.id }, at: now(), payload: { workUnitId: SERVICE_TICKET_UNIT, ...(ticket ? { office: ticket.office, status: ticket.status } : {}), ...payload } }),
  })
  const rolesOf = (office) => state.settings.offices[office] ?? []
  const staffOf = (actor, ticket) => (actor.roles ?? []).some((role) => rolesOf(ticket.office).includes(role))
  const officesFor = (actor) => Object.keys(state.settings.offices).filter((office) => (actor.roles ?? []).some((role) => state.settings.offices[office].includes(role)))
  const ownView = (ticket) => ({ id: ticket.id, reference: ticket.reference, typeId: ticket.typeId, office: ticket.office, status: ticket.status, what: ticket.what, where: ticket.where, detail: ticket.detail, notes: ticket.notes.map((note) => ({ at: note.at, text: note.text })), createdAt: ticket.createdAt, updatedAt: ticket.updatedAt, closedAt: ticket.closedAt })
  const staffView = (ticket) => ({ ...ownView(ticket), studentId: ticket.studentId })
  const purge = () => {
    const at = Date.parse(now()), months = state.settings.retentionMonths
    const keep = state.tickets.filter((ticket) => !(ticket.status === 'closed' && ticket.closedAt && addMonths(ticket.closedAt, months) <= at))
    const removed = state.tickets.length - keep.length
    if (removed) {
      state = { ...state, tickets: keep }
      save()
      audit?.append({ event: createEvent({ type: 'service_ticket.purged', entityRefs: [{ type: 'service-ticket', id: 'retention' }], actor: { kind: 'system', id: 'service-tickets' }, at: now(), payload: { workUnitId: SERVICE_TICKET_UNIT, removed, retentionMonths: months } }) })
    }
    return removed
  }
  /** A ticket the actor may read, or throws as if it does not exist (and audits the refusal). */
  const readable = (actor, id) => {
    const ticket = state.tickets.find((item) => item.id === id)
    const own = ticket && ticket.studentId === actor.id
    if (!ticket || !(own || staffOf(actor, ticket))) {
      record('service_ticket.denied', actor, null, { code: 'NOT_FOUND' })
      throw new ServiceTicketError('No ticket with that id is yours to read.', 'SERVICE_TICKET_NOT_FOUND', 404)
    }
    return { ticket, own }
  }
  const touch = (ticket) => { ticket.updatedAt = now() }

  return {
    settings() { return structuredClone(state.settings) },
    /** An institution admin sets which staff roles read each office's tickets and how long closed tickets are kept. */
    configure({ offices, retentionMonths = DEFAULT_RETENTION_MONTHS }, actorId) {
      const problems = ticketSettingsProblems({ offices, retentionMonths })
      if (problems.length) throw new ServiceTicketError(`The ticket settings were not saved: ${problems.slice(0, 5).join(' ')}`, 'SERVICE_TICKET_SETTINGS_INVALID', 400)
      state = { ...state, settings: { offices: structuredClone(offices), retentionMonths } }
      save()
      audit?.append({ event: createEvent({ type: 'service_ticket.settings_changed', entityRefs: [{ type: 'institution', id: 'service-tickets' }], actor: { kind: 'person', id: actorId }, at: now(), payload: { offices: Object.keys(offices).length, retentionMonths } }) })
      purge()
      return { offices: Object.keys(offices).length, retentionMonths }
    },
    /** Staff roles that read any office's tickets. */
    staffRoles() { return [...new Set(Object.values(state.settings.offices).flat())] },
    create(actor, input) {
      const problems = ticketInputProblems(input)
      if (problems.length) throw new ServiceTicketError(problems[0], 'SERVICE_TICKET_INVALID', 400)
      const type = requestTypes.active().find((item) => item.id === input.typeId && item.kind === 'ticket')
      if (!type) throw new ServiceTicketError('The college has no ticket of that kind.', 'SERVICE_TICKET_TYPE_UNKNOWN', 404)
      if (!rolesOf(type.office).length) throw new ServiceTicketError('No staff are set up to read tickets for this office yet, so it was not sent.', 'SERVICE_TICKET_OFFICE_NOT_CONNECTED', 409)
      purge()
      if (state.tickets.filter((item) => item.studentId === actor.id && item.status !== 'closed').length >= TICKET_LIMITS.openPerStudent) throw new ServiceTicketError('You have too many open tickets. Wait for one to close.', 'SERVICE_TICKET_LIMIT', 429)
      if (state.tickets.length >= MAX_TICKETS) throw new ServiceTicketError('The ticket store is full.', 'SERVICE_TICKET_FULL', 507)
      let reference
      do reference = `T-${Array.from({ length: 6 }, () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)]).join('')}`
      while (state.tickets.some((item) => item.reference === reference))
      const at = now()
      const serial = state.serial + 1
      const ticket = { id: `st-${String(serial).padStart(6, '0')}`, reference, typeId: type.id, office: type.office, studentId: actor.id, status: 'open', what: ticketText(input.what, TICKET_LIMITS.what), where: ticketText(input.where, TICKET_LIMITS.where), detail: ticketText(input.detail ?? '', TICKET_LIMITS.detail) ?? '', notes: [], createdAt: at, updatedAt: at, closedAt: null }
      state = { ...state, serial, tickets: [...state.tickets, ticket] }
      save()
      record('service_ticket.created', actor, ticket, { typeId: ticket.typeId })
      return ownView(ticket)
    },
    /** The student's own tickets, newest first. A person reading their own list is not an access to audit; opening one ticket is. */
    listOwn(actor) {
      purge()
      return state.tickets.filter((item) => item.studentId === actor.id).slice().reverse().map(ownView)
    },
    /** The tickets of the offices this person's roles read (one audited read). */
    queue(actor) {
      purge()
      const offices = officesFor(actor)
      if (!offices.length) return []
      const rows = state.tickets.filter((item) => offices.includes(item.office)).slice().reverse()
      record('service_ticket.listed', actor, null, { count: rows.length, as: 'office', offices })
      return rows.map(staffView)
    },
    read(actor, id) {
      purge()
      const { ticket, own } = readable(actor, id)
      record('service_ticket.read', actor, ticket, { as: own ? 'student' : 'office' })
      return own && !staffOf(actor, ticket) ? ownView(ticket) : staffView(ticket)
    },
    note(actor, id, text) {
      const { ticket } = readable(actor, id)
      if (!staffOf(actor, ticket)) throw new ServiceTicketError('Only the owning office adds a note.', 'ROLE_REQUIRED', 403)
      const body = ticketText(text, TICKET_LIMITS.note)
      if (body === null) throw new ServiceTicketError(`A note is up to ${TICKET_LIMITS.note} characters.`, 'SERVICE_TICKET_INVALID', 400)
      if (ticket.status === 'closed') throw new ServiceTicketError('This ticket is closed.', 'SERVICE_TICKET_CLOSED', 409)
      ticket.notes.push({ at: now(), text: body })
      ticket.status = 'in-progress'
      touch(ticket); save()
      record('service_ticket.noted', actor, ticket)
      return staffView(ticket)
    },
    close(actor, id, text) {
      const { ticket } = readable(actor, id)
      if (!staffOf(actor, ticket)) throw new ServiceTicketError('Only the owning office closes a ticket.', 'ROLE_REQUIRED', 403)
      if (ticket.status === 'closed') throw new ServiceTicketError('This ticket is already closed.', 'SERVICE_TICKET_CLOSED', 409)
      if (text !== undefined && text !== '') {
        const body = ticketText(text, TICKET_LIMITS.note)
        if (body === null) throw new ServiceTicketError(`A note is up to ${TICKET_LIMITS.note} characters.`, 'SERVICE_TICKET_INVALID', 400)
        ticket.notes.push({ at: now(), text: body })
      }
      ticket.status = 'closed'; ticket.closedAt = now()
      touch(ticket); save()
      record('service_ticket.closed', actor, ticket)
      return staffView(ticket)
    },
    purge,
    /** Counts only, for the pilot's own tests and the retention check. */
    count() { return state.tickets.length },
  }
}
