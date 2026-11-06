import { createEvent } from '../../../src/contracts/event.js'

/**
 * The institutional facts finance work leaves behind. The institution twin folds these into where money has moved and
 * where a payment plan request stands: amounts are whole cents above zero, a decision is `approved` or `declined`.
 * Nothing here moves money or decides a plan; each helper only states what an approved action already did.
 */
export const FINANCE_EVENT_TYPES = Object.freeze({
  paymentPosted: 'finances.payment_posted',
  planProposed: 'finances.payment_plan_proposed',
  planDecided: 'finances.payment_plan_decided',
  termsChanged: 'finances.plan_terms_changed',
})

const wholeCents = (value) => Number.isInteger(value) && value > 0
const person = (id) => ({ kind: 'person', id })
const caused = (proposalId) => (proposalId ? { proposalId } : null)
const student = (studentId) => {
  if (typeof studentId !== 'string' || !studentId.trim()) throw new TypeError('A finance event needs the student it is about.')
  return [{ type: 'student', id: studentId }]
}

export const paymentPostedEvent = ({ studentId, amountCents, at, actorId = '', proposalId = null }) => {
  if (!wholeCents(amountCents)) throw new TypeError('A payment event needs a whole number of cents above zero.')
  return createEvent({ type: FINANCE_EVENT_TYPES.paymentPosted, entityRefs: student(studentId), actor: actorId ? person(actorId) : { kind: 'system', id: 'finance-operations' }, at, causedBy: caused(proposalId), payload: { amountCents } })
}

export const paymentPlanProposedEvent = ({ studentId, at, actorId = '', proposalId = null }) => createEvent({
  type: FINANCE_EVENT_TYPES.planProposed, entityRefs: student(studentId), actor: actorId ? person(actorId) : { kind: 'system', id: 'finance-operations' }, at, causedBy: caused(proposalId),
})

export const paymentPlanDecidedEvent = ({ studentId, decision, at, actorId = '', proposalId = null }) => {
  if (!['approved', 'declined'].includes(decision)) throw new TypeError('A plan decision is approved or declined.')
  return createEvent({ type: FINANCE_EVENT_TYPES.planDecided, entityRefs: student(studentId), actor: actorId ? person(actorId) : { kind: 'system', id: 'finance-operations' }, at, causedBy: caused(proposalId), payload: { decision } })
}

export const planTermsChangedEvent = ({ before, after, at, actorId = '' }) => createEvent({
  type: FINANCE_EVENT_TYPES.termsChanged, actor: actorId ? person(actorId) : { kind: 'system', id: 'finance-operations' }, at,
  payload: { before: { maxInstallments: before.maxInstallments, minBalanceCents: before.minBalanceCents }, after: { maxInstallments: after.maxInstallments, minBalanceCents: after.minBalanceCents } },
})
