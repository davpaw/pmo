import { INTEGRATION_FAILED } from './integration-events.js'
import { REGISTRATION_EVENT_TYPES } from './registration-events.js'

/**
 * The registrar's attention items, worked out from the events the platform has recorded (step 8.23.24; decision in step 8.23.20).
 * Each event family is evaluated only as far as a published policy allows: none is published for these families yet, so every item is
 * record-and-monitor and names the version the event itself carried. Automatic resolution is off for every family. The read counts and
 * names no student. A family with no event source yet is listed as not evaluated, with the step that adds it, so an empty list never
 * reads as "nothing is wrong".
 *
 * Rank follows each item's own facts: a hold that blocks registration and has not been removed is High (it blocks a student now);
 * a course dropped, a grade amended or an integration that failed in the window has no due time and is Upcoming. An integration item
 * counts the systems that failed and names them (a system, never a record).
 */
export const ATTENTION_WINDOW_DAYS = 30
/**
 * Whether a family may ever be resolved automatically (step 8.23.27, decided 2026-12-21): none may. Each family fails at least one limit
 * recorded in step 8.23.20: no registrar policy is published for any of them, so none is delegated to the registrar's office; a hold
 * decides who may register, a dropped course and an amended grade bear on aid, standing and graduation, and an integration failure has
 * nothing to resolve; and no pause control or reversal window exists. A family turns automatic only by a later plan change that names the
 * published policy, the reversal window and the pause control, and that changes this table and its test together. The value is read from
 * here, never from an event, a request or a setting.
 */
export const AUTOMATIC_RESOLUTION = Object.freeze({ holds: false, dropped: false, grades: false, integrations: false, cancelled: false, transcripts: false, requirements: false })
const disposition = (id) => (AUTOMATIC_RESOLUTION[id] === true ? 'automatic' : 'record-and-monitor')
export const ATTENTION_FAMILIES = Object.freeze([
  { id: 'holds', type: REGISTRATION_EVENT_TYPES.holdPlaced },
  { id: 'dropped', type: REGISTRATION_EVENT_TYPES.courseDropped },
  { id: 'grades', type: REGISTRATION_EVENT_TYPES.gradeAmended },
  { id: 'integrations', type: INTEGRATION_FAILED },
  { id: 'cancelled', type: REGISTRATION_EVENT_TYPES.sectionCancelled },
  { id: 'transcripts', type: REGISTRATION_EVENT_TYPES.transferArrived },
  { id: 'requirements', type: REGISTRATION_EVENT_TYPES.requirementChanged },
])
// Every event family the registrar's attention items name is evaluated now (steps 8.23.24 to 8.23.31); a later family is listed here until it has a source.
export const NOT_EVALUATED = Object.freeze([])

const DAY = 86400000
const holdKey = (event) => `${event.entityRefs.find((ref) => ref.type === 'student')?.id}|${event.entityRefs.find((ref) => ref.type === 'hold')?.id}`
const versionOf = (event) => (event.policyVersions?.[0] ? { id: event.policyVersions[0].id ?? event.policyVersions[0].policyId, version: event.policyVersions[0].version } : null)

/** `events` are ledger events, oldest first. */
export const attentionOf = (events, { now = Date.now(), days = ATTENTION_WINDOW_DAYS } = {}) => {
  const since = now - days * DAY, items = []
  const active = new Map()
  for (const event of events) {
    if (event.type === REGISTRATION_EVENT_TYPES.holdPlaced && event.payload?.blocksRegistration === true) active.set(holdKey(event), event)
    else if (event.type === REGISTRATION_EVENT_TYPES.holdRemoved) active.delete(holdKey(event))
  }
  if (active.size) {
    const list = [...active.values()]
    items.push({ id: 'holds', event: REGISTRATION_EVENT_TYPES.holdPlaced, rank: 'high', count: new Set(list.map((event) => event.entityRefs.find((ref) => ref.type === 'student')?.id)).size, latestAt: list.map((event) => event.at).sort().at(-1), policy: versionOf(list.at(-1)), evaluation: disposition('holds') })
  }
  for (const family of ATTENTION_FAMILIES.filter((item) => item.id !== 'holds')) {
    const recent = events.filter((event) => event.type === family.type && Date.parse(event.at) >= since)
    if (family.id === 'integrations' && recent.length) {
      items.push({ id: family.id, event: family.type, rank: 'upcoming', count: new Set(recent.map((event) => event.payload?.system)).size, systems: [...new Set(recent.map((event) => event.payload?.system))].sort(), windowDays: days, latestAt: recent.map((event) => event.at).sort().at(-1), policy: null, evaluation: disposition(family.id) })
      continue
    }
    if (family.id === 'cancelled' && recent.length) {
      items.push({ id: family.id, event: family.type, rank: 'upcoming', count: recent.length, affectedStudents: recent.reduce((sum, event) => sum + (Number.isFinite(event.payload?.affectedStudents) ? event.payload.affectedStudents : 0), 0), windowDays: days, latestAt: recent.map((event) => event.at).sort().at(-1), policy: versionOf(recent.at(-1)), evaluation: disposition(family.id) })
      continue
    }
    if (recent.length) items.push({ id: family.id, event: family.type, rank: 'upcoming', count: recent.length, windowDays: days, latestAt: recent.map((event) => event.at).sort().at(-1), policy: versionOf(recent.at(-1)), evaluation: disposition(family.id) })
  }
  return { windowDays: days, items, notEvaluated: NOT_EVALUATED.map((family) => ({ ...family, reason: 'no_event_source' })) }
}
