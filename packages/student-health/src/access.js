import { HEALTH_CONSENT_SCOPE } from '../../../src/contracts/student-health.js'
export { HEALTH_CONSENT_SCOPE }

/** Context is supplied by the authenticated server, never by query/body fields. */
export const healthAccess = ({ actor, subject, consentScopes, query = {} } = {}) => {
  if (!actor?.id || !subject || !Array.isArray(actor.roles)) return { found:false, denied:true, message:'A signed-in person is required.' }
  const own = actor.id === subject && actor.roles.includes('student')
  const staff = actor.roles.includes('health-staff') && typeof query.accessReason === 'string' && Boolean(query.accessReason.trim())
  if (!own && !staff) return { found:false, denied:true, message:'Only the student or health staff with a stated purpose may read health status.' }
  if (!Array.isArray(consentScopes) || !consentScopes.includes(HEALTH_CONSENT_SCOPE)) return { found:false, consentRequired:true, message:'The student’s consent is required before health status is read.' }
  return null
}
