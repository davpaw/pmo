import { createHash } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { NON_PROXY_WORKSPACES } from './auth.js'

/**
 * Authorizations: a student's signed permission for one named person (a parent,
 * guardian or sponsor) to read named records for a stated purpose until a date.
 *
 * Only the student creates or withdraws one, from their own session: nothing in
 * a request body can name another student. A proxy reads only inside it. The
 * check is made on every request, so withdrawal and expiry take effect on the
 * next read. Read work units only; a proxy never proposes or changes anything.
 * Health, counselling and safety records are not offered: they need their own
 * consent.
 *
 * The ledger gets ids, the proxy's id, the work-unit ids and the expiry, never
 * the purpose or the typed name, so personal text can stay in this store, where
 * it can be corrected or removed.
 *
 * A store that cannot be read is an error at startup, never an empty store:
 * silently forgetting a withdrawal would disclose a record.
 */
export const AUTHORIZATIONS_KEY = 'authorizations-v1'
export const RELATIONSHIPS = Object.freeze(['parent', 'guardian', 'family-member', 'sponsor', 'other'])
export const MAX_AUTHORIZATION_DAYS = 366
export const MAX_ACTIVE_PER_STUDENT = 20
const MAX_RECORDS = 40
const DAY_MS = 24 * 60 * 60 * 1000
const PERSON = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,127}$/

export class AuthorizationError extends Error {
  constructor(message, code = 'AUTHORIZATION_INVALID', status = 400) {
    super(message)
    this.name = 'AuthorizationError'
    this.code = code
    this.status = status
  }
}

const words = (value, label, min, max) => {
  const given = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  if (given.length < min || given.length > max) throw new AuthorizationError(`${label} must be ${min} to ${max} characters.`)
  return given
}

