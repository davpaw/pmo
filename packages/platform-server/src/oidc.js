import { credentialHash, withAuthContext } from './auth-context.js'
import { createPublicKey, verify } from 'node:crypto'
import { ROLE_MAP_STYLES } from './idp-profiles.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'

/**
 * Sign-in with the college's own identity provider (OpenID Connect).
 *
 * A request carries the provider's signed access or ID token as a bearer token. It is accepted only if
 *   - it is a JWT signed with an algorithm on a short allow-list (RS256 or ES256; never "none" or a shared secret),
 *   - the signature checks against a key the provider publishes (matched by kid),
 *   - the issuer is exactly the configured one, the audience includes this platform, and it has not expired,
 *   - and the groups it carries map, through a table the institution wrote, to at least one platform role.
 *
 * A group nobody mapped grants nothing, and a person with no mapped group is refused rather than given a
 * default role. The platform never takes a role name from a token as it is. The actor id is the provider's
 * stable subject, so the audit ledger names the same person every time.
 *
 * Checking is synchronous (the API's authenticator is) and uses keys already held. Keys are loaded by
 * `refresh()` from the provider's JWKS address, which must be https, and are refreshed on a timer; a token
 * signed with a key not held is refused, and one refresh is attempted in the background.
 */

const ALGORITHMS = Object.freeze({
  RS256: { kty: 'RSA', options: (key) => key },
  ES256: { kty: 'EC', crv: 'P-256', options: (key) => ({ key, dsaEncoding: 'ieee-p1363' }) },
})
const MAX_TOKEN_CHARS = 8192
const MAX_JWKS_BYTES = 128 * 1024
const MIN_REFRESH_GAP_MS = 60 * 1000
const SUBJECT_PATTERN = /^[A-Za-z0-9._@:+\-|]{1,200}$/

export class OidcConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'OidcConfigError'
  }
}

const KNOWN_ROLES = new Set(KNOWN_PLATFORM_ROLES)

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOMAIN_KEY = /^domain:[a-z0-9.-]+\.[a-z]{2,}$/

/** Whether a role-map key looks like the style it is used with, so a map written for another provider is caught at startup. */
const keyProblem = (style, key) => {
  if (style === 'group-id') return GUID.test(key) ? null : 'must be a group object id'
  if (style === 'group-path') return key.startsWith('/') ? null : 'must be a full group path starting with /'
  if (style === 'email-or-domain') return EMAIL.test(key) || DOMAIN_KEY.test(key) ? null : 'must be an email address or domain:<hosted domain>'
  return null
}

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

/** Keys the provider publishes, reduced to the public signing keys this platform accepts. */
export const usableKeys = (jwks) => (Array.isArray(jwks?.keys) ? jwks.keys : [])
  .filter((jwk) => jwk && typeof jwk === 'object' && jwk.use !== 'enc' && (jwk.kty === 'RSA' || (jwk.kty === 'EC' && jwk.crv === 'P-256')))
  .map((jwk) => {
    // Only public parameters are kept, whatever the provider sent.
    const { kty, kid, n, e, crv, x, y } = jwk
    const clean = kty === 'RSA' ? { kty, n, e } : { kty, crv, x, y }
    try {
      const key = createPublicKey({ key: clean, format: 'jwk' })
      if (kty === 'RSA' && (key.asymmetricKeyDetails?.modulusLength || 0) < 2048) return null
      return { kid: typeof kid === 'string' ? kid : null, kty, key }
    } catch {
      return null
    }
  })
  .filter(Boolean)

