import { createHash, randomBytes } from 'node:crypto'
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'

/**
 * Passkeys for the front door: a person signs in with the device's own face, fingerprint or PIN.
 *
 * The device keeps the biometric. What reaches this platform is a public key and a signature, so the platform
 * never receives, stores or logs a face image, a template or a measurement. A passkey can be enrolled only by a
 * session that the institution's own login (OIDC) created a short time ago, and it signs the person back in as
 * that same institution identity. The caller decides the rest: it re-checks revocation, turns the saved
 * provider groups into roles through today's role map, and starts the same kind of session the standard login does.
 *
 * What is kept for each passkey: the credential id, the public key, the signature counter, the transports, a label,
 * when it was made and last used, and the identity it signs in as (person id, institution subject, email and the
 * provider group names, which the role map turns into roles). Nothing else.
 */
export class PasskeyConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PasskeyConfigError'
  }
}

export const PASSKEYS_KEY = 'passkeys-v1'
export const PASSKEY_DEFAULTS = Object.freeze({ recentLoginSeconds: 600, reloginDays: 30, challengeTtlSeconds: 300 })
const MAX_PASSKEYS_PER_PERSON = 10
const MAX_CHALLENGES = 5000
const MAX_LABEL_CHARS = 60
const MAX_RESPONSE_BYTES = 16 * 1024
const ID_PATTERN = /^[A-Za-z0-9_-]{16,1024}$/
const TRANSPORTS = ['usb', 'nfc', 'ble', 'hybrid', 'internal', 'smart-card', 'cable']
const loopback = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)

const sha256 = (value) => createHash('sha256').update(String(value)).digest()
const toBase64Url = (bytes) => Buffer.from(bytes).toString('base64url')
const fromBase64Url = (text) => new Uint8Array(Buffer.from(String(text), 'base64url'))

/** Passkey settings from the environment, or null when no relying-party id is set (passkeys stay off). */
export const passkeySettingsFromEnvironment = (env = process.env, { origin } = {}) => {
  const read = (name) => (env[name] === undefined || env[name] === '' ? undefined : env[name])
  const rpId = read('PLATFORM_PASSKEY_RP_ID')
  if (!rpId) return null
  const origins = read('PLATFORM_PASSKEY_ORIGINS') ? read('PLATFORM_PASSKEY_ORIGINS').split(',').map((item) => item.trim()).filter(Boolean) : origin ? [origin] : []
  const number = (name, fallback) => {
    const value = read(name)
    return value === undefined ? fallback : Number(value)
  }
  return {
    rpId,
    rpName: read('PLATFORM_PASSKEY_RP_NAME') || 'HigherEd',
    origins,
    recentLoginSeconds: number('PLATFORM_PASSKEY_RECENT_LOGIN_SECONDS', PASSKEY_DEFAULTS.recentLoginSeconds),
    reloginDays: number('PLATFORM_PASSKEY_RELOGIN_DAYS', PASSKEY_DEFAULTS.reloginDays),
  }
}

