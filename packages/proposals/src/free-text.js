import { sha256Hex } from '@highered/demo-state'

/**
 * Where personal free text lives so the audit ledger does not have to hold it (step 3.5.4).
 *
 * The ledger is hash-chained and append-only, so anything written into it can never be corrected or removed. A rationale,
 * an error message or an outcome can name a person or describe their health, finances or discipline. The ledger therefore
 * carries only a reference (`ref`) and a hash of the text; the text itself is kept here, where it can be read by the people
 * allowed to read it and redacted when it must be corrected or erased.
 *
 * The hash is salted with a random value kept beside the text. A hash of a short sentence with no salt can be guessed by
 * trying likely sentences, so an unsalted hash left in the ledger after erasure would not really erase it. Redaction deletes
 * the text and the salt together and leaves a tombstone (who, when, which reason code), after which the chain still verifies
 * because the ledger entry was never touched.
 */

export const FREE_TEXT_KINDS = Object.freeze(['rationale', 'message', 'outcome', 'access-reason'])
export const REDACTION_REASONS = Object.freeze(['amendment', 'erasure', 'retention', 'legal'])
export const REDACTED = '[redacted]'
/** The longest text kept; anything beyond is cut, so a single entry cannot grow without bound. */
export const FREE_TEXT_LIMIT = 4000

const fail = (code, message) => { throw Object.assign(new Error(message), { name: 'FreeTextError', code }) }
const clone = (value) => JSON.parse(JSON.stringify(value))
const same = (a, b) => a.length === b.length && [...a].reduce((diff, char, index) => diff | (char.charCodeAt(0) ^ b.charCodeAt(index)), 0) === 0
const stamp = (salt, value) => sha256Hex(`${salt}\n${value}`)

/**
 * @param {object} [options]
 * @param {() => string} [options.now] clock returning an ISO timestamp
 * @param {() => string} [options.newId] makes a reference; defaults to a random UUID
 * @param {() => string} [options.newSalt] makes a salt; defaults to a random UUID
 * @param {() => void} [options.onChange] called after every keep or redaction, so a host can persist the store
 */
export const createFreeTextStore = ({
  now = () => new Date().toISOString(),
  newId = () => `ft-${globalThis.crypto.randomUUID()}`,
  newSalt = () => globalThis.crypto.randomUUID(),
  onChange = () => {},
} = {}) => {
  const entries = new Map()

  const store = {
    /**
     * Keep a piece of text and return what the ledger should hold instead of it.
     * `owner` says whose it is (`{ type, id }`, for example a proposal or the person whose record was opened), which is
     * how a reader is later checked.
     */
    keep(value, { kind, owner = null } = {}) {
      if (!FREE_TEXT_KINDS.includes(kind)) fail('KIND_UNKNOWN', `Free text kind must be one of ${FREE_TEXT_KINDS.join(', ')}.`)
      const body = String(value ?? '').slice(0, FREE_TEXT_LIMIT)
      const ref = newId()
      const salt = newSalt()
      const hash = stamp(salt, body)
      entries.set(ref, { ref, kind, owner: owner ? { type: String(owner.type), id: String(owner.id) } : null, at: now(), hash, salt, text: body, redaction: null })
      onChange()
      return { ref, hash }
    },

    /** The ledger fields for a kept text: `{ rationaleRef, rationaleHash }`. */
    fields: (name, kept) => ({ [`${name}Ref`]: kept.ref, [`${name}Hash`]: kept.hash }),

    /** What is held for a reference without the text: its kind, owner, hash and whether it was redacted. Null if unknown. */
    describe(ref) {
      const entry = entries.get(ref)
      if (!entry) return null
      return {
        ref: entry.ref, kind: entry.kind, owner: entry.owner ? { ...entry.owner } : null, at: entry.at, hash: entry.hash,
        status: entry.redaction ? 'redacted' : 'kept',
        ...(entry.redaction ? { redaction: { ...entry.redaction } } : {}),
      }
    },

    /** The text, or `REDACTED` once redacted; null if the reference is unknown. */
    read(ref) {
      const entry = entries.get(ref)
      if (!entry) return null
      return entry.redaction ? REDACTED : entry.text
    },

    /** Whether a kept text still matches the hash the ledger holds. Redacted text cannot be checked, by design. */
    verify(ref, ledgerHash) {
      const entry = entries.get(ref)
      if (!entry) return { status: 'missing' }
      if (entry.redaction) return { status: 'redacted' }
      if (ledgerHash !== undefined && !same(String(ledgerHash), entry.hash)) return { status: 'mismatch' }
      return { status: same(stamp(entry.salt, entry.text), entry.hash) ? 'verified' : 'mismatch' }
    },

    /** Delete the text and its salt and leave a tombstone. Redacting twice changes nothing. */
    redact(ref, { actor, reason } = {}) {
      const entry = entries.get(ref)
      if (!entry) fail('FREE_TEXT_NOT_FOUND', 'No free text is held under that reference.')
      if (!REDACTION_REASONS.includes(reason)) fail('REASON_INVALID', `Redaction reason must be one of ${REDACTION_REASONS.join(', ')}.`)
      if (!actor?.id) fail('ACTOR_REQUIRED', 'Redaction must name who did it.')
      if (entry.redaction) return store.describe(ref)
      entry.text = ''
      entry.salt = ''
      entry.redaction = { at: now(), by: String(actor.id), reason }
      onChange()
      return store.describe(ref)
    },

    refs: () => [...entries.keys()],
    snapshot: () => clone([...entries.values()]),
    restore(snapshot = []) {
      if (!Array.isArray(snapshot)) fail('SNAPSHOT_INVALID', 'A free-text snapshot must be an array.')
      entries.clear()
      for (const entry of snapshot) {
        if (!entry || typeof entry.ref !== 'string' || !FREE_TEXT_KINDS.includes(entry.kind)) fail('SNAPSHOT_INVALID', 'A free-text snapshot holds an unreadable entry.')
        entries.set(entry.ref, clone(entry))
      }
    },
  }
  return store
}
