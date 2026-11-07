/**
 * The registration module's executors (step 7.3.3). Each beta propose unit of this module has one: it is the only code that
 * writes the module's decision records, it runs only for an approved proposal whose approval is still in force, and it
 * does so once per proposal step. Whether the decision is then carried out in the college's own system is the outbox's work
 * (platform-server action-outbox), not this module's.
 */
const OUTCOMES = Object.freeze({
  'highered.registration.override-request': { collection: 'overrides', outcome: 'approved' },
  'highered.registration.registration-change': { collection: 'enrollment-changes', outcome: 'approved' },
  'highered.registration.schedule-plan': { collection: 'schedule-plans', outcome: 'saved' },
  'highered.registration.waitlist': { collection: 'waitlist-entries', outcome: 'approved' },
})

const WORK_UNITS = Object.freeze(Object.keys(OUTCOMES))

const copy = (value) => JSON.parse(JSON.stringify(value))
const refuse = (code, message) => Object.assign(new Error(message), { code })

/** Private owner records over the platform's existing file/Postgres interface. Never exposed as a public read route. */
export const createRegistrationActionRecords = ({ storage, failed = () => false } = {}) => {
  const key = 'registration-actions-v1'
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
    } catch { throw refuse('ACTION_STORE_UNREADABLE', 'The registration decision store cannot be read; refusing to start or execute.') }
  }
  read() // Corrupt or unreadable is never an empty store.
  return Object.freeze({ read, some: (test) => read().some(test), get length() { return read().length },
    withLock: (run) => storage.withLock(key, run),
    push(record) {
      const rows = [...read(), copy(record)]
      storage.setItem(key, JSON.stringify(rows))
      if (failed() || JSON.stringify(read()) !== JSON.stringify(rows)) throw refuse('ACTION_STORE_UNAVAILABLE', 'The registration decision could not be durably recorded.')
    },
  })
}

/**
 * `records` is the module's own decision store; `audit` receives one plain event per execution before the record is written,
 * so a failed audit leaves no record behind and the step can be tried again.
 */
export const createRegistrationActionHandlers = ({ records = [], audit = () => {}, now = () => new Date().toISOString() } = {}) => Object.freeze(Object.fromEntries(WORK_UNITS.map((workUnitId) => [workUnitId, ({ proposal, step, actor, grant }) => {
  const run = () => {
  if (proposal?.status !== 'approved') throw refuse('NOT_APPROVED', 'Only an approved proposal may reach the owning service.')
  if (step?.workUnitId !== workUnitId) throw refuse('WORK_UNIT_MISMATCH', 'The proposal step does not match this handler.')
  const stepIndex = (proposal.steps || []).indexOf(step)
  if (stepIndex < 0) throw refuse('STEP_NOT_IN_PROPOSAL', 'The step does not belong to this proposal.')
  const expiresAt = grant?.expiresAt ?? proposal.expiresAt
  if (!expiresAt || !(Date.parse(expiresAt) > Date.parse(now()))) throw refuse('PROPOSAL_EXPIRED', 'The approval has expired; the proposal needs a new review.')
  if (records.some((record) => record.proposalId === proposal.id && record.stepIndex === stepIndex)) throw refuse('ALREADY_EXECUTED', 'This proposal step has already been executed.')
  const { collection, outcome } = OUTCOMES[workUnitId]
  const policyVersions = copy(proposal.decision?.policyVersions || [])
  const approvedBy = (proposal.approvals || []).map(({ actorId, role }) => ({ actorId, role }))
  const record = Object.freeze({
    id: `registration-${collection}-${records.length + 1}`, collection, workUnitId, proposalId: proposal.id, stepIndex,
    subjectId: proposal.intent.subject.id, actorId: actor.id, at: now(), outcome, policyVersions, approvedBy, payload: copy(step.payload || {}),
  })
  audit({ type: 'registration.action_recorded', at: record.at, recordId: record.id, workUnitId, proposalId: proposal.id, stepIndex, actorId: actor.id, outcome, policyVersions, approvedBy })
  records.push(record)
  return { recordId: record.id, status: 'recorded', workUnitId, collection, outcome, policyVersions, approvedBy }
  }
  return records.withLock ? records.withLock(run) : run()
}])))

export const REGISTRATION_ACTION_WORK_UNITS = WORK_UNITS
