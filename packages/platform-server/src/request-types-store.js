import { createEvent } from '../../../src/contracts/event.js'
import { DEFAULT_LANGUAGES, activeRequestTypes, requestTypeChangeProblems, requestTypesProblems } from '../../../src/contracts/request-types.js'

/**
 * The request types the college published (step 8.10.20), kept by the platform and served to students.
 *
 * An institution administrator publishes the list that setup validated (8.10.16). The platform checks it again against the same
 * contract and the change rules: no type is deleted, no kind changes, a retired type stays as it was and no id is reused. A list
 * that fails is refused with the reasons and the one in force is kept. Students are served only the active types that pass the
 * contract, in the college's order; before anything is published the list is empty, so a student is offered none and nothing is
 * made up. The audit records that a list was published and how many types it holds, never their words.
 */
export const REQUEST_TYPES_KEY = 'request-types-v1'

export class RequestTypesError extends Error {
  constructor(message, code = 'REQUEST_TYPES_INVALID', status = 400, problems = []) {
    super(message)
    this.name = 'RequestTypesError'
    this.code = code
    this.status = status
    this.problems = problems
  }
}

export const createRequestTypesStore = ({ storage, audit = null, now = () => new Date().toISOString(), key = REQUEST_TYPES_KEY, languages = DEFAULT_LANGUAGES } = {}) => {
  if (!storage) throw new TypeError('createRequestTypesStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return { types: [], publishedAt: null, version: 0 }
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new RequestTypesError('The request types store is unreadable. Restore it from backup before starting.', 'REQUEST_TYPES_STORE_CORRUPT', 500) }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.types)) throw new RequestTypesError('The request types store is not in the expected shape.', 'REQUEST_TYPES_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()

  return {
    /** The whole published list, retired types included, for the administrator. */
    all() { return { types: structuredClone(state.types), publishedAt: state.publishedAt, version: state.version } },
    /** What a student is offered: active, valid types only, in order. */
    active() { return structuredClone(activeRequestTypes(state.types, { languages })) },
    /** Replaces the list in force. Throws with the reasons when it fails the contract or the change rules. */
    publish(types, actorId) {
      const problems = [...requestTypesProblems(types, { languages }), ...requestTypeChangeProblems(state.types, types)]
      if (problems.length) throw new RequestTypesError(`The request types were not published: ${problems.slice(0, 5).join(' ')}`, 'REQUEST_TYPES_INVALID', 400, problems)
      const next = { types: structuredClone(types), publishedAt: now(), version: state.version + 1 }
      storage.setItem(key, JSON.stringify(next))
      state = next
      audit?.append({
        event: createEvent({ type: 'request_types.published', entityRefs: [{ type: 'institution', id: 'request-types' }], actor: { kind: 'person', id: actorId }, at: next.publishedAt, payload: { version: next.version, total: types.length, active: activeRequestTypes(types, { languages }).length } }),
      })
      return { publishedAt: next.publishedAt, version: next.version, total: types.length }
    },
  }
}
