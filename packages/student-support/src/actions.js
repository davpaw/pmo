const WORK_UNITS = Object.freeze([
  'highered.support.service-request',
  'highered.support.appointment',
  'highered.support.case-message',
])

const copy = (value) => JSON.parse(JSON.stringify(value))

export const createSupportActionHandlers = ({ records = [], now = () => new Date().toISOString() } = {}) => Object.freeze(Object.fromEntries(WORK_UNITS.map((workUnitId) => [workUnitId, ({ proposal, step, actor }) => {
  if (proposal?.status !== 'approved') throw Object.assign(new Error('Only an approved proposal may reach the owning service.'), { code: 'NOT_APPROVED' })
  if (step?.workUnitId !== workUnitId) throw Object.assign(new Error('The proposal step does not match this handler.'), { code: 'WORK_UNIT_MISMATCH' })
  const record = Object.freeze({
    id: `support-action-${records.length + 1}`, workUnitId, proposalId: proposal.id,
    subjectId: proposal.intent.subject.id, actorId: actor.id, at: now(), payload: copy(step.payload || {}),
  })
  records.push(record)
  return { recordId: record.id, status: 'recorded', workUnitId }
}])) )

export const SUPPORT_ACTION_WORK_UNITS = WORK_UNITS