export const createOidcAuthenticator = ({
  issuer, audience, jwks, jwksUri, roleMap, roleClaim = 'groups', roleMapStyle = 'group-name', clockSkewSeconds = 60, maxLifetimeSeconds = 24 * 60 * 60,
  now = () => new Date().toISOString(), fetchImpl = globalThis.fetch, timeoutMs = 5000,
} = {}) => {
  if (typeof issuer !== 'string' || !/^https:\/\//.test(issuer)) throw new OidcConfigError('The issuer must be an https address.')
  // The audience is this platform's API, and, for browser sign-in, the client id an ID token is issued to.
  const acceptedAudiences = Array.isArray(audience) ? audience : [audience]
  if (!acceptedAudiences.length || acceptedAudiences.some((item) => typeof item !== 'string' || !item)) throw new OidcConfigError('Name the audience this platform is registered as.')
  if (jwksUri !== undefined && !/^https:\/\//.test(jwksUri)) throw new OidcConfigError('The JWKS address must be https.')
  if (!roleMap || typeof roleMap !== 'object' || Array.isArray(roleMap) || !Object.keys(roleMap).length) throw new OidcConfigError('Map at least one provider group to a platform role.')
  if (!ROLE_MAP_STYLES.includes(roleMapStyle)) throw new OidcConfigError(`The role-map style ${String(roleMapStyle)} is not one the platform knows.`)
  const byEmail = roleMapStyle === 'email-or-domain'
  const table = new Map()
  for (const [rawGroup, roles] of Object.entries(roleMap)) {
    const problem = keyProblem(roleMapStyle, rawGroup)
    if (problem) throw new OidcConfigError(`Role-map key ${rawGroup} ${problem}.`)
    const group = byEmail ? rawGroup.toLowerCase() : rawGroup
    const list = Array.isArray(roles) ? roles : [roles]
    const unknown = list.filter((role) => !KNOWN_ROLES.has(role))
    if (!list.length || unknown.length) throw new OidcConfigError(`Group ${group} maps to a role the platform does not have${unknown.length ? `: ${unknown.join(', ')}` : ''}.`)
    table.set(group, list)
  }

  const refused = (reason) => ({ ok: false, reason })
  let keys = usableKeys(jwks)
  let lastRefresh = 0
  let refreshing = null

  const refresh = async () => {
    if (!jwksUri) throw new OidcConfigError('There is no JWKS address to load keys from.')
    if (typeof fetchImpl !== 'function') throw new OidcConfigError('No fetch is available to load keys.')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(jwksUri, { signal: controller.signal, redirect: 'error', headers: { accept: 'application/json' } })
      if (!response.ok) throw new Error(`The provider answered ${response.status}.`)
      const text = await response.text()
      if (text.length > MAX_JWKS_BYTES) throw new Error('The key set is larger than expected.')
      const next = usableKeys(JSON.parse(text))
      // An empty or unusable key set never replaces working keys, so a bad answer cannot lock everyone out.
      if (!next.length) throw new Error('The provider returned no usable signing keys.')
      keys = next
      lastRefresh = Date.parse(now())
      return { keys: keys.length }
    } finally {
      clearTimeout(timer)
    }
  }
  /** One refresh at a time, and not more than one a minute, however many unknown keys arrive. */
  const refreshSoon = () => {
    if (!jwksUri || refreshing || Date.parse(now()) - lastRefresh < MIN_REFRESH_GAP_MS) return
    lastRefresh = Date.parse(now())
    refreshing = refresh().catch(() => {}).finally(() => { refreshing = null })
  }

  /**
   * Google Workspace tokens carry no groups. An email address counts only when the provider says it is verified, and
   * the hosted domain only when the verified address is in it, so an unverified address grants nothing.
   */
  const identitiesOf = (claims) => {
    if (claims.email_verified !== true || typeof claims.email !== 'string' || !EMAIL.test(claims.email)) return []
    const email = claims.email.toLowerCase()
    const hd = typeof claims.hd === 'string' ? claims.hd.toLowerCase() : ''
    return [email, ...(hd && email.endsWith(`@${hd}`) ? [`domain:${hd}`] : [])]
  }
  /** The address a person signed in with, only when the provider verified it; this is what links them to their record. */
  const verifiedEmail = (claims) => (claims.email_verified === true && typeof claims.email === 'string' && EMAIL.test(claims.email) ? claims.email : null)
  const groupsOf = (claims) => {
    if (byEmail) return identitiesOf(claims)
    const raw = claims[roleClaim]
    const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
    return list.filter((item) => typeof item === 'string').slice(0, 200)
  }

  const authenticator = {
    refresh,
    setKeys: (next) => { keys = usableKeys(next) },
    keyCount: () => keys.length,

    /** The roles the current role map gives these provider groups. A passkey sign-in has no fresh token, so it maps the groups saved at the last standard login through today's map. */
    rolesFor: (groupNames) => [...new Set((Array.isArray(groupNames) ? groupNames : []).filter((group) => typeof group === 'string').flatMap((group) => table.get(group) || []))],

    /**
     * Why a request was or was not accepted, for the person setting up sign-in. The reason names the
     * check that failed and never carries a value from the token; the API itself only ever sees
     * `authenticate`, which gives a refusal no reason.
     * With `nonce`, the token must carry exactly that nonce: the check that ties an ID token to the sign-in
     * that asked for it.
     * @returns {{ ok: true, actor: object, groups: number } | { ok: false, reason: string }}
     */
    inspect(headers = {}, { nonce } = {}) {
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(String(headers.authorization || ''))
      if (!match || match[1].length > MAX_TOKEN_CHARS) return refused('no_bearer')
      const [encodedHeader, encodedClaims, encodedSignature] = match[1].split('.')
      let header
      let claims
      try {
        header = decode(encodedHeader)
        claims = decode(encodedClaims)
      } catch {
        return refused('malformed')
      }
      if (!header || typeof header !== 'object' || !claims || typeof claims !== 'object' || Array.isArray(claims)) return refused('malformed')
      if (typeof header.alg !== 'string' || !Object.hasOwn(ALGORITHMS, header.alg)) return refused('algorithm')
      const algorithm = ALGORITHMS[header.alg]

      const candidates = keys.filter((item) => item.kty === algorithm.kty && (header.kid ? item.kid === header.kid : keys.length === 1))
      if (!candidates.length) {
        refreshSoon()
        return refused('unknown_key')
      }
      const signed = Buffer.from(`${encodedHeader}.${encodedClaims}`)
      const signature = Buffer.from(encodedSignature, 'base64url')
      let genuine = false
      for (const candidate of candidates) {
        try {
          if (verify('sha256', signed, algorithm.options(candidate.key), signature)) genuine = true
        } catch {
          // a malformed signature is a failed one
        }
      }
      if (!genuine) return refused('bad_signature')

      const at = Date.parse(now()) / 1000
      const skew = clockSkewSeconds
      if (claims.iss !== issuer) return refused('issuer')
      const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
      if (!audiences.some((item) => acceptedAudiences.includes(item))) return refused('audience')
      if (!Number.isFinite(claims.exp) || claims.exp <= at - skew) return refused('expired')
      if (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > at + skew)) return refused('not_yet_valid')
      if (claims.iat !== undefined && (!Number.isFinite(claims.iat) || claims.iat > at + skew)) return refused('issued_in_future')
      // A token that lives far longer than a sign-in should is refused, not trusted for its whole life.
      if (claims.exp - (Number.isFinite(claims.iat) ? claims.iat : at) > maxLifetimeSeconds + skew) return refused('lifetime_too_long')
      if (typeof claims.sub !== 'string' || !SUBJECT_PATTERN.test(claims.sub)) return refused('subject')
      if (nonce !== undefined && (typeof nonce !== 'string' || claims.nonce !== nonce)) return refused('nonce')

      const groups = groupsOf(claims)
      const roles = [...new Set(groups.flatMap((group) => table.get(group) || []))]
      if (!roles.length) return refused('no_mapped_group')
      return { ok: true, actor: withAuthContext({ id: claims.sub, kind: 'person', roles, provider: { subject: claims.sub, email: verifiedEmail(claims) } }, { key: credentialHash('bearer', match[1]), kind: 'oidc', stepUpAt: Array.isArray(claims.amr) && claims.amr.includes('mfa') && Number.isFinite(claims.auth_time) && claims.auth_time > 0 && claims.auth_time <= at ? new Date(claims.auth_time * 1000).toISOString() : null, issuedAt: Number.isFinite(claims.iat) ? new Date(claims.iat * 1000).toISOString() : null, expiresAt: new Date(claims.exp * 1000).toISOString() }), groups: groups.length, groupNames: groups }
    },
  }
  /** @returns {{ id: string, kind: 'person', roles: string[] } | null} */
  authenticator.authenticate = (headers) => authenticator.inspect(headers).actor ?? null
  return authenticator
}

/** The first authenticator to recognise the request decides; others are not asked. */
export const combineAuthenticators = (...authenticators) => ({
  authenticate: (headers) => {
    for (const authenticator of authenticators) {
      const actor = authenticator.authenticate(headers)
      if (actor) return actor
    }
    return null
  },
})
