import { AUTH_CONTEXT, credentialHash, withAuthContext } from './auth-context.js'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Browser sign-in with the college's identity provider: the authorization-code flow with PKCE.
 *
 * `begin` sends the person to the provider with a one-time state, a nonce and an S256 code challenge, and
 * sets a short-lived cookie that ties that attempt to this browser. `complete` accepts the way back only if
 * the state is one it issued and has not already seen, the browser is the one that started it, and the
 * provider's answer (the code, exchanged at the token endpoint with the PKCE verifier) holds an ID token
 * that passes the same checks as a bearer token, with this attempt's nonce. Roles come only from the
 * institution's role map, inside the authenticator; nothing here reads a role from a token.
 *
 * The platform then keeps the session itself. The browser holds an opaque, HMAC-signed session id in an
 * HttpOnly, Secure, SameSite=Lax cookie; the provider's tokens are never given to the browser, put in a
 * URL, or kept after the exchange. Only the id's hash is stored. Sessions and pending sign-ins live in
 * memory, so a restart signs everyone out, which is the safe direction. One provider per deployment.
 *
 * A refusal carries a short reason code naming the check that failed, never a value from the request.
 */
export class SignInConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SignInConfigError'
  }
}

export const SESSION_COOKIE = '__Host-he_session'
export const LOGIN_COOKIE = '__Host-he_login'
const MAX_SESSIONS = 10_000
const MAX_PENDING = 2_000
const MAX_FIELD_CHARS = 2048
const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024
const MAX_RETURN_TO_CHARS = 512
const MAX_HINT_CHARS = 200
const MIN_SESSION_SECRET_CHARS = 32

const sha256 = (value) => createHash('sha256').update(String(value)).digest()
const sameText = (a, b) => timingSafeEqual(sha256(a), sha256(b))
const loopback = (hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)

const addressOk = (value, allowLoopbackHttp) => {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.hash) return false
    return url.protocol === 'https:' || (allowLoopbackHttp && url.protocol === 'http:' && loopback(url.hostname))
  } catch {
    return false
  }
}

/** Where to send a person after sign-in: a path on this site, or the front page. Never another address. */
export const safeReturnTo = (value) => {
  if (typeof value !== 'string' || value.length > MAX_RETURN_TO_CHARS) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\') || /[\u0000-\u001f\u007f\\]/.test(value)) return '/'
  return value
}

/** `embedded` is for a page an LMS frames (LTI): SameSite=None, and Partitioned so it is kept per top-level site where the browser supports it. */
export const cookieHeader = (name, value, maxAgeSeconds, { embedded = false } = {}) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=${embedded ? 'None; Partitioned' : 'Lax'}; Max-Age=${maxAgeSeconds}`

export const readCookie = (headers, name) => {
  const found = String(headers?.cookie || '').split(';').map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`))
  // Two cookies of one name is a sign of tampering; trust neither.
  return found.length === 1 ? found[0].slice(name.length + 1) : undefined
}

/** Reads the provider's published endpoints. The issuer it names must be the one configured. */
export const discoverEndpoints = async ({ issuer, fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) => {
  if (typeof fetchImpl !== 'function') throw new SignInConfigError('No fetch is available to read the provider settings.')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(`${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`, { signal: controller.signal, redirect: 'error', headers: { accept: 'application/json' } })
    if (!response.ok) throw new SignInConfigError(`The provider answered ${response.status} to its discovery request.`)
    const text = await response.text()
    if (text.length > MAX_TOKEN_RESPONSE_BYTES) throw new SignInConfigError('The provider settings are larger than expected.')
    const document = JSON.parse(text)
    if (document?.issuer !== issuer) throw new SignInConfigError('The provider names a different issuer than the one configured.')
    if (typeof document.authorization_endpoint !== 'string' || typeof document.token_endpoint !== 'string') throw new SignInConfigError('The provider does not publish an authorization and a token endpoint.')
    if (Array.isArray(document.code_challenge_methods_supported) && !document.code_challenge_methods_supported.includes('S256')) throw new SignInConfigError('The provider does not support S256 code challenges.')
    return { authorizationEndpoint: document.authorization_endpoint, tokenEndpoint: document.token_endpoint }
  } catch (error) {
    if (error instanceof SignInConfigError) throw error
    throw new SignInConfigError('The provider settings could not be read.')
  } finally {
    clearTimeout(timer)
  }
}

