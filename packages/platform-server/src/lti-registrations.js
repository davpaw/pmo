import { checkTrustDomains } from './lti-links.js'
import { createEvent } from '../../../src/contracts/event.js'
import { validateLtiRegistration } from '../../../src/contracts/lti.js'

/**
 * LTI 1.3 registrations: one record for each deployment of the tool in a learning management system. A
 * registration names the LMS (issuer), the client id it gave this tool, the deployment ids it uses and the
 * three https addresses the tool needs (authorization, token, key set). It holds no key or secret value; a
 * client secret or key is a vault reference (src/contracts/lti.js).
 *
 * Lookup is by issuer plus client id plus deployment id, exactly as the LMS wrote them. A different issuer, an
 * unknown client or an unknown deployment finds nothing, and the answer names which check failed, never a value
 * from the request. Records live in the durable records store; a store that cannot be read stops startup rather
 * than start empty, because an empty store would silently turn every launch away.
 */
export const LTI_REGISTRATIONS_KEY = 'lti-registrations-v1'
const MAX_REGISTRATIONS = 500

export class LtiRegistrationError extends Error {
  constructor(message, code = 'LTI_REGISTRATION_INVALID', status = 400) {
    super(message)
    this.name = 'LtiRegistrationError'
    this.code = code
    this.status = status
  }
}

const clean = (registration) => ({
  issuer: registration.issuer,
  clientId: registration.clientId,
  deploymentIds: [...new Set(registration.deploymentIds)],
  authorizationEndpoint: registration.authorizationEndpoint,
  tokenEndpoint: registration.tokenEndpoint,
  jwksUri: registration.jwksUri,
  lmsProduct: registration.lmsProduct,
  ...(registration.emailDomains?.length ? { emailDomains: checkTrustDomains(registration.emailDomains) } : {}),
  ...(registration.keyReference ? { keyReference: registration.keyReference } : {}),
  ...(typeof registration.label === 'string' && registration.label.trim() ? { label: registration.label.trim().slice(0, 120) } : {}),
})

export const createLtiRegistrationStore = ({ storage, key = LTI_REGISTRATIONS_KEY, audit = null, now = () => new Date().toISOString() } = {}) => {
  if (!storage) throw new TypeError('createLtiRegistrationStore needs storage.')
  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new LtiRegistrationError('The LTI registration store is unreadable. Restore it from backup before starting.', 'LTI_STORE_CORRUPT', 500) }
    if (!Array.isArray(parsed)) throw new LtiRegistrationError('The LTI registration store is not in the expected shape.', 'LTI_STORE_CORRUPT', 500)
    return parsed
  }
  let items = load()
  const persist = (next) => {
    storage.setItem(key, JSON.stringify(next))
    items = next
  }
  const record = (type, actor, registration) => audit?.append({
    event: createEvent({
      type, entityRefs: [{ type: 'lti-registration', id: `${registration.issuer}#${registration.clientId}` }],
      actor: { kind: actor?.kind || 'person', id: actor?.id || 'startup' }, at: now(),
      payload: { lmsProduct: registration.lmsProduct, deployments: registration.deploymentIds.length },
    }),
  })
  const same = (a, b) => a.issuer === b.issuer && a.clientId === b.clientId
  const check = (registration) => {
    const problems = validateLtiRegistration(registration)
    if (problems.length) throw new LtiRegistrationError(`The registration is not valid: ${problems.join('; ')}.`)
    return clean(registration)
  }

  return {
    list: () => items.map((item) => ({ ...item, deploymentIds: [...item.deploymentIds], ...(item.emailDomains ? { emailDomains: [...item.emailDomains] } : {}) })),
    count: () => items.length,

    /** Add one registration. The same issuer and client id twice is refused rather than merged. */
    add(registration, actor = null) {
      const next = check(registration)
      if (items.some((item) => same(item, next))) throw new LtiRegistrationError('That issuer and client id are already registered.', 'LTI_REGISTRATION_EXISTS', 409)
      if (items.length >= MAX_REGISTRATIONS) throw new LtiRegistrationError('There are too many registrations.', 'LTI_REGISTRATION_LIMIT', 409)
      persist([...items, next])
      record('lti.registration.added', actor, next)
      return next
    },

    /** Trusted startup load (a registrations file): add what is missing, replace what has the same issuer and client id, delete nothing. */
    sync(registrations = [], actor = null) {
      if (!Array.isArray(registrations)) throw new LtiRegistrationError('The registrations must be a list.')
      const validated = registrations.map(check)
      let next = [...items]
      for (const registration of validated) {
        const at = next.findIndex((item) => same(item, registration))
        if (at === -1) next.push(registration)
        else if (JSON.stringify(next[at]) !== JSON.stringify(registration)) next[at] = registration
        else continue
        record(at === -1 ? 'lti.registration.added' : 'lti.registration.updated', actor, registration)
      }
      if (next.length > MAX_REGISTRATIONS) throw new LtiRegistrationError('There are too many registrations.', 'LTI_REGISTRATION_LIMIT', 409)
      if (JSON.stringify(next) !== JSON.stringify(items)) persist(next)
      return next.length
    },

    remove(issuer, clientId, actor = null) {
      const found = items.find((item) => item.issuer === issuer && item.clientId === clientId)
      if (!found) throw new LtiRegistrationError('No such registration.', 'LTI_REGISTRATION_UNKNOWN', 404)
      persist(items.filter((item) => item !== found))
      record('lti.registration.removed', actor, found)
      return true
    },

    /**
     * The registration a launch or message belongs to, or the check that failed. Exact match on all three, so a
     * token from another issuer, a client the LMS never gave this tool, or a deployment not registered finds nothing.
     * @returns {{ ok: true, registration: object } | { ok: false, reason: 'unknown_issuer' | 'unknown_client' | 'unknown_deployment' }}
     */
    resolve({ issuer, clientId, deploymentId } = {}) {
      const byIssuer = items.filter((item) => typeof issuer === 'string' && item.issuer === issuer)
      if (!byIssuer.length) return { ok: false, reason: 'unknown_issuer' }
      const registration = byIssuer.find((item) => typeof clientId === 'string' && item.clientId === clientId)
      if (!registration) return { ok: false, reason: 'unknown_client' }
      if (typeof deploymentId !== 'string' || !registration.deploymentIds.includes(deploymentId)) return { ok: false, reason: 'unknown_deployment' }
      return { ok: true, registration: { ...registration, deploymentIds: [...registration.deploymentIds] } }
    },
  }
}

/** Parse a registrations file's text. Errors never repeat the text. */
export const parseLtiRegistrationsFile = (text) => {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new LtiRegistrationError('The LTI registrations file is not valid JSON.', 'LTI_FILE_INVALID', 500) }
  const list = Array.isArray(parsed) ? parsed : parsed?.registrations
  if (!Array.isArray(list)) throw new LtiRegistrationError('The LTI registrations file must be a list of registrations, or { "registrations": [...] }.', 'LTI_FILE_INVALID', 500)
  return list
}
