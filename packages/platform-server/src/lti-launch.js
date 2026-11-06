import { createHash, randomBytes, timingSafeEqual, verify } from 'node:crypto'
import { LTI_LAUNCH_CLAIMS, LTI_MESSAGE_TYPES, LTI_VERSION, ltiContextRoles, mapLtiRoles } from '../../../src/contracts/lti.js'
import { usableKeys } from './oidc.js'
import { cookieHeader, readCookie, safeReturnTo } from './sign-in.js'
import { serviceEndpointsFromClaims } from './lti-service-addresses.js'

/**
 * LTI 1.3 launch (step 3.7.4): the two browser steps of a launch from a learning management system, and the checks
 * a launch token must pass before anyone is signed in. HigherEd is the TOOL; the LMS is the PLATFORM.
 *
 *   begin     third-party-initiated login. The LMS names itself (iss), the person (login_hint) and where it is sending
 *             them (target_link_uri). We find the one registration it can be, make a state and a nonce that belong
 *             to this browser, and answer with the redirect to THAT registration's authorization address. We never
 *             redirect to an address the request supplied.
 *   complete  the launch itself: a form post of the signed id token and the state we issued. The attempt is spent
 *             whatever the outcome. The token is checked against the contract's launch checks (src/contracts/lti.js).
 *
 * A launch proves who the LMS says the person is. It does not grant anything: roles are decided in step 3.7.5 (see
 * `rolesFor`), and this file reports only what the token said, once it is verified.
 *
 * State is bound to the browser that started the login by a cookie that is HttpOnly, Secure, SameSite=None and
 * Partitioned (an LMS posts the launch from another site, and often inside a frame). Where a browser blocks that
 * cookie the launch is refused rather than made without the binding, because a launch with no binding would let
 * someone else's token be signed in on a victim's browser. The fix for such browsers is to open the tool in a new
 * window from the LMS, where the cookie is first-party.
 *
 * A refusal carries a short reason code naming the check that failed, never a value from the request or the token.
 */

export const LTI_BINDING_COOKIE = '__Host-he_lti'
const MAX_PENDING = 2_000
const MAX_SEEN = 10_000
const MAX_FIELD_CHARS = 2048
const MAX_TOKEN_CHARS = 16 * 1024
const MAX_KEYSET_BYTES = 64 * 1024
const SKEW_SECONDS = 60
const MAX_LIFETIME_SECONDS = 3600
const MAX_AGE_SECONDS = 600
const KEYSET_TTL_MS = 10 * 60 * 1000
const KEYSET_REFRESH_MIN_MS = 60 * 1000
const NS = 'https://purl.imsglobal.org/spec/lti/claim/'
const CLAIM = Object.freeze({
  messageType: `${NS}message_type`, version: `${NS}version`, deployment: `${NS}deployment_id`, target: `${NS}target_link_uri`,
  resourceLink: `${NS}resource_link`, roles: `${NS}roles`, presentation: `${NS}launch_presentation`, context: `${NS}context`,
})
const B64URL = /^[A-Za-z0-9_-]+$/

const sha256 = (value) => createHash('sha256').update(String(value)).digest()
const sameText = (a, b) => timingSafeEqual(sha256(a), sha256(b))
const visible = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && /^[\x21-\x7e]+$/.test(value)
const text = (value, max = MAX_FIELD_CHARS) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value)

/**
 * The platform's name for a person an LMS vouched for. Two LMSs can issue the same user id, and sessions and revocations
 * are keyed by this name, so it is made from the issuer and the id together; hashed, so the LMS's own identifier is never
 * the key in the ledger or the session store.
 */
export const subjectOf = (issuer, sub) => `lti:${sha256(issuer).toString('hex').slice(0, 12)}:${sha256(sub).toString('hex').slice(0, 32)}`

/**
 * The platform roles a verified launch reaches, before policy: the contract's role table (src/contracts/lti.js) applied to the
 * LTI roles the launch named (already reduced to table names by `complete`). Only the roles claim is read, and a launch that
 * names no course reaches none, because every role in the table is course-scoped authority. An unknown role, an institution or
 * system role and an LMS administrator reach nothing. What the roles may DO is decided per request by the LMS policies
 * (lti-access.js, policy-engine/src/lms-policies.js): a launched session carries no workspace scopes of its own.
 */
export const rolesFor = ({ ltiRoles = [], context = null } = {}) => (context && typeof context.id === 'string' ? mapLtiRoles(ltiRoles) : [])

const originOf = (address) => {
  try {
    const url = new URL(address)
    return url.username || url.password ? null : url.origin
  } catch { return null }
}
const httpsOrigin = (address) => {
  const origin = originOf(address)
  return origin && origin.startsWith('https://') ? origin : null
}

