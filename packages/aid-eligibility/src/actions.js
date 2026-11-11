/**
 * The aid-eligibility module's executors. Each beta propose unit owns a single execution path:
 * the module writes its own decision records, refuses unapproved or replayed proposals, and keeps
 * the approval metadata required for audit and policy traceability.
 */
const OUTCOMES = Object.freeze({
  'highered.aid-eligibility.exception-review': { collection: 'exception-reviews', outcome: 'approved' },
  'highered.aid-eligibility.rule-simulation': { collection: 'rule-simulations', outcome: 'saved' },
})

const WORK_UNITS = Object.freeze(Object.keys(OUTCOMES))
const copy = (value) => JSON.parse(JSON.stringify(value))
const refuse = (code, message) => Object.assign(new Error(message), { code })
const emit = (audit, event) => {
  if (!audit) return
  if (typeof audit === 'function') return audit({ event })
  if (typeof audit.append === 'function') return audit.append({ event })
}

export const createAidEligibilityActionRecords = ({ storage, failed = () => false } = {}) => {
  const key = 'aid-eligibility-actions-v1'
  if (!storage?.getItem || !storage?.setItem || !storage?.withLock) throw new TypeError('A locked record store is required.')
  const read = () => {
    try {
      if (failed()) throw new Error()
      const raw = storage.getItem(key)
      const rows = raw === null ? [] : JSON.parse(raw)
      if (!Array.isArray(rows) || rows.some((row) => !row?.id || !row.proposalId || !row.subjectId || !row.actorId
        || !Number.isInteger(row.stepIndex) || row.stepIndex < 0 || !Number.isFinite(Date.parse(row.at))
        || !OUTCOMES[row.workUnitId] || row.collection !== OUTCOMES[row.workUnitId].collection || row.outcome !== OUTCOMES[row.workUnitId].outcome
        || !Array.isArray(row.policyVersions) || !Array.isArray(row.approvedBy) || !row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload))
        || new Set(rows.map((row) => row.id)).size !== rows.length
        || new Set(rows.map((row) => JSON.stringify([row.proposalId, row.stepIndex]))).size !== rows.length) throw new Error()
      return copy(rows)
    } catch { throw refuse('ACTION_STORE_UNREADABLE', 'The aid-eligibility decision store cannot be read; refusing to start or execute.') }
  }
  read()
  return Object.freeze({ read, some: (test) => read().some(test), get length() { return read().length },
    withLock: (run) => storage.withLock(key, run),
    push(record) {
      const rows = [...read(), copy(record)]
      storage.setItem(key, JSON.stringify(rows))
      if (failed() || JSON.stringify(read()) !== JSON.stringify(rows)) throw refuse('ACTION_STORE_UNAVAILABLE', 'The aid-eligibility decision could not be durably recorded.')
    },
  })
}

export const createAidEligibilityActionHandlers = ({ records = [], audit = null, now = () => new Date().toISOString() } = {}) => Object.freeze(Object.fromEntries(WORK_UNITS.map((workUnitId) => [workUnitId, ({ proposal, step, actor, grant }) => {
  const run = () => {
    if (proposal?.status !== 'approved') throw refuse('NOT_APPROVED', 'Only an approved proposal may reach the owning service.')
    if (step?.workUnitId !== workUnitId) throw refuse('WORK_UNIT_MISMATCH', 'The proposal step does not match this handler.')
    const proposalSteps = Array.isArray(proposal?.steps) ? proposal.steps : []
    const stepIndex = proposalSteps.indexOf(step)
    if (proposalSteps.length && stepIndex < 0) throw refuse('STEP_NOT_IN_PROPOSAL', 'The step does not belong to this proposal.')
    const expiresAt = grant?.expiresAt ?? proposal.expiresAt
    if (expiresAt && !(Date.parse(expiresAt) > Date.parse(now()))) throw refuse('PROPOSAL_EXPIRED', 'The approval has expired; the proposal needs a new review.')
    if (stepIndex >= 0 && records.some((record) => record.proposalId === proposal.id && record.stepIndex === stepIndex)) throw refuse('ALREADY_EXECUTED', 'This proposal step has already been executed.')
    const { collection, outcome } = OUTCOMES[workUnitId]
    const policyVersions = copy(proposal.decision?.policyVersions || [])
    const approvedBy = (proposal.approvals || []).map(({ actorId, role }) => ({ actorId, role }))
    const record = Object.freeze({
      id: `aid-eligibility-${collection}-${records.length + 1}`, collection, workUnitId, proposalId: proposal.id, stepIndex,
      subjectId: proposal.intent.subject.id, actorId: actor.id, at: now(), outcome, policyVersions, approvedBy,
      payload: copy(step.payload || {}),
    })
    emit(audit, { type: 'aid-eligibility.action_recorded', at: record.at, recordId: record.id, workUnitId, proposalId: proposal.id, stepIndex, actorId: actor.id, outcome, policyVersions, approvedBy })
    records.push(record)
    return { recordId: record.id, status: 'recorded', workUnitId, collection, outcome, policyVersions, approvedBy }
  }
  return records.withLock ? records.withLock(run) : run()
}])) )

export const AID_ELIGIBILITY_ACTION_WORK_UNITS = WORK_UNITS
