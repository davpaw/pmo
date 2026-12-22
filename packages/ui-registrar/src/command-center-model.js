import { requestResources } from '@highered/ui-requests'
import { PIPELINE_STAGES, countsOf, holdsOf, ownedElsewhere, selectionOf } from './enrollment-model.js'

/**
 * What the registrar command center works out before it draws (8.23.17). Every figure comes from a read the screen already has: the
 * decision inbox (connected) or the demonstration's proposals, and the enrollment pipeline (demonstration only: the platform does
 * not yet serve a whole-term pipeline, so connected it is not loaded). A figure that has not been read is `null`, never zero, and
 * the screen says so. Nothing is estimated and no threshold is invented: the rank of an attention row follows from its own facts
 * (a decision already past its due time is Critical, a hold that blocks a student now is High, a decision due later is Upcoming).
 */
/** The platform's attention items worked out from recorded events (8.23.24). Quiet: the command center draws it, not a card of its own. */
export const ATTENTION_RESOURCE = Object.freeze({ id: 'registrar-attention', label: 'Attention items from events', path: '/v1/platform/registrar/attention', quiet: true })
const EVENT_ROWS = Object.freeze({ holds: { id: 'ev-holds', route: 'enrollment' }, dropped: { id: 'ev-dropped', route: 'enrollment' }, grades: { id: 'ev-grades', route: 'record-corrections' }, integrations: { id: 'ev-integrations', route: null }, cancelled: { id: 'ev-cancelled', route: 'enrollment' }, transcripts: { id: 'ev-transcripts', route: null }, requirements: { id: 'ev-requirements', route: null } })
/** The systems the platform names that this screen has a label for; any other name is left out, so nothing the read carries is shown unreviewed. */
export const KNOWN_SYSTEMS = Object.freeze(['dining', 'parking', 'calendar', 'organizations', 'messages', 'reports', 'audiences', 'marketcircle'])
/** The event items the platform returned, as rows; null when the read has not been made. Only the known families are drawn. */
const eventsOf = (state) => {
  const held = state.resources?.[ATTENTION_RESOURCE.id], data = held?.data?.data ?? held?.data
  if (!data || !Array.isArray(data.items)) return null
  const rows = data.items.filter((item) => EVENT_ROWS[item.id] && Number.isFinite(item.count) && item.count > 0 && ['high', 'upcoming'].includes(item.rank))
    .map((item) => ({ ...EVENT_ROWS[item.id], rank: item.rank, count: item.count, days: Number.isFinite(item.windowDays) ? item.windowDays : null, earliest: null, ...(item.id === 'cancelled' ? { students: Number.isFinite(item.affectedStudents) && item.affectedStudents >= 0 ? item.affectedStudents : null } : {}), ...(item.id === 'integrations' ? { systems: (Array.isArray(item.systems) ? item.systems : []).filter((system) => KNOWN_SYSTEMS.includes(system)) } : {}) }))
  return { rows, unevaluated: Array.isArray(data.notEvaluated) ? data.notEvaluated.length : 0 }
}
const unitsOf = (proposal) => proposal.workUnitIds || proposal.steps?.map((step) => step.workUnitId) || []
const hasAny = (proposal, set) => unitsOf(proposal).some((unit) => set.has(unit))
const CORRECTION_UNITS = new Set(['highered.records.record-correction'])
const CATALOG_UNITS = new Set(['highered.catalog.release-publication'])
const SCHEDULE_UNITS = new Set(['highered.schedule-optimizer.scenario-approval', 'highered.schedule-optimizer.scheduler-handoff'])
/** Which registrar screen resolves a waiting decision: Corrections, the Publication gate or the Scenario gate, or none (it stays in the decision list). */
export const decisionAreaOf = (proposal) => (hasAny(proposal, CORRECTION_UNITS) ? 'record-corrections' : hasAny(proposal, CATALOG_UNITS) ? 'publication-gate' : hasAny(proposal, SCHEDULE_UNITS) ? 'scenario-gate' : 'other')

export const AREAS = Object.freeze(['record-corrections', 'publication-gate', 'scenario-gate', 'other'])
const RANK = Object.freeze({ critical: 0, high: 1, upcoming: 2 })

const inboxOf = (state) => {
  if (!state.remote) {
    const mine = (state.proposals ?? []).filter((item) => item.approverRole === (state.role ?? 'registrar'))
    return { loaded: true, waiting: mine.filter((item) => item.status === 'pending').map((item) => ({ id: item.id, area: 'other', dueAt: null, dueText: item.due ?? null })), recent: mine.filter((item) => item.status !== 'pending').length }
  }
  const held = state.resources?.[requestResources.inbox.id]
  const data = held?.data?.data ?? held?.data
  if (!data || !Array.isArray(data.queue)) return { loaded: false, waiting: [], recent: null }
  return {
    loaded: true, recent: Array.isArray(data.recent) ? data.recent.length : null,
    waiting: data.queue.map((item) => ({ id: item.id, area: decisionAreaOf(item), dueAt: Number.isFinite(Date.parse(item.expiresAt)) ? Date.parse(item.expiresAt) : null, dueText: null })),
  }
}

const pipelineOf = (state) => {
  if (state.remote) return { loaded: false, registered: null, notRegistered: null, holdsBlocking: null, ownHolds: null }
  const selection = selectionOf(state)
  if (!selection.loaded) return { loaded: false, registered: null, notRegistered: null, holdsBlocking: null, ownHolds: null }
  const apps = selection.applications.filter((app) => PIPELINE_STAGES.includes(app.stage)), counts = countsOf(apps)
  const holds = holdsOf(apps).filter(({ hold }) => !hold.clearedAt)
  const own = holds.filter(({ hold }) => !ownedElsewhere(hold))
  return { loaded: true, registered: counts.registered, notRegistered: apps.length - counts.registered, holdsBlocking: new Set(holds.map(({ app }) => app.id)).size, ownHolds: new Set(own.map(({ app }) => app.id)).size }
}

export const commandCenterOf = (state) => {
  const now = state.scheduleNow ? Date.parse(state.scheduleNow) : Date.now()
  const inbox = inboxOf(state), pipeline = pipelineOf(state)
  const waitingIn = (area) => inbox.waiting.filter((item) => item.area === area)
  const rows = []
  if (pipeline.ownHolds) rows.push({ id: 'holds', rank: 'high', count: pipeline.ownHolds, route: 'enrollment' })
  for (const area of AREAS) {
    const items = waitingIn(area)
    if (!items.length) continue
    const dues = items.map((item) => item.dueAt).filter(Number.isFinite).sort((a, b) => a - b)
    rows.push({ id: area, rank: dues.length && dues[0] <= now ? 'critical' : 'upcoming', count: items.length, earliest: dues[0] ?? null, route: area === 'other' ? null : area })
  }
  const events = eventsOf(state)
  if (events) rows.push(...events.rows)
  rows.sort((a, b) => RANK[a.rank] - RANK[b.rank])
  return {
    inbox, pipeline, rows, now, unevaluated: events?.unevaluated ?? null,
    scheduleDecisions: inbox.loaded ? waitingIn('scenario-gate').length : null,
    waiting: inbox.loaded ? inbox.waiting.length : null,
  }
}