/** A target on this tool's own origin, as a path to land on. Anything else (another origin, credentials, a fragment) is refused. */
export const toolTarget = (address, toolOrigin) => {
  if (typeof address !== 'string' || address.length > MAX_FIELD_CHARS) return null
  let url
  try { url = new URL(address) } catch { return null }
  if (url.origin !== toolOrigin || url.username || url.password || url.hash) return null
  const path = safeReturnTo(`${url.pathname}${url.search}`)
  return path === '/' && url.pathname !== '/' ? null : path
}

const decodePart = (part) => {
  if (!B64URL.test(part)) return null
  try {
    const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch { return null }
}

export const createLtiLaunch = ({
  registrations,
  /** The origin this tool is served from (https://platform.example.edu): the only origin a target link may name. */
  toolOrigin,
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  loginTtlSeconds = 10 * 60,
  now = () => new Date().toISOString(),
} = {}) => {
  if (typeof registrations?.list !== 'function') throw new TypeError('An LTI launch needs the registration store.')
  if (typeof toolOrigin !== 'string' || !originOf(toolOrigin) || originOf(toolOrigin) !== toolOrigin) throw new TypeError('An LTI launch needs the tool origin.')
  const launchUrl = `${toolOrigin}/v1/platform/lti/launch`
  const clock = () => Date.parse(now())
  const pending = new Map()
  const seen = new Map()
  const keysets = new Map()
  const clearBinding = `${LTI_BINDING_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`

  const bounded = (map, limit) => {
    for (const [key, value] of map) if (value.expiresAt <= clock()) map.delete(key)
    while (map.size >= limit) map.delete(map.keys().next().value)
  }

  /** The one registration a login can be: the issuer exactly, and the client id when it is named (needed when an issuer has several). */
  const registrationFor = ({ iss, client_id: clientId, lti_deployment_id: deploymentId }) => {
    if (!text(iss, 2048)) return null
    const byIssuer = registrations.list().filter((item) => item.issuer === iss)
    const chosen = clientId === undefined ? (byIssuer.length === 1 ? byIssuer[0] : null) : byIssuer.find((item) => text(clientId, 200) && item.clientId === clientId)
    if (!chosen) return null
    if (deploymentId !== undefined && !(typeof deploymentId === 'string' && chosen.deploymentIds.includes(deploymentId))) return null
    return chosen
  }
  const registrationKey = (registration) => `${registration.issuer}\n${registration.clientId}`

  /** The platform's public signing keys, from the registered address only. A fetch is tried at most once a minute whether or not it works, so an unknown key id cannot make us fetch without limit. */
  const keysFor = async (registration, { refresh = false } = {}) => {
    const key = registrationKey(registration)
    const held = keysets.get(key)
    const recentlyTried = held && clock() - held.attemptedAt < KEYSET_REFRESH_MIN_MS
    const stale = !held || clock() - held.fetchedAt >= KEYSET_TTL_MS
    if (held && !stale && !refresh) return held.keys
    if (recentlyTried || typeof fetchImpl !== 'function') return held?.keys || []
    const attemptedAt = clock()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(registration.jwksUri, { signal: controller.signal, redirect: 'error', headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error('answered')
      const body = await response.text()
      if (body.length > MAX_KEYSET_BYTES) throw new Error('large')
      const keys = usableKeys(JSON.parse(body)).filter((item) => item.kty === 'RSA' && typeof item.kid === 'string')
      if (keysets.size > 500) keysets.clear()
      keysets.set(key, { keys, fetchedAt: attemptedAt, attemptedAt })
      return keys
    } catch {
      // A fetch that fails adds no key; what we already held stays, and we do not try again for a minute.
      keysets.set(key, { keys: held?.keys || [], fetchedAt: held?.fetchedAt ?? 0, attemptedAt })
      return held?.keys || []
    } finally {
      clearTimeout(timer)
    }
  }

  const framing = (registration, claims) => {
    const origins = new Set([httpsOrigin(registration.issuer), httpsOrigin(registration.authorizationEndpoint)])
    const returnUrl = claims?.[CLAIM.presentation]?.return_url
    if (typeof returnUrl === 'string') origins.add(httpsOrigin(returnUrl))
    origins.delete(null)
    return [...origins]
  }

  return Object.freeze({
    launchUrl,

    /**
     * Third-party-initiated login. `params` is what the LMS sent (query or form).
     * @returns {{ ok: true, location: string, cookies: string[] } | { ok: false, reason: string }}
     */
    begin(params = {}) {
      const p = params && typeof params === 'object' ? params : {}
      const registration = registrationFor(p)
      if (!registration) return { ok: false, reason: 'registration' }
      if (!text(p.login_hint, MAX_FIELD_CHARS)) return { ok: false, reason: 'login_hint' }
      if (p.lti_message_hint !== undefined && !text(p.lti_message_hint, MAX_FIELD_CHARS)) return { ok: false, reason: 'message_hint' }
      // A target that is not on this tool's origin is refused now, so a login can never be started towards another site.
      if (!toolTarget(p.target_link_uri, toolOrigin)) return { ok: false, reason: 'target' }

      bounded(pending, MAX_PENDING)
      const state = randomBytes(32).toString('base64url')
      const nonce = randomBytes(32).toString('base64url')
      const binding = randomBytes(32).toString('base64url')
      pending.set(state, {
        registration: registrationKey(registration), nonce, bindingHash: sha256(binding).toString('hex'),
        deploymentId: p.lti_deployment_id, expiresAt: clock() + loginTtlSeconds * 1000,
      })
      const target = new URL(registration.authorizationEndpoint)
      const query = {
        scope: 'openid', response_type: 'id_token', client_id: registration.clientId, redirect_uri: launchUrl, login_hint: p.login_hint,
        state, response_mode: 'form_post', nonce, prompt: 'none',
        ...(p.lti_message_hint !== undefined ? { lti_message_hint: p.lti_message_hint } : {}),
        ...(p.lti_deployment_id !== undefined ? { lti_deployment_id: p.lti_deployment_id } : {}),
      }
      for (const [name, value] of Object.entries(query)) target.searchParams.set(name, value)
      return { ok: true, location: target.toString(), cookies: [cookieHeader(LTI_BINDING_COOKIE, binding, loginTtlSeconds, { embedded: true })] }
    },

    /**
     * The launch: validate the token and report who the LMS says the person is. Nothing here signs anyone in.
     * @returns {Promise<{ ok: true, subject: string, email: string | null, messageType: string, targetPath: string, embedded: boolean, frameAncestors: string[], cookies: string[], registration: { issuer: string, clientId: string } } | { ok: false, reason: string, frameAncestors: string[], cookies: string[] }>}
     */
    async complete({ form = {}, headers = {} } = {}) {
      let frameAncestors = []
      const refused = (reason) => ({ ok: false, reason, frameAncestors, cookies: [clearBinding] })
      const f = form && typeof form === 'object' ? form : {}
      const state = typeof f.state === 'string' && f.state.length <= MAX_FIELD_CHARS ? f.state : ''
      const attempt = state ? pending.get(state) : undefined
      if (attempt) pending.delete(state) // spent whatever happens next
      if (!attempt || attempt.expiresAt <= clock()) return refused('state')
      const registration = registrations.list().find((item) => registrationKey(item) === attempt.registration)
      if (!registration) return refused('registration')
      frameAncestors = framing(registration, null)

      const binding = readCookie(headers, LTI_BINDING_COOKIE)
      if (!binding || !sameText(sha256(binding).toString('hex'), attempt.bindingHash)) return refused('browser')

      const token = f.id_token
      if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_CHARS) return refused('token')
      const parts = token.split('.')
      if (parts.length !== 3) return refused('token')
      const header = decodePart(parts[0])
      const claims = decodePart(parts[1])
      if (!header || !claims || !B64URL.test(parts[2])) return refused('token')

      // Algorithm: RS256 and nothing else. "none", HS256 (a key the tool itself could be tricked into using) and the rest are refused before any key is looked at.
      if (header.alg !== 'RS256') return refused('algorithm')
      if ('crit' in header) return refused('header')
      if (typeof header.kid !== 'string' || !header.kid || header.kid.length > 200) return refused('key')

      // Every published key with this id is tried (a platform may publish two while it rotates); a key under another id is never tried.
      let candidates = (await keysFor(registration)).filter((item) => item.kid === header.kid)
      if (!candidates.length) candidates = (await keysFor(registration, { refresh: true })).filter((item) => item.kid === header.kid)
      if (!candidates.length) return refused('key')
      const signed = Buffer.from(`${parts[0]}.${parts[1]}`)
      const signature = Buffer.from(parts[2], 'base64url')
      const signatureOk = candidates.some((item) => { try { return verify('sha256', signed, item.key, signature) } catch { return false } })
      if (!signatureOk) return refused('signature')

      // From here the token is the LMS's own word; each claim is still checked against the registration and this login.
      if (claims.iss !== registration.issuer) return refused('issuer')
      const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
      if (!audience.every((item) => typeof item === 'string') || !audience.includes(registration.clientId)) return refused('audience')
      if (audience.length > 1 && claims.azp !== registration.clientId) return refused('authorized_party')
      if (claims.azp !== undefined && claims.azp !== registration.clientId) return refused('authorized_party')

      const nowSeconds = Math.floor(clock() / 1000)
      const { exp, iat, nbf } = claims
      if (!Number.isFinite(exp) || !Number.isFinite(iat)) return refused('time')
      if (exp + SKEW_SECONDS <= nowSeconds || iat > nowSeconds + SKEW_SECONDS || exp <= iat) return refused('time')
      if (exp - iat > MAX_LIFETIME_SECONDS || nowSeconds - iat > MAX_AGE_SECONDS + SKEW_SECONDS) return refused('time')
      if (nbf !== undefined && (!Number.isFinite(nbf) || nbf > nowSeconds + SKEW_SECONDS)) return refused('time')

      if (typeof claims.nonce !== 'string' || !claims.nonce || !sameText(claims.nonce, attempt.nonce)) return refused('nonce')
      const replayKey = sha256(token).toString('hex')
      if (seen.has(replayKey)) return refused('replay')
      bounded(seen, MAX_SEEN)
      seen.set(replayKey, { expiresAt: (exp + SKEW_SECONDS) * 1000 })

      if (claims[CLAIM.version] !== LTI_VERSION) return refused('version')
      const messageType = claims[CLAIM.messageType]
      const known = typeof messageType === 'string' && Object.hasOwn(LTI_MESSAGE_TYPES, messageType) ? LTI_MESSAGE_TYPES[messageType] : null
      if (!known || known.direction !== 'platform-to-tool' || !known.supported) return refused('message_type')

      const resolved = registrations.resolve({ issuer: claims.iss, clientId: registration.clientId, deploymentId: claims[CLAIM.deployment] })
      if (!resolved.ok) return refused('deployment')
      if (attempt.deploymentId !== undefined && attempt.deploymentId !== claims[CLAIM.deployment]) return refused('deployment')

      for (const item of LTI_LAUNCH_CLAIMS) {
        if (!item.required.includes(messageType)) continue
        const value = claims[item.claim]
        if (value === undefined || value === null || value === '') return refused('claims')
      }
      if (!text(claims.sub, 255)) return refused('subject')
      if (!Array.isArray(claims[CLAIM.roles]) || !claims[CLAIM.roles].every((item) => typeof item === 'string')) return refused('claims')

      let targetPath = '/'
      if (messageType === 'LtiResourceLinkRequest') {
        const link = claims[CLAIM.resourceLink]
        if (!link || typeof link !== 'object' || !text(link.id, 255)) return refused('claims')
        targetPath = toolTarget(claims[CLAIM.target], toolOrigin)
        if (!targetPath) return refused('target')
      }

      frameAncestors = framing(registration, claims)
      const documentTarget = claims[CLAIM.presentation]?.document_target
      // A person's address counts only when the LMS says it is verified. Most LMSs say nothing, and then no address is offered.
      const email = claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null
      // For person linking (lti-links.js): the address as the LMS wrote it when it did NOT verify it, and whether it said so outright. These are
      // used only where a college has chosen to trust that LMS's addresses, and never when the LMS said the address is not verified.
      const claimedEmail = email === null && claims.email_verified === undefined && typeof claims.email === 'string' && claims.email.length <= 254 ? claims.email : null
      const emailDeniedByLms = claims.email_verified === false
      // What the LMS calls the person, shown back to them on the page that links their account so they can see whose launch it is. Never stored.
      const displayName = typeof claims.name === 'string' ? claims.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) : ''
      // The course the LMS says this launch is for, and the LTI roles it names (table names only; anything else is dropped here).
      const course = claims[CLAIM.context]
      const context = course && typeof course === 'object' && text(course.id, 255)
        ? { id: course.id, ...(text(course.label, 200) ? { label: course.label } : {}), ...(text(course.title, 200) ? { title: course.title } : {}) }
        : null
      return {
        ok: true, subject: subjectOf(registration.issuer, claims.sub), email, claimedEmail, emailDeniedByLms, displayName, messageType, targetPath,
        embedded: documentTarget !== 'window' && documentTarget !== 'popup',
        ltiRoles: ltiContextRoles(claims[CLAIM.roles]), context,
        frameAncestors, cookies: [clearBinding], registration: { issuer: registration.issuer, clientId: registration.clientId, deploymentId: claims[CLAIM.deployment] },
        // What the LMS offered for this course (roster and grade addresses); the caller keeps it only once the person is signed in (lti-service-addresses.js).
        serviceEndpoints: serviceEndpointsFromClaims(claims),
      }
    },
  })
}

