// One college per deployment (see tenancy.js): this binding rejects another college; it never selects a tenant.
import { INSTITUTION_ENV, INSTITUTION_IDENTITY_VERSION, institutionIdentity, validateInstitutionIdentity } from '../../../src/contracts/institution-identity.js'
import { isLocalMode } from './dev-tokens.js'

export const INSTITUTION_BINDING_RECORD = 'institution-identity-v1'
export class InstitutionBindingError extends Error {
 constructor(code, message) { super(message); this.name = 'InstitutionBindingError'; this.code = code }
}
const refuse = (code, message) => { throw new InstitutionBindingError(code, message) }
export const institutionFromEnvironment = ({ env = {}, host = env.PLATFORM_HOST || '127.0.0.1' } = {}) => {
 const id = env[INSTITUTION_ENV.id], displayName = env[INSTITUTION_ENV.displayName]
 if (!id && !displayName && isLocalMode({ env, host })) return null
 const result = institutionIdentity({ id, displayName })
 if (result.errors.length) refuse('INSTITUTION_IDENTITY_REQUIRED', `${INSTITUTION_ENV.id} and ${INSTITUTION_ENV.displayName} must identify this college before the platform starts. ${result.errors.join(' ')}`)
 return result.identity
}

/** The public binding is kept in the policy store, outside encrypted personal records.
 * Its existing lock serializes first-start claims in both file and Postgres stores.
 * Check it before any encryption sweep, so a mismatched deployment cannot reseal another college's records.
 */
export const bindInstitutionStore = ({ storage, identity, now = () => new Date().toISOString() }) => {
 const policy = storage?.policy
 if (!policy?.withLock || !policy.getItem || !policy.setItem) refuse('INSTITUTION_STORAGE_UNAVAILABLE', 'The institution binding needs a locked durable policy store.')
 try { return policy.withLock(INSTITUTION_BINDING_RECORD, () => {
  const raw = policy.getItem(INSTITUTION_BINDING_RECORD)
  if (storage.failed()) refuse('INSTITUTION_STORAGE_UNAVAILABLE', 'The institution binding could not be read.')
  if (raw !== null) {
   let held
   try { held = JSON.parse(raw) } catch { refuse('INSTITUTION_BINDING_UNREADABLE', 'The institution binding is unreadable; restore its verified backup before starting.') }
   if (held?.version !== INSTITUTION_IDENTITY_VERSION || validateInstitutionIdentity(held).length || typeof held.boundAt !== 'string' || !Number.isFinite(Date.parse(held.boundAt))) refuse('INSTITUTION_BINDING_UNREADABLE', 'The institution binding is invalid; restore its verified backup before starting.')
   if (!identity || held.id !== identity.id || held.displayName !== identity.displayName) refuse('INSTITUTION_BINDING_MISMATCH', 'This store is already recorded for a different institution identity. Restore the original settings or use this college’s separate store. Never edit or remove the binding to reuse another college’s records.')
   return Object.freeze({ id: held.id, displayName: held.displayName, boundAt: held.boundAt })
  }
  // An unconfigured local demo stays unbound. Production/non-loopback startup requires both settings above.
  if (!identity) return null
  const binding = { version: INSTITUTION_IDENTITY_VERSION, ...identity, boundAt: now() }
  if (typeof binding.boundAt !== 'string' || !Number.isFinite(Date.parse(binding.boundAt))) refuse('INSTITUTION_BINDING_INVALID', 'The institution binding needs a valid timestamp.')
  policy.setItem(INSTITUTION_BINDING_RECORD, JSON.stringify(binding))
  if (storage.failed() || policy.getItem(INSTITUTION_BINDING_RECORD) !== JSON.stringify(binding)) refuse('INSTITUTION_STORAGE_UNAVAILABLE', 'The institution identity could not be durably recorded; refusing to start.')
  return Object.freeze({ ...identity, boundAt: binding.boundAt })
 }) } catch (error) {
  if (error instanceof InstitutionBindingError) throw error
  refuse('INSTITUTION_STORAGE_UNAVAILABLE', 'The institution binding could not be durably read or written; refusing to start.')
 }
}
