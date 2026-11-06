import { randomUUID } from 'node:crypto'
import { LTI_SERVICES } from '../../../src/contracts/lti.js'
import { createEvent } from '../../../src/contracts/event.js'
import { acceptableAddress } from './lti-service-addresses.js'

/**
 * The server-to-server half of LTI Advantage: getting an access token from the LMS for the roster and grade
 * services. No person and no browser is involved. The tool signs a short-lived JWT client assertion with its own
 * key (lti-keys.js; the key never leaves it), sends it to the registration's token endpoint with the scopes one call
 * needs, and gets a bearer token back (OAuth 2 client credentials with a JWT assertion, RFC 7523).
 *
 * What this does and does not decide:
 *   - It asks only for the scopes the operation needs, and only scopes the contract lists. For grades it also
 *     requires that the LMS offered the scope for that course in its launch.
 *   - It does not decide who may ask. The caller (step 3.7.5's roles, then 3.7.6 and 3.7.7) decides that, and an
 *     operation that changes something (a proposal) is refused here unless the caller names the approved proposal.
 *   - It does not call the service. It returns the bearer token and the course's service addresses to a caller
 *     inside the platform, which hands them on for one call (GW MCP, 3.8.7). No route exposes either.
 *
 * Failure is plain and quiet: there is no automatic retry. After a failure, the same registration and scopes are not
 * tried again for a cooling-off time that doubles with each failure, so a down or refusing LMS is not asked in a
 * loop. A reason is one of a fixed list; nothing from the LMS's answer is passed on.
 *
 * The assertion, the access token and the key are never logged or put in the audit trail.
 */
export const ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'
const SERVICE_IDS = ['nrps', 'ags']
const AGS_SCOPE_BASE = 'https://purl.imsglobal.org/spec/lti-ags/scope/'
const MAX_RESPONSE_CHARS = 65536
const MAX_TOKEN_CHARS = 4096
const MAX_TOKEN_SECONDS = 3600

const MESSAGES = Object.freeze({
  not_configured: 'LTI service calls are not set up.',
  unknown_registration: 'No such LMS registration.',
  unknown_operation: 'That is not an LTI service operation.',
  scope_not_allowed: 'That scope is not one this platform uses.',
  scope_not_granted: 'The LMS did not offer that scope for this course.',
  approval_required: 'That operation changes the LMS and needs an approved proposal.',
  unknown_context: 'No service addresses are stored for that course.',
  no_address: 'The LMS gave no address for that service in this course.',
  address_refused: 'The stored address is not on a host this registration names.',
  cooling_down: 'The LMS refused or did not answer a moment ago; try again later.',
  token_refused: 'The LMS refused the token request.',
  token_invalid: 'The LMS answered with a token this platform cannot use.',
  unreachable: 'The LMS did not answer.',
})
const refuse = (reason) => ({ ok: false, reason, message: MESSAGES[reason] })

