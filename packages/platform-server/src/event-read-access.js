import { matchesEventType } from '@highered/demo-state'
import { crossSubjectAccess } from './access-scope.js'
import { CROSS_SUBJECT_ROLES, PLATFORM_ROLES, hasRole } from './auth.js'
import { createWorkspaceRegistry } from './workspace-registry.js'

/**
 * Read access to the event store.
 *
 * The event log keeps every fact. It has no idea who is asking. This wraps it so the question is answered in the
 * store, not left to each caller: an event about a student reaches only the people who may see that student, and
 * to everyone else it does not exist. Anything that reads events (the feed, a twin, a subscriber) goes through
 * `all`, `read`, `count`, `subscribe` or `backbone()` with the actor named. With no actor, only events that are about
 * nobody, and belong to no protected workspace, are returned.
 *
 * Who an event is about: every `student` or `person` entity it references, the subject of a proposal it references,
 * and any `studentId`, `personId`, `subjectId` (or their `...Ids` lists) in its payload. A reference that cannot be
 * read, or a proposal whose subject cannot be found, is not guessed at: nobody reads that event.
 *
 * Who may see a student, as for their records:
 *   - the student, for events about themselves;
 *   - a staff role that holds a cross-student role, inside the workspace the event belongs to when that workspace
 *     is protected (access-scope.js);
 *   - a caseload role (advisor, support coach, clinician) only while an assignment covers the student;
 *   - an auditor, for events outside the protected workspaces (the feed's long-standing oversight read, with payloads).
 *     In a protected workspace an auditor has no access, and a service holds no cross-student role at all.
 * An event about several people is shown only to someone who may see every one of them. An event about no one that
 * belongs to a protected workspace is shown only to that workspace's own roles.
 *
 * Which protected workspace an event belongs to: the lookups in `lookups()` (a proposal, a work unit, a payload
 * marker), the event type's own prefix (`student_health.*`), and, when a payload names a workspace or work unit that is
 * not known, all of them. An event that carries none of these is not classified, and is treated as unprotected: a
 * service reporting an event about a protected record must say so, and the write route asks it to (workspace-registry.js).
 * Which workspaces are private is the registry's to say, so an institution can add one without a code change.
 *
 * @param {{
 *   log: { append(event: object): object, all(filter?: object): object[] },
 *   assignments: { covers(staffId: string, studentId: string): { ok: boolean } },
 *   lookups: () => {
 *     scopeOf: (event: object) => string[],
 *     unitKnown: (workUnitId: string) => boolean,
 *     subjectOfProposal: (proposalId: string) => string | null | undefined,
 *   },
 *   workspaces?: ReturnType<typeof createWorkspaceRegistry>,
 * }} options `lookups` is called once per read or write, so each sees one consistent view.
 */
export const SUBJECT_REF_TYPES = Object.freeze(['student', 'person'])

const ONE_KEYS = ['studentId', 'personId', 'subjectId']
const LIST_KEYS = ['studentIds', 'personIds', 'subjectIds']
const ID = /^[A-Za-z0-9][A-Za-z0-9._:|@+-]{0,199}$/

/**
 * The people an event is about.
 * @returns {{ subjects: string[], unresolved: boolean }} `unresolved` when a reference could not be read, or the only
 * thing the event names is a proposal whose subject is not known.
 */
export const subjectsOf = (event, { subjectOfProposal = () => null } = {}) => {
  const subjects = new Set()
  let malformed = false
  let proposals = 0
  const take = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) value = String(value)
    if (typeof value === 'string' && ID.test(value)) subjects.add(value)
    else malformed = true
  }
  for (const ref of Array.isArray(event?.entityRefs) ? event.entityRefs : []) {
    if (SUBJECT_REF_TYPES.includes(ref?.type)) take(ref.id)
    else if (ref?.type === 'proposal') {
      proposals += 1
      const subject = subjectOfProposal(ref.id)
      if (subject) take(subject)
    }
  }
  const payload = event?.payload && typeof event.payload === 'object' ? event.payload : {}
  for (const key of ONE_KEYS) if (payload[key] !== undefined && payload[key] !== null) take(payload[key])
  for (const key of LIST_KEYS) {
    if (payload[key] === undefined || payload[key] === null) continue
    if (Array.isArray(payload[key])) payload[key].forEach(take)
    else malformed = true
  }
  return { subjects: [...subjects], unresolved: malformed || (!subjects.size && proposals > 0) }
}

const listOf = (value) => (Array.isArray(value) ? value : [])

/**
 * Is this event about a student or person without naming the workspace it belongs to? Used to count what was accepted
 * while declaration was not yet required.
 */
