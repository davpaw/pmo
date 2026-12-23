import { definePart } from '@highered/ui-kernel'
import { campusLifeData } from './data.js'

export const EVENT_GROUPS = Object.freeze(['open', 'full', 'draft'])
/** A draft that is still not open this many days before it starts is stale. The events data has no last-changed date. */
export const STALE_DRAFT_DAYS = 14
const DAY = 86400000
const FULL = /\b(full|lleno|llenos|llena|llenas|capacity|capacidad|waitlist)\b/i
const STALE = /\b(draft|drafts|stale|changed|borrador|borradores|atrasado|atrasados|cambiado)\b/i

/** Every event from the service's own table with the RSVP count; nothing is added that the table does not hold. */
export const eventRows = () => {
  const service = campusLifeData()
  const now = Date.parse(service.asOf)
  const rsvps = new Map()
  for (const row of service.tables.eventRsvps ?? []) rsvps.set(row.eventId, (rsvps.get(row.eventId) ?? 0) + 1)
  return service.tables.events.map((event) => {
    const days = Math.floor((Date.parse(event.startsAt) - now) / DAY)
    return { id: event.id, name: event.name, startsAt: event.startsAt, capacity: event.capacity, status: event.status, registered: rsvps.get(event.id) ?? 0, days, stale: event.status === 'draft' && days <= STALE_DRAFT_DAYS }
  }).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

/** The answer to a question about full events or stale drafts, as event ids the screen can name. */
export const answerEventQuestion = (text) => {
  const rows = eventRows()
  if (FULL.test(text)) return { kind: 'full', ids: rows.filter((row) => row.status === 'full' && row.days >= 0 && row.days < 7).map((row) => row.id) }
  if (STALE.test(text)) return { kind: 'stale', ids: rows.filter((row) => row.stale).map((row) => row.id) }
  return { kind: 'unknown', ids: [] }
}

/**
 * What the moderator is looking at on the Events screen: which group of events is open, the answer to a question, and a change
 * the assistant proposed. A proposal changes nothing: the request is recorded only after the moderator confirms it, and the
 * event itself changes only where the events work unit applies it.
 */
export const eventsPart = definePart({
  id: 'campus-events-review',
  state: () => ({ evGroup: null, evAnswer: null, evProposal: null, evRecorded: null }),
  onRoleChange: () => ({ evGroup: null, evAnswer: null, evProposal: null, evRecorded: null }),
  actions: (ctx) => ({
    showEventGroup(group) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      if (!EVENT_GROUPS.includes(group)) return { ok: false, code: 'UNKNOWN_GROUP' }
      ctx.set({ evGroup: ctx.get().evGroup === group ? null : group })
      return { ok: true }
    },
    askAboutEvents(question) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      const answer = answerEventQuestion(String(question ?? '').slice(0, 200))
      ctx.set({ evAnswer: answer, evProposal: null, evRecorded: null })
      return { ok: true, kind: answer.kind }
    },
    proposeEventChange(eventId, change) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      const event = eventRows().find((row) => row.id === eventId)
      if (!event || !['open', 'capacity'].includes(change)) return { ok: false, code: 'UNKNOWN_EVENT' }
      if ((change === 'open' && event.status !== 'draft') || (change === 'capacity' && event.status !== 'full')) return { ok: false, code: 'CHANGE_NOT_APPLICABLE' }
      ctx.set({ evProposal: { eventId, change }, evRecorded: null })
      return { ok: true }
    },
    confirmEventChange(confirmed) {
      if (!ctx.can('announce.draft')) return ctx.denied()
      const proposal = ctx.get().evProposal
      if (!proposal) return { ok: false, code: 'NO_PROPOSAL' }
      if (confirmed !== true) { ctx.set({ evProposal: null }); return { ok: true, cancelled: true } }
      if (ctx.degraded()) return ctx.paused()
      ctx.set({ evProposal: null, evRecorded: proposal, ...ctx.record(`events.${proposal.change}_requested`, proposal.eventId, proposal.change === 'open' ? `Opening draft event ${proposal.eventId} requested` : `More capacity for event ${proposal.eventId} requested`), ...ctx.flash('Request recorded') })
      return { ok: true }
    },
  }),
  bindings: {
    click: {
      'event-group': (store, el) => store.showEventGroup(el.dataset.group),
      'event-ask': (store, el) => store.askAboutEvents(el.dataset.question),
      'event-propose': (store, el) => store.proposeEventChange(el.dataset.event, el.dataset.change),
      'event-confirm': (store) => store.confirmEventChange(true),
      'event-cancel': (store) => store.confirmEventChange(false),
    },
    submit: { 'event-question': (store, form) => store.askAboutEvents(new FormData(form).get('question')) },
  },
})
