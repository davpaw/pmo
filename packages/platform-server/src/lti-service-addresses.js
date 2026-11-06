import { LTI_SERVICES } from '../../../src/contracts/lti.js'

/**
 * Where an LMS's roster and grade services are, for one registration and one course context. The addresses are
 * not in the registration: an LMS names them per course in the endpoint claims of a launch, so they are kept
 * from a validated launch and used later by calls that have no browser (lti-service-client.js). A context with
 * no stored address has none, and a call for it is refused rather than guessed.
 *
 * An address is stored only when it is an https address with no credentials or fragment and its origin is one the
 * registration already names (issuer, authorization, token or key-set address). An LMS can therefore not point the
 * tool at another host, or at an internal one, by writing an address into a claim. Where an LMS serves its
 * services from another origin the address is refused and the call fails closed.
 *
 * Only addresses and the scope names the LMS offers are kept; nothing about a person.
 */
export const LTI_SERVICE_ADDRESSES_KEY = 'lti-service-addresses-v1'
const MAX_ADDRESSES = 5000
const MAX_URL = 2048
const CONTEXT_ID = /^[\x21-\x7e]{1,255}$/
const AGS_SCOPES = new Set(LTI_SERVICES.ags.scopes)

export const NRPS_CLAIM = 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice'
export const AGS_CLAIM = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint'
export const CONTEXT_CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/context'

export class LtiServiceAddressError extends Error {
  constructor(message, code = 'LTI_ADDRESS_INVALID') {
    super(message)
    this.name = 'LtiServiceAddressError'
    this.code = code
  }
}

const originOf = (value) => {
  try { return new URL(value).origin } catch { return null }
}

/** The origins a registration names. A service address must be on one of them. */
export const registrationOrigins = (registration) => new Set(
  [registration?.issuer, registration?.authorizationEndpoint, registration?.tokenEndpoint, registration?.jwksUri].map(originOf).filter(Boolean),
)

/** An https address with no credentials or fragment on an origin the registration names, or null. */
export const acceptableAddress = (value, registration) => {
  if (typeof value !== 'string' || !value || value.length > MAX_URL || /[\s\x00-\x1f]/.test(value)) return null
  let url
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null
  if (!registrationOrigins(registration).has(url.origin)) return null
  return url.href
}

/**
 * The service addresses a launch's claims offer, before any check against a registration:
 * { contextId, nrps, lineitems, lineitem, scopes }. Anything that is not text is left out.
 */
export const serviceEndpointsFromClaims = (claims = {}) => {
  const context = claims?.[CONTEXT_CLAIM]
  const contextId = typeof context?.id === 'string' ? context.id : null
  const nrps = claims?.[NRPS_CLAIM]
  const ags = claims?.[AGS_CLAIM]
  const text = (value) => (typeof value === 'string' ? value : undefined)
  return {
    contextId,
    nrps: text(nrps?.context_memberships_url),
    lineitems: text(ags?.lineitems),
    lineitem: text(ags?.lineitem),
    scopes: Array.isArray(ags?.scope) ? ags.scope.filter((item) => typeof item === 'string') : [],
  }
}

const keyOf = (registration, contextId) => `${registration.issuer}\n${registration.clientId}\n${contextId}`

export const createLtiServiceAddressStore = ({ storage, key = LTI_SERVICE_ADDRESSES_KEY, limit = MAX_ADDRESSES, now = () => new Date().toISOString() } = {}) => {
  if (!storage) throw new TypeError('createLtiServiceAddressStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new LtiServiceAddressError('The LTI service address store is unreadable. Restore it from backup before starting.', 'LTI_ADDRESS_STORE_CORRUPT') }
    if (!Array.isArray(parsed)) throw new LtiServiceAddressError('The LTI service address store is not in the expected shape.', 'LTI_ADDRESS_STORE_CORRUPT')
    return parsed
  }
  let items = load()

  return {
    count: () => items.length,

    /**
     * Keep what a validated launch offered for its course. An address that fails the checks is left out and the
     * rest are kept; a launch that offers nothing usable stores nothing. An update replaces the earlier entry.
     * @returns {{ stored: string[], refused: string[] }} the names of the addresses kept and refused
     */
    record(registration, endpoints) {
      const stored = []
      const refused = []
      const contextId = endpoints?.contextId
      if (!registration || typeof contextId !== 'string' || !CONTEXT_ID.test(contextId)) return { stored, refused: ['context'] }
      const entry = { issuer: registration.issuer, clientId: registration.clientId, contextId, recordedAt: now() }
      for (const name of ['nrps', 'lineitems', 'lineitem']) {
        if (endpoints[name] === undefined) continue
        const accepted = acceptableAddress(endpoints[name], registration)
        if (accepted) { entry[name] = accepted; stored.push(name) } else refused.push(name)
      }
      if (!stored.length) return { stored, refused }
      // The scopes the LMS offers for grades, limited to the ones this tool knows.
      if (entry.lineitems || entry.lineitem) entry.scopes = [...new Set((endpoints.scopes || []).filter((scope) => AGS_SCOPES.has(scope)))]
      const k = keyOf(registration, contextId)
      const rest = items.filter((item) => keyOf(item, item.contextId) !== k)
      while (rest.length >= limit) rest.shift()
      items = [...rest, entry]
      storage.setItem(key, JSON.stringify(items))
      return { stored, refused }
    },

    /** What is stored for this registration and course context, or null. Copies only. */
    get(registration, contextId) {
      if (!registration || typeof contextId !== 'string') return null
      const k = keyOf(registration, contextId)
      const found = items.find((item) => keyOf(item, item.contextId) === k)
      return found ? { ...found, ...(found.scopes ? { scopes: [...found.scopes] } : {}) } : null
    },
  }
}
