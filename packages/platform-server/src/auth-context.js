import { createHash } from 'node:crypto'

/** Authentication-only metadata: non-enumerable so it never enters an API actor, proposal or audit payload. */
export const AUTH_CONTEXT = Symbol('credential-context')
export const credentialHash = (kind, value) => createHash('sha256').update(`${kind}:${value}`).digest('hex')
export const withAuthContext = (actor, context) => Object.defineProperty(actor, AUTH_CONTEXT, { value: Object.freeze(context) })
export const safePersonId = (id) => String(id).includes('@') ? `principal-${credentialHash('person', id)}` : String(id)

/** Only a verified provider's MFA authentication time qualifies; request bodies and channel names do not. */
export const hasRecentStepUp = (actor, now = new Date().toISOString()) => {
  const at = Date.parse(actor?.[AUTH_CONTEXT]?.stepUpAt)
  const age = Date.parse(now) - at
  return Number.isFinite(at) && age >= 0 && age <= 5 * 60 * 1000
}
