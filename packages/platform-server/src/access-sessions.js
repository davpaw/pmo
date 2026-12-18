import { createEvent } from '../../../src/contracts/event.js'
import { AUTH_CONTEXT, credentialHash, safePersonId } from './auth-context.js'

export const ACCESS_SESSIONS_KEY = 'access-sessions-v1'
export const SESSION_DEFAULTS = Object.freeze({ idleSeconds: 1800, maxSeconds: 28800 })
export const REVOCATION_REASONS = Object.freeze(['offboarding', 'lost-device', 'compromised-account', 'credential-rotation'])
export const sessionLimitsFromEnvironment = (env = process.env) => {
  const read = (key, fallback) => env[key] === undefined || env[key] === '' ? fallback : Number(env[key])
  const result = { idleSeconds: read('PLATFORM_SESSION_IDLE_SECONDS', SESSION_DEFAULTS.idleSeconds), maxSeconds: read('PLATFORM_SESSION_MAX_SECONDS', SESSION_DEFAULTS.maxSeconds) }
  if (!Number.isInteger(result.idleSeconds) || result.idleSeconds < 60 || result.idleSeconds > 86400 || !Number.isInteger(result.maxSeconds) || result.maxSeconds < result.idleSeconds || result.maxSeconds > 604800) throw new TypeError('Session limits require whole seconds: idle 60–86400, maximum at least idle and at most 604800.')
  return result
}

