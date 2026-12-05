import { createComplianceExecutor } from './handlers.js'

const OUTCOMES = Object.freeze({
  'highered.compliance.consent': { collection: 'consent-decisions', outcome: 'consent_effective' },
  'highered.compliance.incident': { collection: 'incident-decisions', outcome: 'approved_for_handoff' },
  'highered.compliance.evidence-export': { collection: 'evidence-export-decisions', outcome: 'export_prepared' },
})

const WORK_UNITS = Object.freeze(Object.keys(OUTCOMES))

const copy = (value) => JSON.parse(JSON.stringify(value))
const refuse = (code, message) => Object.assign(new Error(message), { code })

/** Private owner records over the platform's existing file/Postgres interface. Never exposed as a public read route. */
export const createComplianceActionRecords = ({ storage, failed = () => false } = {}) => {
  const key = 'compliance-actions-v1'
  if (!storage?.getItem || !storage?.setItem || !storage?.withLock) throw new TypeError('A locked record store is required.')
  const read = () => {
    try {
      if (failed()) throw new Error()
      const raw = storage.getItem(key)
      const rows = raw === null ? [] : JSON.parse(raw)
      if (!Array.isArray(rows) || rows.some((row) => !row?.id || !row.proposalId || !row.subjectId || !row.actorId
        || !Number.isInteger(row.stepIndex) || row.stepIndex < 0 || !Number.isFinite(Date.parse(row.at))
        || !OUTCOMES[row.workUnitId] || row.collection !== OUTCOMES[row.workUnitId].collection || row.outcome !== OUTCOMES[row.workUnitId].outcome
        || !['pending', 'completed'].includes(row.status) || !Array.isArray(row.policyVersions) || !Array.isArray(row.approvedBy) || !row.payload || typeof row.payload !== 'object' || Array.isArray(row.payload))
        || new Set(rows.map((row) => row.id)).size !== rows.length
        || new Set(rows.map((row) => JSON.stringify([row.proposalId, row.stepIndex]))).size !== rows.length) throw new Error()
      if (failed()) throw new Error()
      return copy(rows)
    } catch { throw refuse('ACTION_STORE_UNREADABLE', 'The compliance decision store cannot be read; refusing to start or execute.') }
  }
  read()
  return Object.freeze({ read, some: (test) => read().some(test), get length() { return read().length },
    withLock: (run) => storage.withLock(key, run),
    complete(id, result) {
      const rows = read().map(row => row.id === id ? { ...row, status: 'completed', result: copy(result) } : row)
      storage.setItem(key, JSON.stringify(rows))
      if (failed() || JSON.stringify(read()) !== JSON.stringify(rows)) throw refuse('ACTION_STORE_UNAVAILABLE', 'The compliance outcome could not be durably recorded.')
    },
    push(record) {
      const rows = [...read(), copy(record)]
      storage.setItem(key, JSON.stringify(rows))
      if (failed() || JSON.stringify(read()) !== JSON.stringify(rows)) throw refuse('ACTION_STORE_UNAVAILABLE', 'The compliance decision could not be durably recorded.')
    },
  })
}

/**
 * `records` is the module's own decision store; `audit` receives one plain event per execution before the record is written,
 * so a failed audit leaves no record behind and the step can be tried again.
 */
/** Consent takes effect locally; evidence exports are prepared locally. Incidents
 * record an approved handoff for the existing case-queue outbox. */
export const createComplianceActionHandlers = ({ records, complianceRecords, context, audit, now = () => new Date().toISOString() } = {}) => {
 if (!records?.read || !records?.complete || !complianceRecords || typeof context !== 'function' || typeof audit !== 'function') throw new TypeError('Compliance needs durable receipts, its records, current context and an execution audit writer.')
 return Object.freeze(Object.fromEntries(WORK_UNITS.map(workUnitId => [workUnitId, ({ proposal, step, actor, grant }) => records.withLock(() => {
  if (proposal?.status !== 'approved' || proposal.decision?.executable !== true || !proposal.approvals?.length) throw refuse('NOT_APPROVED', 'Policy-cleared approval is required.')
  const stepIndex = proposal.steps?.indexOf(step)
  if (step?.workUnitId !== workUnitId || !(stepIndex >= 0)) throw refuse('WORK_UNIT_MISMATCH', 'The compliance step must belong to its approved proposal.')
  if (!grant || grant.proposalId !== proposal.id || !Array.isArray(grant.workUnitIds) || !grant.workUnitIds.includes(workUnitId)) throw refuse('GRANT_SCOPE_MISMATCH', 'The grant must cover this compliance proposal and step.')
  if (!(Date.parse(grant.expiresAt) > Date.parse(now())) || (proposal.expiresAt && !(Date.parse(proposal.expiresAt) > Date.parse(now())))) throw refuse('PROPOSAL_EXPIRED', 'The compliance approval or grant expired.')
  const prior = records.read().find(row => row.proposalId === proposal.id && row.stepIndex === stepIndex)
  if (prior) throw refuse(prior.status === 'completed' ? 'ALREADY_EXECUTED' : 'EXECUTION_PENDING', 'This compliance step already started; inspect the receipt instead of replaying it.')
  if (!actor?.id || !proposal.intent?.subject?.id) throw refuse('INVALID_ACTOR', 'The compliance actor and subject are required.')
  const { collection, outcome } = OUTCOMES[workUnitId]
  const policyVersions = copy(proposal.decision.policyVersions || []), approvedBy = proposal.approvals.map(({ actorId, role }) => ({ actorId, role }))
  const receipt = { id: `compliance-${collection}-${records.length + 1}`, collection, workUnitId, proposalId: proposal.id, stepIndex, subjectId: proposal.intent.subject.id, actorId: actor.id, at: now(), outcome, policyVersions, approvedBy, payload: copy(step.payload || {}), status: 'pending' }
  audit({ type: 'compliance.action_started', recordId: receipt.id, workUnitId, proposalId: proposal.id, stepIndex, actorId: actor.id, at: receipt.at, outcome, policyVersions, approvedBy })
  records.push(receipt)
  let result = { recordId: receipt.id, status: 'recorded', workUnitId, collection, outcome, policyVersions, approvedBy }
  if (workUnitId !== 'highered.compliance.incident') {
   const done = createComplianceExecutor({ records: complianceRecords, ...context(), now })({ proposal: { ...proposal, steps: [step] } }).steps[0]
   result = { ...result, ...(workUnitId.endsWith('.evidence-export') ? { recordId: done.exportId, status: 'prepared', artifact: done.manifest } : { result: done }) }
  }
  records.complete(receipt.id, result)
  return result
 })])))
}
export const COMPLIANCE_ACTION_WORK_UNITS = WORK_UNITS