export const createPasskeys = ({
  storage,
  /** Called as (type, personId, payload) for every enroll, sign-in, refusal and removal. */
  onEvent = () => {},
  rpId,
  rpName = 'HigherEd',
  origins = [],
  recentLoginSeconds = PASSKEY_DEFAULTS.recentLoginSeconds,
  reloginDays = PASSKEY_DEFAULTS.reloginDays,
  challengeTtlSeconds = PASSKEY_DEFAULTS.challengeTtlSeconds,
  webauthn = { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse },
  now = () => new Date().toISOString(),
} = {}) => {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') throw new PasskeyConfigError('Passkeys need a record store.')
  if (typeof rpId !== 'string' || !/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(rpId)) throw new PasskeyConfigError('Name the relying-party id: the college sign-in domain, such as login.college.edu.')
  if (!Array.isArray(origins) || !origins.length) throw new PasskeyConfigError('Name at least one allowed origin for passkeys.')
  const allowed = new Set()
  for (const value of origins) {
    let url
    try { url = new URL(value) } catch { throw new PasskeyConfigError('Each passkey origin must be an address.') }
    const secure = url.protocol === 'https:' || (url.protocol === 'http:' && loopback(url.hostname))
    if (!secure || url.origin !== value || url.username || url.password) throw new PasskeyConfigError('Each passkey origin must be an https origin with no path, such as https://login.college.edu.')
    if (url.hostname !== rpId && !url.hostname.endsWith(`.${rpId}`)) throw new PasskeyConfigError('Each passkey origin must be the relying-party id or one of its subdomains.')
    allowed.add(value)
  }
  if (!Number.isInteger(recentLoginSeconds) || recentLoginSeconds < 60 || recentLoginSeconds > 3600) throw new PasskeyConfigError('The recent-login window must be 60 to 3600 seconds.')
  if (!Number.isInteger(reloginDays) || reloginDays < 1 || reloginDays > 365) throw new PasskeyConfigError('The days before the standard login is needed again must be 1 to 365.')

  const at = () => Date.parse(now())
  const challenges = new Map()
  const locked = (fn) => (storage.withLock ? storage.withLock(PASSKEYS_KEY, fn) : fn())

  const load = () => {
    const raw = storage.getItem(PASSKEYS_KEY)
    const state = raw == null ? { credentials: {} } : JSON.parse(raw)
    if (!state || typeof state !== 'object' || !state.credentials || typeof state.credentials !== 'object' || Array.isArray(state.credentials)) throw new Error('The passkey store is unreadable. Restore it before starting.')
    for (const [id, row] of Object.entries(state.credentials)) {
      if (!ID_PATTERN.test(id) || !row || typeof row.personId !== 'string' || typeof row.subject !== 'string' || typeof row.publicKey !== 'string' || !Number.isInteger(row.counter) || !Number.isFinite(row.standardLoginAt) || !Array.isArray(row.groups)) throw new Error('The passkey store is unreadable. Restore it before starting.')
    }
    return state
  }
  load() // Never silently start over an unreadable store.
  const save = (state) => storage.setItem(PASSKEYS_KEY, JSON.stringify(state))

  const bounded = () => {
    for (const [key, value] of challenges) if (value.expiresAt <= at()) challenges.delete(key)
    while (challenges.size >= MAX_CHALLENGES) challenges.delete(challenges.keys().next().value)
  }
  const issue = (entry) => {
    bounded()
    const id = randomBytes(24).toString('base64url')
    challenges.set(id, { ...entry, expiresAt: at() + challengeTtlSeconds * 1000 })
    return id
  }
  /** A challenge is spent whatever the outcome, so one cannot be tried twice. */
  const spend = (id, kind) => {
    const entry = typeof id === 'string' && id.length <= 64 ? challenges.get(id) : undefined
    if (entry) challenges.delete(id)
    if (!entry || entry.kind !== kind) return null
    return entry.expiresAt > at() ? entry : null
  }
  const summary = (id, row) => ({ id, label: row.label, createdAt: new Date(row.createdAt).toISOString(), lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt).toISOString() : null, transports: [...row.transports] })
  const cleanLabel = (value) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, MAX_LABEL_CHARS) : '') || 'This device'
  const response = (value) => value && typeof value === 'object' && !Array.isArray(value) && JSON.stringify(value).length <= MAX_RESPONSE_BYTES
  const refuse = (type, personId, reason) => {
    onEvent(type, personId, { reason })
    return { ok: false, reason }
  }

  return {
    settings: Object.freeze({ rpId, rpName, origins: [...allowed], recentLoginSeconds, reloginDays }),

    /**
     * Step 1 of enrolling. Only a session the institution's own login created within the recent-login window qualifies.
     * @param {{ personId: string, subject: string, email?: string|null, groups?: string[] }} identity who the passkey will sign in as
     * @param {{ method: string, standardLoginAt: number|null } | null} session how the calling session began
     */
    async beginRegistration({ identity, session } = {}) {
      if (!identity?.personId || !identity.subject) return refuse('platform.passkey_refused', identity?.personId ?? 'unknown', 'identity')
      if (!session || session.method !== 'oidc' || !Number.isFinite(session.standardLoginAt)) return refuse('platform.passkey_refused', identity.personId, 'standard_login_required')
      if (at() - session.standardLoginAt > recentLoginSeconds * 1000) return refuse('platform.passkey_refused', identity.personId, 'recent_login_required')
      const mine = Object.entries(load().credentials).filter(([, row]) => row.personId === identity.personId)
      if (mine.length >= MAX_PASSKEYS_PER_PERSON) return refuse('platform.passkey_refused', identity.personId, 'too_many')
      const options = await webauthn.generateRegistrationOptions({
        rpName, rpID: rpId, userName: identity.email || identity.subject, userDisplayName: identity.email || identity.subject,
        userID: sha256(`passkey-user:${identity.personId}`), attestationType: 'none', timeout: challengeTtlSeconds * 1000,
        excludeCredentials: mine.map(([id, row]) => ({ id, transports: row.transports })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      })
      const challengeId = issue({ kind: 'register', challenge: options.challenge, identity: { personId: identity.personId, subject: identity.subject, email: identity.email ?? null, groups: [...(identity.groups ?? [])] }, standardLoginAt: session.standardLoginAt })
      return { ok: true, challengeId, options }
    },

    /** Step 2: the device's answer. The person must be the one who asked for the challenge. */
    async finishRegistration({ challengeId, personId, response: answer, label } = {}) {
      const entry = spend(challengeId, 'register')
      if (!entry || entry.identity.personId !== personId) return refuse('platform.passkey_refused', personId ?? 'unknown', 'challenge')
      if (!response(answer)) return refuse('platform.passkey_refused', personId, 'response')
      let verification
      try {
        verification = await webauthn.verifyRegistrationResponse({ response: answer, expectedChallenge: entry.challenge, expectedOrigin: [...allowed], expectedRPID: rpId, requireUserVerification: true })
      } catch {
        return refuse('platform.passkey_refused', personId, 'verification')
      }
      if (!verification?.verified || !verification.registrationInfo?.credential) return refuse('platform.passkey_refused', personId, 'verification')
      const credential = verification.registrationInfo.credential
      if (!ID_PATTERN.test(credential.id)) return refuse('platform.passkey_refused', personId, 'verification')
      const row = locked(() => {
        const state = load()
        if (Object.hasOwn(state.credentials, credential.id)) return null
        const made = {
          personId: entry.identity.personId, subject: entry.identity.subject, email: entry.identity.email, groups: entry.identity.groups,
          publicKey: toBase64Url(credential.publicKey), counter: credential.counter, transports: (credential.transports ?? []).filter((item) => TRANSPORTS.includes(item)),
          label: cleanLabel(label), createdAt: at(), lastUsedAt: null, standardLoginAt: entry.standardLoginAt,
        }
        state.credentials[credential.id] = made
        save(state)
        return made
      })
      if (!row) return refuse('platform.passkey_refused', personId, 'duplicate')
      onEvent('platform.passkey_enrolled', personId, { transports: row.transports.length })
      return { ok: true, passkey: summary(credential.id, row) }
    },

    /** Step 1 of signing in: a challenge for any passkey this site made (the device offers the right one). */
    async beginAuthentication() {
      const options = await webauthn.generateAuthenticationOptions({ rpID: rpId, userVerification: 'required', timeout: challengeTtlSeconds * 1000 })
      return { ok: true, challengeId: issue({ kind: 'authenticate', challenge: options.challenge }), options }
    },

    /**
     * Step 2: the signature. On success the caller still has to refuse a revoked or deprovisioned person, map the groups
     * to roles, and start the session; this checks the passkey itself and that the standard login is not too old.
     * @returns {Promise<{ ok: true, credentialId: string, identity: object, standardLoginAt: number } | { ok: false, reason: string }>}
     */
    async finishAuthentication({ challengeId, response: answer } = {}) {
      const entry = spend(challengeId, 'authenticate')
      if (!entry) return refuse('platform.passkey_sign_in_refused', 'unknown', 'challenge')
      if (!response(answer) || typeof answer.id !== 'string' || !ID_PATTERN.test(answer.id)) return refuse('platform.passkey_sign_in_refused', 'unknown', 'response')
      const state = load()
      const row = Object.hasOwn(state.credentials, answer.id) ? state.credentials[answer.id] : null
      if (!row) return refuse('platform.passkey_sign_in_refused', 'unknown', 'unknown_passkey')
      if (at() - row.standardLoginAt > reloginDays * 86_400_000) return refuse('platform.passkey_sign_in_refused', row.personId, 'relogin_required')
      let verification
      try {
        verification = await webauthn.verifyAuthenticationResponse({
          response: answer, expectedChallenge: entry.challenge, expectedOrigin: [...allowed], expectedRPID: rpId, requireUserVerification: true,
          credential: { id: answer.id, publicKey: fromBase64Url(row.publicKey), counter: row.counter, transports: row.transports },
        })
      } catch {
        return refuse('platform.passkey_sign_in_refused', row.personId, 'verification')
      }
      if (!verification?.verified) return refuse('platform.passkey_sign_in_refused', row.personId, 'verification')
      const identity = locked(() => {
        const current = load()
        const stored = Object.hasOwn(current.credentials, answer.id) ? current.credentials[answer.id] : null
        if (!stored) return null
        stored.counter = Math.max(stored.counter, verification.authenticationInfo?.newCounter ?? stored.counter)
        stored.lastUsedAt = at()
        save(current)
        return { personId: stored.personId, subject: stored.subject, email: stored.email, groups: [...stored.groups], standardLoginAt: stored.standardLoginAt }
      })
      if (!identity) return refuse('platform.passkey_sign_in_refused', row.personId, 'removed')
      return { ok: true, credentialId: answer.id, identity, standardLoginAt: identity.standardLoginAt }
    },

    /** The passkey record for a person's credential, with its enrolment time (used to ask whether a revocation came later). */
    enrolledAt(credentialId) {
      const state = load()
      return Object.hasOwn(state.credentials, credentialId) ? state.credentials[credentialId].createdAt : null
    },

    /** This person's passkeys, without any key material. */
    list(personId) {
      return Object.entries(load().credentials).filter(([, row]) => row.personId === personId).map(([id, row]) => summary(id, row)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },

    /** Removes one of this person's passkeys. A passkey that is not theirs is reported as not found. */
    remove(personId, credentialId, { by = personId } = {}) {
      const removed = locked(() => {
        const state = load()
        if (typeof credentialId !== 'string' || !Object.hasOwn(state.credentials, credentialId) || state.credentials[credentialId].personId !== personId) return false
        delete state.credentials[credentialId]
        save(state)
        return true
      })
      if (removed) onEvent('platform.passkey_removed', personId, { by: by === personId ? 'self' : 'administrator' })
      return removed
    },

    /** Removes every passkey a person has: used when their sign-ins are revoked. */
    removeAll(personId, { reason = 'revoked' } = {}) {
      const count = locked(() => {
        const state = load()
        const ids = Object.entries(state.credentials).filter(([, row]) => row.personId === personId).map(([id]) => id)
        for (const id of ids) delete state.credentials[id]
        if (ids.length) save(state)
        return ids.length
      })
      if (count) onEvent('platform.passkeys_removed', personId, { count, reason })
      return count
    },

    /** A standard login just succeeded for this person: the saved identity, groups and login time are refreshed. */
    refreshIdentity(personId, { subject, email = null, groups = [] } = {}) {
      return locked(() => {
        const state = load()
        let count = 0
        for (const row of Object.values(state.credentials)) {
          if (row.personId !== personId || row.subject !== subject) continue
          row.email = email
          row.groups = [...groups]
          row.standardLoginAt = at()
          count += 1
        }
        if (count) save(state)
        return count
      })
    },
  }
}
