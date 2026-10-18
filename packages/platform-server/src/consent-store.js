import { createEvent } from '../../../src/contracts/event.js'

/**
 * Consent, held on the server.
 *
 * Consent comes from here and from nowhere else: no request body, query
 * string, or client field can supply it. A person reads and changes only their
 * own consent. Every grant and withdrawal is written to the audit log.
 * Withdrawal takes effect on the next request, because every proposal and every
 * AIRouter call asks this store.
 *
 * A store that cannot be read is an error at startup, never an empty store:
 * silently forgetting consent would be wrong in both directions.
 */
export const CONSENT_KEY = 'consent-v1'
const SCOPE = /^[a-z][a-z0-9-]*(:[a-z0-9-]+){0,3}$/
const MAX_SCOPES = 50

export class ConsentError extends Error {
  constructor(message, code = 'CONSENT_INVALID') {
    super(message)
    this.name = 'ConsentError'
    this.code = code
  }
}

export const createConsentStore = ({ storage, key = CONSENT_KEY, audit = null, now = () => new Date().toISOString() } = {}) => {
  if (!storage) throw new TypeError('createConsentStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new ConsentError('The consent store is unreadable. Restore it from backup before starting.', 'CONSENT_STORE_CORRUPT') }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ConsentError('The consent store is not in the expected shape.', 'CONSENT_STORE_CORRUPT')
    return parsed
  }
  let state = load()

  const record = (type, subjectId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: subjectId }], actor: { kind: 'person', id: subjectId }, at: now(), payload }),
  })

  return {
    scopesFor: (subjectId) => [...(state[subjectId]?.scopes || [])],
    get: (subjectId) => ({ scopes: [...(state[subjectId]?.scopes || [])], updatedAt: state[subjectId]?.updatedAt || null }),

    /** Replace the person's scopes. Returns what was granted and withdrawn. */
    set(subjectId, scopes) {
      if (!subjectId) throw new ConsentError('Consent belongs to a signed-in person.')
      if (!Array.isArray(scopes) || scopes.length > MAX_SCOPES || scopes.some((scope) => typeof scope !== 'string' || !SCOPE.test(scope))) {
        throw new ConsentError('Consent scopes must be a short list of scope names such as ai-context:schedule.')
      }
      const next = [...new Set(scopes)].sort()
      const previous = new Set(state[subjectId]?.scopes || [])
      const granted = next.filter((scope) => !previous.has(scope))
      const withdrawn = [...previous].filter((scope) => !next.includes(scope))
      if (!granted.length && !withdrawn.length) return { granted, withdrawn, scopes: next }
      // Persist first: if the write fails, memory still matches disk and the caller sees the error.
      const candidate = { ...state, [subjectId]: { scopes: next, updatedAt: now() } }
      storage.setItem(key, JSON.stringify(candidate))
      state = candidate
      if (granted.length) record('consent.granted', subjectId, { scopes: granted })
      if (withdrawn.length) record('consent.withdrawn', subjectId, { scopes: withdrawn })
      return { granted, withdrawn, scopes: next }
    },
  }
}
