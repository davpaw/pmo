/**
 * The consent scope for sharing a support appointment with the staff who decide it (step 8.27.46).
 *
 * A booking, a move and a cancel of a confirmed appointment each reach an advisor or a support coach to decide. The
 * student's own say-so is this named scope, held by the consent store; it is not a request field. The college's policy
 * (`support.appointment-requests.consent` in services-policies.js) requires it, so it is off until the student turns it on.
 * Taking back a request the office has not yet seen needs no sharing and so needs no consent.
 */
export const SUPPORT_APPOINTMENT_CONSENT_SCOPE = 'support-appointment'
export const SUPPORT_APPOINTMENT_UNITS = Object.freeze([
  'highered.support.appointment-booking',
  'highered.support.appointment-reschedule',
  'highered.support.appointment-cancel',
])
/** The code a refused request carries, so a screen can say why in its own words. */
export const SUPPORT_CONSENT_REQUIRED = 'CONSENT_REQUIRED'