export const createSignIn = ({
  issuer,
  clientId,
  clientSecret,
  redirectUri,
  authorizationEndpoint,
  tokenEndpoint,
  /** An OIDC authenticator whose audiences include the client id: the same checks a bearer token gets. */
  authenticator,
  sessionSecret,
  /** Local runs and tests only: lets the provider and redirect addresses be http on this machine. */
  allowLoopbackHttp = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  sessionTtlSeconds = 8 * 60 * 60,
  loginTtlSeconds = 10 * 60,
  now = () => new Date().toISOString(),
} = {}) => {
  if (typeof issuer !== 'string' || !issuer) throw new SignInConfigError('Name the provider issuer.')
  if (typeof clientId !== 'string' || !/^[\x21-\x7e]{1,200}$/.test(clientId)) throw new SignInConfigError('Name the client id this platform is registered as.')
  if (clientSecret !== undefined && (typeof clientSecret !== 'string' || !clientSecret)) throw new SignInConfigError('The client secret, if given, cannot be empty.')
  if (!addressOk(redirectUri, allowLoopbackHttp)) throw new SignInConfigError('The redirect address must be an https address with no credentials or fragment.')
  if (!addressOk(authorizationEndpoint, allowLoopbackHttp) || !addressOk(tokenEndpoint, allowLoopbackHttp)) throw new SignInConfigError('The provider endpoints must be https addresses.')
  if (typeof sessionSecret !== 'string' || sessionSecret.length < MIN_SESSION_SECRET_CHARS) throw new SignInConfigError(`The session secret must be at least ${MIN_SESSION_SECRET_CHARS} characters.`)
  if (typeof authenticator?.inspect !== 'function') throw new SignInConfigError('Sign-in needs the provider token authenticator.')
  if (typeof fetchImpl !== 'function') throw new SignInConfigError('No fetch is available for the token exchange.')

  const at = () => Date.parse(now())
  const pending = new Map()
  const sessions = new Map()
  const sign = (id) => createHmac('sha256', sessionSecret).update(id).digest('base64url')
  const bounded = (map, limit) => {
    for (const [key, value] of map) if (value.expiresAt <= at()) map.delete(key)
    while (map.size >= limit) map.delete(map.keys().next().value)
  }
  let atlasCredentialVerifier = () => false
  const clearLogin = cookieHeader(LOGIN_COOKIE, '', 0)
  const clearSession = cookieHeader(SESSION_COOKIE, '', 0)

  /** The session id in the request, if the cookie is one this platform signed. */
  const sessionKey = (headers) => {
    const raw = readCookie(headers, SESSION_COOKIE)
    const [id, mac, extra] = String(raw || '').split('.')
    if (!id || !mac || extra !== undefined || id.length > 100 || !/^[A-Za-z0-9_-]+$/.test(id)) return null
    return sameText(mac, sign(id)) ? sha256(id).toString('hex') : null
  }

  const exchange = async (code, verifier) => {
    const form = new URLSearchParams({
      grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
    })
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(tokenEndpoint, {
        method: 'POST', body: form, signal: controller.signal, redirect: 'error',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      })
      if (!response.ok) return null
      const text = await response.text()
      if (text.length > MAX_TOKEN_RESPONSE_BYTES) return null
      const answer = JSON.parse(text)
      return typeof answer?.id_token === 'string' ? answer.id_token : null
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    /** @returns {{ location: string, cookies: string[] }} */
    begin({ returnTo, loginHint } = {}) {
      bounded(pending, MAX_PENDING)
      const state = randomBytes(32).toString('base64url')
      const nonce = randomBytes(32).toString('base64url')
      const verifier = randomBytes(32).toString('base64url')
      const binding = randomBytes(32).toString('base64url')
      pending.set(state, {
        nonce, verifier, returnTo: safeReturnTo(returnTo), bindingHash: sha256(binding).toString('hex'), expiresAt: at() + loginTtlSeconds * 1000,
      })
      const target = new URL(authorizationEndpoint)
      const params = {
        response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: 'openid', state, nonce,
        code_challenge: sha256(verifier).toString('base64url'), code_challenge_method: 'S256',
        ...(typeof loginHint === 'string' && loginHint && loginHint.length <= MAX_HINT_CHARS ? { login_hint: loginHint } : {}),
      }
      for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value)
      return { location: target.toString(), cookies: [cookieHeader(LOGIN_COOKIE, binding, loginTtlSeconds)] }
    },

    /**
     * The way back from the provider. The attempt is spent whatever the outcome, so a state cannot be tried twice.
     * @returns {Promise<{ ok: true, actor: object, returnTo: string, cookies: string[] } | { ok: false, reason: string, cookies: string[] }>}
     */
    async complete({ query = {}, headers = {} } = {}) {
      const refused = (reason) => ({ ok: false, reason, cookies: [clearLogin] })
      const state = typeof query.state === 'string' && query.state.length <= MAX_FIELD_CHARS ? query.state : ''
      const attempt = state ? pending.get(state) : undefined
      if (attempt) pending.delete(state)
      if (!attempt || attempt.expiresAt <= at()) return refused('state')
      const binding = readCookie(headers, LOGIN_COOKIE)
      if (!binding || !sameText(sha256(binding).toString('hex'), attempt.bindingHash)) return refused('browser')
      if (query.iss !== undefined && query.iss !== issuer) return refused('issuer')
      if (query.error !== undefined) return refused('provider_error')
      if (typeof query.code !== 'string' || !query.code || query.code.length > MAX_FIELD_CHARS) return refused('code')

      const idToken = await exchange(query.code, attempt.verifier)
      if (!idToken) return refused('exchange')
      const verdict = authenticator.inspect({ authorization: `Bearer ${idToken}` }, { nonce: attempt.nonce })
      if (!verdict.ok) return refused(verdict.reason)

      bounded(sessions, MAX_SESSIONS)
      const id = randomBytes(32).toString('base64url')
      sessions.set(sha256(id).toString('hex'), { actor: verdict.actor, createdAt: now(), expiresAt: at() + sessionTtlSeconds * 1000, method: 'oidc', standardLoginAt: at(), groups: Array.isArray(verdict.groupNames) ? [...verdict.groupNames] : [] })
      return { ok: true, actor: verdict.actor, groups: Array.isArray(verdict.groupNames) ? verdict.groupNames : [], returnTo: attempt.returnTo, cookies: [cookieHeader(SESSION_COOKIE, `${id}.${sign(id)}`, sessionTtlSeconds), clearLogin] }
    },

    /**
     * Starts a session for a person another verified path has already identified (an LTI launch). The caller has
     * decided who the person is and what roles they hold; this only keeps the session, the same way `complete` does.
     * @returns {{ cookies: string[] }}
     */
    issueSession({ actor, embedded = false, atlasCredential = null, method = 'other', standardLoginAt = null } = {}) {
      if (!actor || typeof actor.id !== 'string' || !Array.isArray(actor.roles)) throw new TypeError('A session needs an actor with an id and roles.')
      bounded(sessions, MAX_SESSIONS)
      const id = randomBytes(32).toString('base64url')
      const sourceExpiry = atlasCredential?.expiresAt == null ? Infinity : Date.parse(atlasCredential.expiresAt)
      const expiresAt = Math.min(at() + sessionTtlSeconds * 1000, sourceExpiry)
      if (!Number.isFinite(expiresAt) || expiresAt <= at()) throw new TypeError('The credential is expired.')
      sessions.set(sha256(id).toString('hex'), { actor, createdAt: now(), expiresAt, method, standardLoginAt: Number.isFinite(standardLoginAt) ? standardLoginAt : null, ...(atlasCredential ? { atlasCredential: { ...atlasCredential, registry: atlasCredential.atlasRegistry === true, actor: { id: actor.id, roles: [...actor.roles] } } } : {}) })
      return { cookies: [cookieHeader(SESSION_COOKIE, `${id}.${sign(id)}`, Math.max(1, Math.floor((expiresAt - at()) / 1000)), { embedded })] }
    },

    setAtlasCredentialVerifier(verify) { atlasCredentialVerifier = verify },

    /** The roles today's role map gives provider group names (used when a passkey, not the provider, signs a person in). */
    rolesFor: (groupNames) => (typeof authenticator.rolesFor === 'function' ? authenticator.rolesFor(groupNames) : []),

    /** The origin this platform is served from, as its registered return address says. */
    origin: new URL(redirectUri).origin,

    /** @returns {{ id: string, kind: 'person', roles: string[] } | null} */
    authenticate(headers = {}) {
      const key = sessionKey(headers)
      const session = key ? sessions.get(key) : undefined
      if (!session) return null
      if (session.atlasCredential && !atlasCredentialVerifier(session.atlasCredential)) { sessions.delete(key); return null }
      if (session.expiresAt <= at()) { sessions.delete(key); return null }
      return withAuthContext({ id: session.actor.id, kind: 'person', roles: [...session.actor.roles], ...(session.actor.provider ? { provider: { ...session.actor.provider } } : {}), ...(session.actor.lti ? { lti: session.actor.lti } : {}) }, { key: credentialHash('cookie', readCookie(headers, SESSION_COOKIE)), kind: 'session', atlasKey: Boolean(session.atlasCredential), stepUpAt: session.actor[AUTH_CONTEXT]?.stepUpAt ?? null, issuedAt: session.createdAt, expiresAt: new Date(session.expiresAt).toISOString() })
    },

    /**
     * How the session the request carries began, and when the person last signed in with the institution's own login.
     * `method` is 'oidc' for the standard login, 'passkey' for a passkey sign-in, and 'other' for an LMS launch or an Atlas key.
     * @returns {{ method: string, standardLoginAt: number | null, createdAt: string } | null}
     */
    sessionInfo(headers = {}) {
      const key = sessionKey(headers)
      const session = key ? sessions.get(key) : undefined
      if (!session || session.expiresAt <= at()) return null
      return { method: session.method ?? 'other', standardLoginAt: session.standardLoginAt ?? null, createdAt: session.createdAt, groups: [...(session.groups ?? [])] }
    },

    /** Ends the session the request carries, if any. */
    end(headers = {}) {
      const key = sessionKey(headers)
      const session = key ? sessions.get(key) : undefined
      if (key) sessions.delete(key)
      return { actorId: session?.actor.id ?? null, cookies: [clearSession] }
    },
  }
}
