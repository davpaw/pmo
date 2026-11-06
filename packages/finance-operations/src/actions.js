import { paymentPlanDecidedEvent, paymentPostedEvent } from './events.js'

const WORK_UNITS = Object.freeze([
  'highered.finances.payment',
  'highered.finances.payment-plan',
])

const copy = (value) => JSON.parse(JSON.stringify(value))

/**
 * With an `audit` log (anything with `append({ event })`) an approved payment states `finances.payment_posted` and an
 * approved plan `finances.payment_plan_decided`, which the institution twin folds into money moved and plan status. A payment
 * whose payload has no whole amount in cents above zero is still recorded but states nothing.
 */
export const createFinanceActionHandlers = ({ records = [], now = () => new Date().toISOString(), audit = null } = {}) => Object.freeze(Object.fromEntries(WORK_UNITS.map((workUnitId) => [workUnitId, ({ proposal, step, actor }) => {
  if (proposal?.status !== 'approved') throw Object.assign(new Error('Only an approved proposal may reach the owning service.'), { code: 'NOT_APPROVED' })
  if (step?.workUnitId !== workUnitId) throw Object.assign(new Error('The proposal step does not match this handler.'), { code: 'WORK_UNIT_MISMATCH' })
  const record = Object.freeze({
    id: `${workUnitId.endsWith('payment-plan') ? 'plan' : 'payment'}-${records.length + 1}`, workUnitId, proposalId: proposal.id,
    subjectId: proposal.intent.subject.id, actorId: actor.id, at: now(), payload: copy(step.payload || {}),
  })
  records.push(record)
  const common = { studentId: record.subjectId, at: record.at, actorId: record.actorId, proposalId: proposal.id }
  if (audit && workUnitId === 'highered.finances.payment' && Number.isInteger(record.payload.amountCents) && record.payload.amountCents > 0) audit.append({ event: paymentPostedEvent({ ...common, amountCents: record.payload.amountCents }) })
  if (audit && workUnitId === 'highered.finances.payment-plan') audit.append({ event: paymentPlanDecidedEvent({ ...common, decision: 'approved' }) })
  return { recordId: record.id, status: 'recorded', workUnitId }
}])) )

export const FINANCE_ACTION_WORK_UNITS = WORK_UNITS
