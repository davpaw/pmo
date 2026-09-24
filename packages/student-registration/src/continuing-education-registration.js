/**
 * Registration-side seat requests for purchasable continuing-education offerings.
 *
 * This contract intentionally produces requests and confirmations rather than
 * mutating Catalog inventory. A production registration service performs the
 * idempotent inventory transaction and payment check behind these shapes.
 */

import { getOfferingSeatAvailability, validateLearningOffering } from '@highered/catalog'

export const CONTINUING_ED_REGISTRATION_STATES = Object.freeze([
  'hold_created', 'payment_pending', 'registered', 'waitlisted', 'expired', 'cancelled',
])

const text = (value) => String(value ?? '').trim()
const validInstant = (value) => Boolean(text(value)) && !Number.isNaN(new Date(value).valueOf())
const clone = (value) => JSON.parse(JSON.stringify(value))

const registrationId = (offeringId, learnerId, requestedAt) => `ce-registration-${offeringId}-${learnerId}-${new Date(requestedAt).valueOf()}`

/**
 * Creates an inventory-aware request. It is not itself an inventory hold: the
 * service that persists it must atomically claim a seat before returning it.
 */
export const requestContinuingEducationRegistration = ({ offering, learner = {}, requestedAt = new Date().toISOString(), holdExpiresAt } = {}) => {
  const errors = validateLearningOffering(offering)
  if (!text(learner.id)) errors.push('learner.id is required')
  if (!validInstant(requestedAt)) errors.push('requestedAt must be an ISO instant')
  if (errors.length) return { registration: null, errors }
  if (offering.status !== 'published') return { registration: null, errors: ['only published offerings may accept registration'] }

  const availability = getOfferingSeatAvailability(offering)
  const request = {
    id: registrationId(offering.id, learner.id, requestedAt),
    offeringSnapshot: { id: offering.id, courseId: offering.courseId, title: offering.title, catalogReleaseId: offering.catalogReleaseId },
    learner: { id: text(learner.id), type: text(learner.type || 'casual_learner'), email: text(learner.email) },
    requestedAt,
    availabilityAtRequest: availability,
    state: availability.seatsAvailable > 0 ? 'hold_created' : 'waitlisted',
    holdExpiresAt: availability.seatsAvailable > 0 ? text(holdExpiresAt) : '',
    policy: availability.seatsAvailable > 0
      ? 'Persist this request with an atomic inventory hold before collecting payment.'
      : 'No seat is reserved while waitlisted; release depends on an inventory transaction.',
  }
  if (request.state === 'hold_created' && (!validInstant(request.holdExpiresAt) || new Date(request.holdExpiresAt).valueOf() <= new Date(requestedAt).valueOf())) {
    return { registration: null, errors: ['a seat hold requires a holdExpiresAt after requestedAt'] }
  }
  if (request.state === 'waitlisted' && !availability.waitlistEnabled) return { registration: null, errors: ['offering is full and does not accept a waitlist'] }
  return { registration: request, errors: [] }
}

/** Confirms a persisted active hold only after the payment service returns a receipt. */
export const confirmContinuingEducationRegistration = ({ registration, paymentReceiptId, confirmedAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!registration || registration.state !== 'hold_created') errors.push('only an active seat hold may be confirmed')
  if (!text(paymentReceiptId)) errors.push('paymentReceiptId is required')
  if (!validInstant(confirmedAt)) errors.push('confirmedAt must be an ISO instant')
  if (validInstant(registration?.holdExpiresAt) && validInstant(confirmedAt) && new Date(confirmedAt).valueOf() > new Date(registration.holdExpiresAt).valueOf()) errors.push('seat hold has expired')
  if (errors.length) return { registration: null, errors }
  return {
    registration: {
      ...clone(registration), state: 'registered', confirmedAt, paymentReceiptId: text(paymentReceiptId),
      policy: 'Registration confirmation records a payment receipt reference; finance remains the payment and ledger authority.',
    },
    errors: [],
  }
}

