/**
 * Step 8.10.14: what a new request is, and who defines the request types. This is the decision the build steps follow; the checks
 * below keep it from drifting. Nothing here sends or stores a request.
 *
 * THE THREE KINDS
 *  ask     Answered at once from the college's records or a connected feed ("What's for dinner?"). It creates no request and no
 *          record about the student. When the college has not connected the source, the answer says so and invents nothing.
 *  ticket  A service request routed to the one office that owns it (IT help desk, facilities, residence life). It is not
 *          decided; the office works it. The student gets a reference they can follow and quote to support.
 *  change  A governed change: a drafted proposal a named person decides (housing preference, program change). This is what the
 *          Requests screen starts today, through the governed work units in requests-model.js. Nothing about it changes.
 *
 * WHO DEFINES THE TYPES
 *  The college, in setup-orchestrator: one record per type with an id, its words in every language the college supports, its
 *  kind, its owning office and the source that answers it (a work unit, or a feed for an ask). A type is never hard-coded in a
 *  screen, because a college's own help desk, dining and facilities offices are facts only the college knows. With none
 *  recorded the pill row says so and nothing is made up. A record holds no secret; a feed's credential is a setup reference.
 *
 * HOW A TYPE APPEARS (G-037, AI first)
 *  The assistant is the front door: every active type is an ask the assistant understands ("Room issue", "IT help desk"), and the
 *  pill on the Requests screen is the same words prefilled, so the two always agree. The screen is for what needs structured
 *  input or a list: the short ticket form, the proposal's review and the student's own list.
 *
 * WHERE TICKETS GO, WHO READS THEM
 *  A platform queue owned by the office. Only the owning office's staff and the student who raised it can read a ticket (FERPA:
 *  it is an education record when it names the student); no other role and no model reads it. The text is sent to a model only
 *  when the college's policy allows it (G-006). Setup says how long closed tickets are kept; the default is until the college's
 *  retention period for service records. An outbound connection to the college's own tool is a later step.
 *
 * HOW A TYPE IS RETIRED
 *  A type is retired, never deleted: it leaves the pills and the assistant's asks at once, open tickets of that type still finish
 *  with their office, and history keeps the type id and the words it had. A retired id is never reused.
 *
 * WORK UNITS
 *  ask     no new unit for the record; each connected feed is read through a read unit the college's feed step adds.
 *  ticket  one new unit, `highered.support.service-ticket`, owned by the support module: a student creates a ticket for an
 *          office; the office reads and updates it. Added by the ticket build step, with its policy and audit.
 *  change  none: the existing governed units.
 */
export const REQUEST_KINDS = Object.freeze(['ask', 'ticket', 'change'])
export const TYPE_STATUSES = Object.freeze(['active', 'retired'])
export const TICKET_WORK_UNIT = 'highered.support.service-ticket'
const ID = /^[a-z][a-z0-9-]{1,39}$/
const WORK_UNIT = /^highered\.[a-z-]+\.[a-z-]+$/

/** What each kind needs on top of the common fields, and whether it creates a record about the student. */
export const KIND_RULES = Object.freeze({
  ask: Object.freeze({ needs: ['source'], createsRecord: false, decidedByPerson: false }),
  ticket: Object.freeze({ needs: ['office'], createsRecord: true, decidedByPerson: false }),
  change: Object.freeze({ needs: ['source'], createsRecord: true, decidedByPerson: true }),
})

/**
 * Problems with a request type the college recorded, as readable strings (empty when it is valid). `languages` are the languages
 * the college supports: each needs a title, and an ask also needs an example the student can say.
 */
export const typeProblems = (type, { languages = ['en-US', 'es-US'] } = {}) => {
  const problems = []
  if (!type || typeof type !== 'object') return ['A request type is a record.']
  if (!ID.test(type.id ?? '')) problems.push('The id is lowercase words joined by hyphens.')
  if (!REQUEST_KINDS.includes(type.kind)) problems.push('The kind is ask, ticket or change.')
  if (!TYPE_STATUSES.includes(type.status ?? 'active')) problems.push('The status is active or retired.')
  for (const language of languages) {
    if (!String(type.words?.[language]?.title ?? '').trim()) problems.push(`The title is missing in ${language}.`)
    if (type.kind === 'ask' && !String(type.words?.[language]?.example ?? '').trim()) problems.push(`An ask needs an example in ${language}.`)
  }
  const rules = KIND_RULES[type.kind]
  if (rules?.needs.includes('office') && !ID.test(type.office ?? '')) problems.push('A ticket names the office that owns it.')
  if (rules?.needs.includes('source') && !(type.kind === 'change' ? WORK_UNIT.test(type.source ?? '') : /^[a-z][a-z0-9.-]{1,79}$/.test(type.source ?? ''))) problems.push(type.kind === 'change' ? 'A change names its governed work unit.' : 'An ask names the record or feed that answers it.')
  if (type.kind === 'ticket' && type.source !== undefined && type.source !== TICKET_WORK_UNIT) problems.push('A ticket is created through the service-ticket work unit.')
  if (type.status === 'retired' && !/^\d{4}-\d{2}-\d{2}$/.test(type.retiredAt ?? '')) problems.push('A retired type records the date it was retired.')
  if (JSON.stringify(type).match(/secret|token|password|api[_-]?key/i)) problems.push('A request type holds no secret; a credential is a setup reference.')
  return problems
}

/** The types a student is offered: active ones only, in the order the college recorded. A retired type is never offered. */
export const offeredTypes = (types) => (Array.isArray(types) ? types : []).filter((type) => (type.status ?? 'active') === 'active' && typeProblems(type).length === 0)