export const isUndeclared = (event) => {
  const { subjects, unresolved } = subjectsOf(event)
  const payload = event?.payload && typeof event.payload === 'object' ? event.payload : {}
  return (subjects.length > 0 || unresolved) && payload.workspaceId === undefined && !listOf(payload.workspaceIds).length
}

/** The protected workspaces an event belongs to. An unknown workspace or work unit counts as all of them. */
const workspacesOf = (event, { scopeOf, unitKnown }, registry) => {
  const payload = event?.payload && typeof event.payload === 'object' ? event.payload : {}
  const markers = [payload.workspaceId, ...listOf(payload.workspaceIds)].filter((value) => value !== undefined)
  const units = [payload.workUnitId, ...listOf(payload.workUnitIds)].filter((value) => value !== undefined)
  const unknown = markers.some((value) => !registry.isKnown(value))
    || units.some((value) => typeof value !== 'string' || !unitKnown(value))
  if (unknown) return registry.privateIds()
  const found = new Set(scopeOf(event))
  for (const value of markers) if (registry.viewersOf(value)) found.add(value)
  const prefix = String(event?.type ?? '').split('.')[0].replace(/_/g, '-')
  if (registry.viewersOf(prefix)) found.add(prefix)
  return [...found]
}

export const createEventReadAccess = ({ log, assignments, lookups, workspaces: registry = createWorkspaceRegistry() } = {}) => {
  if (!log) throw new TypeError('createEventReadAccess needs an event log.')
  if (!assignments) throw new TypeError('createEventReadAccess needs assignments.')
  if (typeof lookups !== 'function') throw new TypeError('createEventReadAccess needs lookups, so an event can be placed in a workspace.')
  const subscriptions = new Set()

  const maySee = (actor, subject, workspaces) => {
    if (!actor) return false
    if (actor.id && actor.id === subject) return true
    if (!workspaces.length && hasRole(actor, PLATFORM_ROLES.AUDITOR)) return true
    if (!hasRole(actor, ...CROSS_SUBJECT_ROLES)) return false
    const assigned = assignments.covers(actor.id, subject).ok
    const places = workspaces.length ? workspaces : [undefined]
    return places.every((workspaceId) => crossSubjectAccess({ roles: actor.roles, workspaceId, assigned, lookup: registry.viewersOf }).allowed)
  }

  const mayReadWith = (context, actor, event) => {
    const { subjects, unresolved } = subjectsOf(event, context)
    if (unresolved) return false
    const places = workspacesOf(event, context, registry)
    // Nobody is named: a protected workspace's own roles may read it, everyone else only what is in no protected workspace.
    if (!subjects.length) return places.every((workspaceId) => hasRole(actor, ...(registry.viewersOf(workspaceId) || [])))
    return subjects.every((subject) => maySee(actor, subject, places))
  }

  const read = ({ actor, type, entity, until } = {}) => {
    const context = lookups()
    // The count of what was withheld is taken over the whole log, so a filter cannot be used to count one kind of event.
    const readable = new Set()
    const everything = log.all({})
    for (const event of everything) if (mayReadWith(context, actor, event)) readable.add(event.id)
    const events = log.all({ type, entity, until }).filter((event) => readable.has(event.id))
    return { events, withheld: everything.length - readable.size }
  }

  const subscribe = (pattern, listener, { actor } = {}) => {
    const subscription = { pattern, listener, actor }
    subscriptions.add(subscription)
    return () => { subscriptions.delete(subscription) }
  }

  const all = (filter = {}) => read(filter).events

  return {
    mayRead: (actor, event) => mayReadWith(lookups(), actor, event),
    read,
    /** Events the actor may read, in the order they were written. */
    all,
    /** How many events the actor may read. */
    count: (filter = {}) => all(filter).length,
    /**
     * Writes go to the log; each listener is handed only what its actor may read. Nothing here may throw once the
     * event is written: a failure to decide is a refusal for that listener, never an error for the writer.
     */
    append(event) {
      const entry = log.append(event)
      let context = null
      try { context = lookups() } catch { return entry }
      for (const subscription of [...subscriptions]) {
        try {
          if (!matchesEventType(subscription.pattern, event.type) || !mayReadWith(context, subscription.actor, event)) continue
          subscription.listener(event)
        } catch { /* one listener must not stop the others */ }
      }
      return entry
    },
    /** @returns {() => void} unsubscribe */
    subscribe,
    /** The store in the shape a twin reads from. It filters by the actor it is given, and says so. */
    backbone: () => ({
      filtersByActor: true,
      events: ({ actor } = {}) => all({ actor }),
      subscribe: (pattern, listener, options) => subscribe(pattern, listener, options),
    }),
  }
}
