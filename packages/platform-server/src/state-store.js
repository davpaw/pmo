import { retentionDigest } from './retention-storage.js'
import { createHash } from 'node:crypto'
import { getStorageEntry, isSyncableEntry, STORAGE_CLASSES } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * Per-person state, held on the server so an action on one device or surface
 * is there on the others.
 *
 * Which keys may be held comes from the storage registry, never from the
 * request: only registered preference and hand-off keys are accepted. Values
 * are opaque strings; the server does not read them. A person reads and writes
 * only their own state; the caller's identity comes from the token.
 *
 *  - Preferences are last-write-wins: the newest write is kept.
 *  - Hand-offs are a record of something that happened. A write must name the
 *    version it was based on and is refused with the current record if that is
 *    out of date, so two devices cannot silently overwrite each other. Each
 *    hand-off write is audited by digest, never by content. Deleting one is
 *    allowed only by an approved institutional self-service rule (or explicit demo mode), and never under legal hold.
 *
 * An unreadable store is an error at startup, never an empty store.
 */
export const STATE_KEY = 'state-v1'
export const MAX_STATE_VALUE_BYTES = 48 * 1024

export class StateError extends Error {
  constructor(message, code = 'STATE_INVALID', status = 400, details) {
    super(message)
    this.name = 'StateError'
    this.code = code
    this.status = status
    this.details = details
  }
}

const digest = (value) => createHash('sha256').update(value ?? '').digest('hex')
const publicEntry = (entry) => ({ value: entry.value, version: entry.version, updatedAt: entry.updatedAt })

export const createStateStore = ({
  storage, key = STATE_KEY, audit = null, allowHandoffDelete = false, canDeleteHandoff = () => false, assertStateMutable = () => {}, now = () => new Date().toISOString(),
} = {}) => {
  if (!storage) throw new TypeError('createStateStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return {}
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new StateError('The state store is unreadable. Restore it from backup before starting.', 'STATE_STORE_CORRUPT', 500) }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new StateError('The state store is not in the expected shape.', 'STATE_STORE_CORRUPT', 500)
    return parsed
  }
  let state = load()

  const record = (personId, type, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: personId }], actor: { kind: 'person', id: personId }, at: now(), payload }),
  })

  return {
    /** Every key held for this person, deleted ones included (value null) so a device learns of the deletion. */
    list(personId) {
      return Object.fromEntries(Object.entries(state[personId] || {})
        .filter(([stateKey]) => isSyncableEntry(getStorageEntry(stateKey)))
        .map(([stateKey, entry]) => [stateKey, publicEntry(entry)]))
    },

    /** Only the approved disposal runner uses this; sync devices retain a versioned tombstone. */
    disposeHandoff(personId, stateKey, expectedDigest) {
      const latest = load()
      const current = latest[personId]?.[stateKey]
      if (!current || retentionDigest(current) !== expectedDigest) throw new StateError('The hand-off changed before disposal.', 'STATE_CONFLICT', 409)
      assertStateMutable(personId, stateKey)
      const next = { ...latest, [personId]: { ...latest[personId], [stateKey]: { value: null, version: current.version + 1, updatedAt: now() } } }
      storage.setItem(key, JSON.stringify(next)); state = next
    },

    /** Write one key. Returns `{ entry, unchanged }`. */
    put(personId, stateKey, { value, baseVersion } = {}) {
      if (!personId) throw new StateError('State belongs to a signed-in person.', 'STATE_INVALID', 401)
      const registered = getStorageEntry(stateKey)
      if (!isSyncableEntry(registered)) throw new StateError('That key is not kept on the server.', 'STATE_KEY_UNKNOWN', 404)
      if (value !== null && typeof value !== 'string') throw new StateError('A value is a string, or null to delete.', 'STATE_VALUE_INVALID', 400)
      if (value !== null && Buffer.byteLength(value, 'utf8') > MAX_STATE_VALUE_BYTES) {
        throw new StateError(`A value is at most ${MAX_STATE_VALUE_BYTES / 1024} KB.`, 'STATE_TOO_LARGE', 413)
      }
      const handoff = registered.class === STORAGE_CLASSES.HANDOFF
      const current = state[personId]?.[stateKey] || null
      const currentVersion = current?.version || 0

      if (current && current.value !== null && current.value !== value) assertStateMutable(personId, stateKey, handoff ? 'state.handoffs' : 'state.preferences')
      if (handoff) {
        if (!Number.isInteger(baseVersion) || baseVersion < 0) throw new StateError('A hand-off write names the version it was based on.', 'BASE_VERSION_REQUIRED', 400)
        if (baseVersion !== currentVersion) {
          throw new StateError('This record changed elsewhere. Take the current version and apply your change to it.', 'STATE_CONFLICT', 409, { current: current ? publicEntry(current) : { value: null, version: 0, updatedAt: null } })
        }
        if (value === null && current && current.value !== null && !canDeleteHandoff(personId, stateKey) && !allowHandoffDelete) {
          throw new StateError('A hand-off record is not deleted here.', 'STATE_DELETE_NOT_ALLOWED', 403, { current: publicEntry(current) })
        }
      }
      if ((current?.value ?? null) === value) return { entry: current ? publicEntry(current) : { value: null, version: 0, updatedAt: null }, unchanged: true }

      const entry = { value, version: currentVersion + 1, updatedAt: now() }
      // Persist first: if the write fails, memory still matches disk and the caller sees the error.
      const candidate = { ...state, [personId]: { ...(state[personId] || {}), [stateKey]: entry } }
      storage.setItem(key, JSON.stringify(candidate))
      state = candidate
      if (handoff) record(personId, 'state.handoff_saved', { key: stateKey, version: entry.version, deleted: value === null, digest: digest(value), bytes: value === null ? 0 : Buffer.byteLength(value, 'utf8') })
      return { entry: publicEntry(entry), unchanged: false }
    },
  }
}