export const createAuthorizationStore = ({
  storage, key = AUTHORIZATIONS_KEY, audit = null, now = () => new Date().toISOString(), workUnits = [],
} = {}) => {
  if (!storage) throw new TypeError('createAuthorizationStore needs storage.')
  // Only read units outside the protected workspaces can be covered.
  const coverable = new Set(workUnits.filter((unit) => unit.effect === 'read' && !NON_PROXY_WORKSPACES.includes(unit.workspaceId)).map((unit) => unit.id))

  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new AuthorizationError('The authorization store is unreadable. Restore it from backup before starting.', 'AUTHORIZATION_STORE_CORRUPT', 500) }
    if (!Array.isArray(parsed)) throw new AuthorizationError('The authorization store is not in the expected shape.', 'AUTHORIZATION_STORE_CORRUPT', 500)
    return parsed
  }
  let items = load()

  const stamp = () => Date.parse(now())
  const statusOf = (item) => (item.withdrawnAt ? 'withdrawn' : Date.parse(item.expiresAt) <= stamp() ? 'expired' : 'active')
  const persist = (next) => {
    // Persist first: if the write fails, memory still matches disk and the caller sees the error.
    storage.setItem(key, JSON.stringify(next))
    items = next
  }
  const record = (type, studentId, payload) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'person', id: studentId }, { type: 'authorization', id: payload.authorizationId }], actor: { kind: 'person', id: studentId }, at: now(), payload }),
  })

  /** What the student sees: everything they signed, and its state now. */
  const asGiven = (item) => ({
    id: item.id, studentId: item.studentId, proxyId: item.proxyId, recipient: { ...item.recipient }, purpose: item.purpose, records: [...item.records],
    expiresAt: item.expiresAt, status: statusOf(item), createdAt: item.createdAt, withdrawnAt: item.withdrawnAt || null, signature: { ...item.signature },
  })
  /** What the proxy sees: what they may read and until when, not the signed statement. */
  const asReceived = (item) => ({
    id: item.id, studentId: item.studentId, recipient: { ...item.recipient }, purpose: item.purpose, records: [...item.records], expiresAt: item.expiresAt, status: statusOf(item),
  })

  return {
    coverable: () => [...coverable].sort(),
    listGiven: (studentId) => items.filter((item) => item.studentId === studentId).map(asGiven),
    listReceived: (proxyId) => items.filter((item) => item.proxyId === proxyId).map(asReceived),
    purposeOf: (id) => items.find((item) => item.id === id)?.purpose ?? null,

    /** The student signs. `signature.agree` must be true and `signature.typedName` is their typed name. */
    create(studentId, input = {}) {
      if (!studentId) throw new AuthorizationError('An authorization is signed by a signed-in student.')
      const proxyId = typeof input.proxyId === 'string' ? input.proxyId.trim() : ''
      if (!PERSON.test(proxyId)) throw new AuthorizationError('proxyId must be the sign-in id of the person you are authorizing.')
      if (proxyId === studentId) throw new AuthorizationError('You cannot authorize yourself.')
      const name = words(input.recipient?.name, 'recipient.name', 2, 120)
      const relationship = RELATIONSHIPS.includes(input.recipient?.relationship) ? input.recipient.relationship : null
      if (!relationship) throw new AuthorizationError(`recipient.relationship must be one of ${RELATIONSHIPS.join(', ')}.`)
      const purpose = words(input.purpose, 'purpose', 5, 300)

      const requested = Array.isArray(input.records) ? [...new Set(input.records)].sort() : []
      if (!requested.length || requested.length > MAX_RECORDS) throw new AuthorizationError(`records must name between 1 and ${MAX_RECORDS} records.`)
      const unknown = requested.filter((id) => typeof id !== 'string' || !coverable.has(id))
      if (unknown.length) {
        throw new AuthorizationError(`These cannot be covered by an authorization: ${unknown.slice(0, 5).map((id) => String(id).slice(0, 80)).join(', ')}. Only read-only records outside health, counselling and safety can be shared.`, 'RECORDS_NOT_COVERABLE')
      }

      const expiry = typeof input.expiresAt === 'string' ? Date.parse(input.expiresAt) : Number.NaN
      if (!Number.isFinite(expiry) || expiry <= stamp()) throw new AuthorizationError('expiresAt must be a date in the future.')
      if (expiry > stamp() + MAX_AUTHORIZATION_DAYS * DAY_MS) throw new AuthorizationError(`An authorization lasts at most ${MAX_AUTHORIZATION_DAYS} days; renew it to continue.`)
      const expiresAt = new Date(expiry).toISOString()

      if (input.signature?.agree !== true) throw new AuthorizationError('Signing means agreeing: send signature.agree as true.', 'SIGNATURE_REQUIRED')
      const typedName = words(input.signature?.typedName, 'signature.typedName', 2, 120)

      if (items.filter((item) => item.studentId === studentId && statusOf(item) === 'active').length >= MAX_ACTIVE_PER_STUDENT) {
        throw new AuthorizationError(`You already have ${MAX_ACTIVE_PER_STUDENT} active authorizations. Withdraw one first.`, 'AUTHORIZATION_LIMIT', 409)
      }

      // What the student agreed to, in words, and a hash of it, so the signed terms cannot drift from what was shown.
      const statement = `I, ${typedName}, authorize ${name} (${relationship}, sign-in id ${proxyId}) to read ${requested.join(', ')} for this purpose: ${purpose}. This ends on ${expiresAt} or when I withdraw it.`
      const at = now()
      const item = {
        id: `auth-${String(items.length + 1).padStart(5, '0')}`, studentId, proxyId, recipient: { name, relationship }, purpose, records: requested, expiresAt,
        createdAt: at, withdrawnAt: null,
        signature: { signedBy: studentId, typedName, signedAt: at, statement, statementHash: createHash('sha256').update(statement).digest('hex') },
      }
      persist([...items, item])
      record('consent.authorization_granted', studentId, { authorizationId: item.id, proxyId, workUnitIds: requested, expiresAt })
      return asGiven(item)
    },

    /** Only the student who signed it can withdraw it. Withdrawing twice changes nothing. */
    withdraw(id, studentId) {
      const found = items.find((item) => item.id === id && item.studentId === studentId)
      if (!found) throw new AuthorizationError('No such authorization.', 'AUTHORIZATION_NOT_FOUND', 404)
      if (found.withdrawnAt) return asGiven(found)
      const withdrawn = { ...found, withdrawnAt: now() }
      persist(items.map((item) => (item === found ? withdrawn : item)))
      record('consent.authorization_withdrawn', studentId, { authorizationId: found.id, proxyId: found.proxyId })
      return asGiven(withdrawn)
    },

    /**
     * May this proxy read this record of this student right now?
     * @returns {{ ok: true, authorization: { id: string } } | { ok: false, code: string }}
     */
    check({ proxyId, studentId, workUnitId }) {
      const pair = items.filter((item) => item.proxyId === proxyId && item.studentId === studentId)
      const covering = pair.find((item) => statusOf(item) === 'active' && item.records.includes(workUnitId))
      if (covering) return { ok: true, authorization: { id: covering.id } }
      const states = pair.map(statusOf)
      // The reason is recorded for the reviewer; the proxy is told only that no current authorization covers it.
      const code = states.includes('active') ? 'NOT_COVERED' : states.includes('expired') ? 'EXPIRED' : states.includes('withdrawn') ? 'WITHDRAWN' : 'NO_AUTHORIZATION'
      return { ok: false, code }
    },
  }
}