/** Durable hashes, issuance/last-use times and revocation cutoffs. No token, cookie or email is stored. */
export const createAccessSessions = ({ storage, audit, now = () => new Date().toISOString(), limits = SESSION_DEFAULTS } = {}) => {
  const effectiveLimits = sessionLimitsFromEnvironment({ PLATFORM_SESSION_IDLE_SECONDS: limits.idleSeconds, PLATFORM_SESSION_MAX_SECONDS: limits.maxSeconds })
  const load = () => {
    const raw = storage.getItem(ACCESS_SESSIONS_KEY)
    const state = raw == null ? { credentials: {}, revoked: {}, principals: {} } : JSON.parse(raw)
    if (!state || typeof state !== 'object' || !state.credentials || !state.revoked || !state.principals || [state.credentials, state.revoked, state.principals].some((v) => typeof v !== 'object' || Array.isArray(v))) throw new Error('The access-session store is unreadable. Restore it before starting.')
    for (const [key, row] of Object.entries(state.credentials)) {
      if (!/^[a-f0-9]{64}$/.test(key) || !row || typeof row.personId !== 'string' || row.personId.includes('@') || !/^[a-f0-9]{64}$/.test(row.principalId) || (row.expiresAt !== null && !Number.isFinite(row.expiresAt)) || (row.denied !== null && !['revoked', 'credential-expired', 'absolute-timeout', 'idle-timeout'].includes(row.denied)) || !Number.isFinite(row.createdAt) || !Number.isFinite(row.lastSeenAt)) throw new Error('The access-session store is unreadable. Restore it before starting.')
    }
    for (const row of Object.values(state.revoked)) if (!row || !Number.isFinite(row.at) || !REVOCATION_REASONS.includes(row.reason)) throw new Error('The access-session store is unreadable. Restore it before starting.')
    for (const at of Object.values(state.principals)) if (!Number.isFinite(at)) throw new Error('The access-session store is unreadable. Restore it before starting.')
    return state
  }
  load() // Never silently discard revocations on restart.
  const save = (state) => storage.setItem(ACCESS_SESSIONS_KEY, JSON.stringify(state))
  const locked = (fn) => storage.withLock ? storage.withLock(ACCESS_SESSIONS_KEY, fn) : fn()
  const record = (type, personId, payload, by = personId) => audit.append({ event: createEvent({ type, entityRefs: [{ type: 'person', id: personId }], actor: { kind: 'person', id: safePersonId(by) }, at: now(), payload }) })
  const expired = (row, at) => row.expiresAt !== null && row.expiresAt <= at ? 'credential-expired' : at - row.createdAt >= effectiveLimits.maxSeconds * 1000 ? 'absolute-timeout' : at - row.lastSeenAt >= effectiveLimits.idleSeconds * 1000 ? 'idle-timeout' : null
  const cutoffFor = (state, personId, principalId) => Math.max(Object.hasOwn(state.revoked, personId) ? state.revoked[personId].at : -Infinity, state.principals[principalId] ?? -Infinity)
  const deny = (state, key, row, reason) => {
    if (!row.denied) {
      row.denied = reason
      save(state)
      record(reason === 'revoked' ? 'platform.session_revoked_use' : 'platform.session_expired', row.personId, { kind: row.kind, reason })
    }
    return { allowed: false, reason }
  }
  return {
    /** Audit known expiries even when the underlying authenticator no longer accepts the credential. */
    observe(headers = {}) {
      return locked(() => {
        const state = load(); const at = Date.parse(now())
        const keys = []
        const bearer = /^Bearer (\S+)$/.exec(String(headers.authorization || ''))
        if (bearer) keys.push(credentialHash('bearer', bearer[1]))
        for (const pair of String(headers.cookie || '').split(';')) {
          const value = pair.trim()
          if (value.startsWith('__Host-he_session=')) keys.push(credentialHash('cookie', value.slice('__Host-he_session='.length)))
        }
        for (const key of keys) {
          const row = state.credentials[key]
          if (!row || row.denied) continue
          const reason = row.createdAt <= cutoffFor(state, row.personId, row.principalId) ? 'revoked' : expired(row, at)
          if (reason) deny(state, key, row, reason)
        }
      })
    },
    check(actor, identity, { touch = true } = {}) {
      return locked(() => {
        const state = load(); const at = Date.parse(now())
        const info = identity[AUTH_CONTEXT]
        // Authenticators must identify the credential they actually accepted, rather than guessing from mixed headers.
        if (!info || !/^[a-f0-9]{64}$/.test(info.key)) return { allowed: false, reason: 'credential-context-required' }
        const personId = safePersonId(actor.id)
        const principalId = credentialHash('principal', identity.provider?.subject || identity.id)
        let row = state.credentials[info.key]
        if (!row) {
          if (!touch && info.issuedAt == null) return { allowed: false, reason: 'tracking-unavailable' }
          const issuedAt = info.issuedAt == null ? at : Date.parse(info.issuedAt)
          if (!Number.isFinite(issuedAt) || issuedAt > at + 60000) return { allowed: false, reason: 'invalid-issuance' }
          row = { personId, principalId, kind: ['session', 'token', 'oidc'].includes(info.kind) ? info.kind : 'token', createdAt: issuedAt, lastSeenAt: touch ? at : issuedAt, expiresAt: info.expiresAt == null ? null : Date.parse(info.expiresAt), denied: null }
          if (row.expiresAt !== null && !Number.isFinite(row.expiresAt)) return { allowed: false, reason: 'invalid-expiry' }
          state.credentials[info.key] = row
        }
        if (row.denied) return { allowed: false, reason: row.denied }
        const cutoff = Math.max(cutoffFor(state, personId, principalId), cutoffFor(state, row.personId, principalId))
        // Legacy credentials with no authenticated issuance time cannot prove they were issued after revocation.
        const revoked = row.createdAt <= cutoff || (info.issuedAt == null && cutoff !== -Infinity)
        const reason = revoked ? 'revoked' : expired(row, at)
        if (reason) return deny(state, info.key, row, reason)
        if (touch) { row.personId = personId; row.lastSeenAt = at; save(state) }
        return { allowed: true }
      })
    },
    /**
     * Whether this person, or the institution identity they sign in as, was revoked at or after `since` (milliseconds).
     * A passkey sign-in asks this, because it creates a fresh session that no earlier cutoff would catch.
     */
    revokedSince(personId, subject, since) {
      return locked(() => {
        const state = load()
        const cutoff = Math.max(Object.hasOwn(state.revoked, personId) ? state.revoked[personId].at : -Infinity, state.principals[credentialHash('principal', subject)] ?? -Infinity)
        return Number.isFinite(cutoff) && cutoff >= since
      })
    },
    revoke(personId, { actorId, reason } = {}) {
      if (typeof personId !== 'string' || !/^[A-Za-z0-9_.:|+-]{1,200}$/.test(personId) || !REVOCATION_REASONS.includes(reason)) throw new TypeError('Revocation requires a person id and an approved reason code.')
      return locked(() => {
        const state = load(); const at = Date.parse(now())
        state.revoked = { ...state.revoked, [personId]: { at, reason } }
        let count = 0
        for (const row of Object.values(state.credentials)) {
          if (row.personId !== personId) continue
          state.principals[row.principalId] = at
          count += row.denied ? 0 : 1
        }
        save(state)
        record('platform.sessions_revoked', personId, { reason, credentials: count }, actorId)
        return { personId, reason, revokedAt: now(), credentials: count }
      })
    },
  }
}