export const createLtiServiceClient = ({
  registrations, keys, addresses, fetchImpl = globalThis.fetch, audit = null, now = () => new Date().toISOString(),
  timeoutMs = 5000, assertionSeconds = 120, refreshMarginSeconds = 30, cacheLimit = 100, cooldownSeconds = 30, maxCooldownSeconds = 300,
} = {}) => {
  if (typeof registrations?.list !== 'function') throw new TypeError('The LTI service client needs the registration store.')
  if (typeof keys?.signJwt !== 'function') throw new TypeError('The LTI service client needs the tool key.')
  if (typeof addresses?.get !== 'function') throw new TypeError('The LTI service client needs the service address store.')
  if (typeof fetchImpl !== 'function') throw new TypeError('The LTI service client needs fetch.')
  const lifetime = Math.min(Math.max(30, assertionSeconds), 300)
  const clock = () => Date.parse(now())

  const cache = new Map()
  const inflight = new Map()
  const failures = new Map()

  const bounded = (map, limit) => {
    for (const [key, value] of map) if ((value.expiresAt ?? value.until) <= clock()) map.delete(key)
    while (map.size >= limit) map.delete(map.keys().next().value)
  }

  const operationFor = (service, id) => {
    if (!SERVICE_IDS.includes(service)) return null
    const operation = LTI_SERVICES[service].operations.find((item) => item.id === id)
    if (!operation) return null
    const scope = service === 'nrps' ? LTI_SERVICES.nrps.scopes[0] : `${AGS_SCOPE_BASE}${operation.scope}`
    return { operation, scope, address: service === 'nrps' ? 'nrps' : 'lineitems' }
  }

  const record = (registration, service, operation, outcome, reason) => audit?.append?.({
    event: createEvent({
      type: 'lti.service_token', at: now(), actor: { kind: 'system', id: 'lti-service-client' },
      entityRefs: [{ type: 'lti-registration', id: `${registration.issuer}#${registration.clientId}` }],
      payload: { service, operation, outcome, ...(reason ? { reason } : {}) },
    }),
  })

  const assertionFor = (registration) => {
    const iat = Math.floor(clock() / 1000)
    return keys.signJwt({ iss: registration.clientId, sub: registration.clientId, aud: registration.tokenEndpoint, iat, exp: iat + lifetime, jti: randomUUID() })
  }

  /** Ask the LMS for a token for exactly these scopes. Returns { ok: true, token, ttl } or { ok: false, reason }. */
  const request = async (registration, scopes) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      let response
      try {
        response = await fetchImpl(registration.tokenEndpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: ASSERTION_TYPE, client_assertion: assertionFor(registration), scope: scopes.join(' ') }),
          redirect: 'error',
          signal: controller.signal,
        })
      } catch {
        return refuse('unreachable')
      }
      if (response.status >= 500 || response.status === 429) return refuse('unreachable')
      if (!response.ok) return refuse('token_refused')
      let body
      try {
        const raw = await response.text()
        if (raw.length > MAX_RESPONSE_CHARS) return refuse('token_invalid')
        body = JSON.parse(raw)
      } catch {
        return refuse('token_invalid')
      }
      const token = body?.access_token
      if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_CHARS || /[\s\x00-\x1f]/.test(token)) return refuse('token_invalid')
      if (String(body.token_type).toLowerCase() !== 'bearer') return refuse('token_invalid')
      const seconds = Number(body.expires_in)
      if (!Number.isFinite(seconds) || seconds <= 0) return refuse('token_invalid')
      // A token for other scopes than the ones asked is not used, whatever else it would allow.
      if (typeof body.scope === 'string') {
        const granted = new Set(body.scope.split(/\s+/).filter(Boolean))
        if (!scopes.every((scope) => granted.has(scope))) return refuse('token_invalid')
      }
      return { ok: true, token, ttl: Math.min(seconds, MAX_TOKEN_SECONDS) }
    } finally {
      clearTimeout(timer)
    }
  }

  const failed = (key) => {
    const earlier = failures.get(key)?.count || 0
    const count = earlier + 1
    const wait = Math.min(cooldownSeconds * 2 ** (count - 1), maxCooldownSeconds)
    bounded(failures, cacheLimit)
    // The count outlives the wait by the longest wait, so another key's failure cannot make this one start over.
    failures.set(key, { count, until: clock() + wait * 1000, expiresAt: clock() + (wait + maxCooldownSeconds) * 1000 })
  }

  const answer = (token, expiresAt, scopes, entry, cached) => {
    const result = {
      ok: true, expiresAt: new Date(expiresAt).toISOString(), scopes: [...scopes], cached,
      addresses: Object.fromEntries(['nrps', 'lineitems', 'lineitem'].filter((name) => entry[name]).map((name) => [name, entry[name]])),
    }
    // Not enumerable, so serialising or printing the result never shows the token.
    Object.defineProperty(result, 'authorization', { value: `Bearer ${token}`, enumerable: false })
    return result
  }

  return {
    /**
     * A bearer token and the service addresses for one operation in one course, for a caller inside the platform.
     * @param {{ issuer: string, clientId: string, contextId: string, service: 'nrps'|'ags', operation: string, approvedProposalId?: string }} call
     * @returns {Promise<{ ok: true, authorization: string, expiresAt: string, scopes: string[], addresses: object, cached: boolean } | { ok: false, reason: string, message: string }>}
     */
    async accessFor({ issuer, clientId, contextId, service, operation: operationId, approvedProposalId } = {}) {
      const registration = registrations.list().find((item) => item.issuer === issuer && item.clientId === clientId)
      if (!registration) return refuse('unknown_registration')
      const found = operationFor(service, operationId)
      if (!found) return refuse('unknown_operation')
      const { operation, scope } = found
      if (!LTI_SERVICES[service].scopes.includes(scope)) return refuse('scope_not_allowed')
      if (operation.proposal && !(typeof approvedProposalId === 'string' && approvedProposalId.trim())) return refuse('approval_required')

      const entry = addresses.get(registration, contextId)
      if (!entry) return refuse('unknown_context')
      const needed = service === 'nrps' ? entry.nrps : entry.lineitems || entry.lineitem
      if (!needed) return refuse('no_address')
      // The registration may have changed since the address was kept.
      if (!['nrps', 'lineitems', 'lineitem'].every((name) => !entry[name] || acceptableAddress(entry[name], registration))) return refuse('address_refused')
      if (service === 'ags' && !(entry.scopes || []).includes(scope)) return refuse('scope_not_granted')

      const scopes = [scope]
      // The registration, its token address and the scope set are all part of the key, so one registration's token is never another's.
      const key = [registration.issuer, registration.clientId, registration.tokenEndpoint, [...scopes].sort().join(' ')].join('\n')
      const held = cache.get(key)
      if (held && held.expiresAt - refreshMarginSeconds * 1000 > clock()) return answer(held.token, held.expiresAt, scopes, entry, true)
      if (held) cache.delete(key)
      if ((failures.get(key)?.until || 0) > clock()) return refuse('cooling_down')

      // One request at a time for a key: callers that arrive while it is out wait for the same answer, and the
      // request alone does the bookkeeping, so a failure is counted once however many callers waited.
      let pending = inflight.get(key)
      if (!pending) {
        pending = (async () => {
          const outcome = await request(registration, scopes)
          if (!outcome.ok) {
            failed(key)
            record(registration, service, operationId, 'refused', outcome.reason)
            return outcome
          }
          failures.delete(key)
          const expiresAt = clock() + outcome.ttl * 1000
          if (outcome.ttl > refreshMarginSeconds) {
            bounded(cache, cacheLimit)
            cache.set(key, { token: outcome.token, expiresAt })
          }
          record(registration, service, operationId, 'issued')
          return { ok: true, token: outcome.token, expiresAt }
        })().finally(() => inflight.delete(key))
        inflight.set(key, pending)
      }
      const outcome = await pending
      if (!outcome.ok) return refuse(outcome.reason)
      return answer(outcome.token, outcome.expiresAt, scopes, entry, false)
    },
    cacheSize: () => cache.size,
  }
}
