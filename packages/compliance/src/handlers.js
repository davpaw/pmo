import { createEvent } from '../../../src/contracts/event.js'
import { DESIGN_POLICIES } from '../../../src/contracts/module-designs.js'
import { createComplianceService } from './index.js'

/**
 * Behaviour behind the compliance work units.
 *
 * The two read units answer from the dataset and the policy set. The three
 * propose units change something, so they run only as the executor of an
 * approved proposal: createComplianceExecutor hands the result to the proposal
 * service, which is the gate, and the executor refuses again on its own if the
 * proposal it is given has not been approved (defence in depth, as in
 * student-records).
 *
 * Every disclosure writes a disclosure-log entry and an audit event. Audit
 * events carry ids, codes and counts, not the free text of an incident or the
 * name of a recipient's contact (findings F-01, F-05, F-23).
 */
export const COMPLIANCE_WORK_UNITS = Object.freeze({
  policy: 'highered.compliance.policy',
  obligation: 'highered.compliance.obligation',
  consent: 'highered.compliance.consent',
  incident: 'highered.compliance.incident',
  evidenceExport: 'highered.compliance.evidence-export',
})

const COMPLETION_ROLES = Object.freeze(['institution-admin', 'auditor'])
const MAX_POLICIES = 10

const inEffect = (policy, at) => policy.effectiveFrom <= at.slice(0, 10) && (!policy.effectiveUntil || policy.effectiveUntil > at.slice(0, 10))

/** Reads: ({ actor, subject, query }) => data, in the form the platform's readHandlers expects. */
export const createComplianceReadHandlers = (service = createComplianceService(), { policies = DESIGN_POLICIES, now = () => new Date().toISOString() } = {}) => Object.freeze({
  [COMPLIANCE_WORK_UNITS.policy]: ({ query = {} } = {}) => {
    const q = String(query.q || '').trim().toLowerCase().slice(0, 100)
    const workUnitId = typeof query.workUnitId === 'string' ? query.workUnitId : null
    const at = now()
    const matches = policies
      .filter((policy) => inEffect(policy, at))
      .filter((policy) => !workUnitId || policy.appliesTo?.workUnitIds?.includes(workUnitId))
      .filter((policy) => !q || [policy.id, policy.title, policy.explanation, policy.objective].join(' ').toLowerCase().includes(q))
    return {
      found: matches.length > 0,
      policies: matches.slice(0, MAX_POLICIES).map((policy) => ({
        id: policy.id, title: policy.title, effect: policy.effect, explanation: policy.explanation, effectiveFrom: policy.effectiveFrom, workUnitIds: [...(policy.appliesTo?.workUnitIds || [])],
      })),
      more: Math.max(0, matches.length - MAX_POLICIES),
      message: matches.length ? undefined : 'No policy in effect matches that.',
    }
  },

  [COMPLIANCE_WORK_UNITS.obligation]: ({ actor, subject, query = {} } = {}) => {
    if (query.view === 'completion') {
      // Totals only, and only for the roles that oversee compliance; no staff are named.
      if (!(actor?.roles || []).some((role) => COMPLETION_ROLES.includes(role))) {
        return { found: false, refused: true, message: 'Organisation-wide completion is for compliance oversight roles.' }
      }
      return { found: true, view: 'completion', obligations: service.completion() }
    }
    const byId = new Map(service.obligations().map((item) => [item.id, item]))
    const rows = service.attestations({ staffId: subject }).map((row) => {
      const obligation = byId.get(row.obligationId)
      return { obligationId: row.obligationId, name: obligation?.name || row.obligationId, regulation: obligation?.regulation || null, dueAt: obligation?.dueAt || null, status: row.status, outstanding: row.status !== 'complete' }
    })
    if (!rows.length) return { found: false, message: 'No compliance obligations are assigned to this person.' }
    return { found: true, view: 'mine', obligations: rows, outstanding: rows.filter((row) => row.outstanding).length }
  },
})

export class ComplianceExecutionError extends Error {
  constructor(errors) {
    super(errors.join(' '))
    this.name = 'ComplianceExecutionError'
    this.code = 'COMPLIANCE_NOT_AUTHORIZED'
    this.errors = errors
  }
}

const EXECUTABLE_UNITS = Object.freeze([COMPLIANCE_WORK_UNITS.consent, COMPLIANCE_WORK_UNITS.incident, COMPLIANCE_WORK_UNITS.evidenceExport])

/** Why an approved proposal may not run here. Empty means it may. */
export const complianceExecutionErrors = (proposal) => {
  if (!proposal || typeof proposal !== 'object') return ['An approved proposal is required.']
  const errors = []
  if (proposal.status !== 'approved') errors.push(`An approved proposal is required; this one is ${proposal.status || 'unknown'}.`)
  if (proposal.decision?.executable !== true) errors.push('Policy has not cleared this proposal to run.')
  if (!Array.isArray(proposal.approvals) || !proposal.approvals.length) errors.push('No approval is recorded on this proposal.')
  if (!proposal.id) errors.push('The proposal has no id.')
  if (!proposal.intent?.subject?.id) errors.push('The proposal names no subject.')
  const steps = Array.isArray(proposal.steps) ? proposal.steps : []
  if (!steps.length) errors.push('The proposal has no steps.')
  for (const step of steps) {
    if (!EXECUTABLE_UNITS.includes(step.workUnitId)) errors.push(`${step.workUnitId} is not a compliance action.`)
  }
  return errors
}

const requireFor = (payload, studentId, subjectId) => {
  if (studentId !== undefined && studentId !== null && studentId !== subjectId) {
    throw new ComplianceExecutionError(['The proposal is about a different person than the record it would change.'])
  }
  return payload
}

/**
 * The executor passed to proposals.execute(id, { executor }).
 *
 * records: createComplianceRecords(); consent: { scopesFor, set } (the platform consent store);
 * audit: { append({ event }) }; service: createComplianceService().
 */
export const createComplianceExecutor = ({ records, consent, audit, service = createComplianceService(), now = () => new Date().toISOString() } = {}) => {
  if (!records || typeof records.logDisclosure !== 'function') throw new TypeError('The compliance executor needs compliance records.')
  if (!audit || typeof audit.append !== 'function') throw new TypeError('The compliance executor needs an audit log: every disclosure is audited.')

  const emit = (proposal, type, entityRefs, payload) => audit.append({
    event: createEvent({
      type,
      entityRefs,
      actor: { kind: 'system', id: 'compliance' },
      at: now(),
      causedBy: { ...(proposal.intentId ? { intentId: proposal.intentId } : {}), proposalId: proposal.id },
      payload: { ...payload, approvedBy: proposal.approvals.map((approval) => approval.actorId) },
    }),
  })
  const approverIds = (proposal) => proposal.approvals.map((approval) => approval.actorId)

  const consentUnit = (proposal, payload, subjectId) => {
    const action = payload?.action
    if (action === 'disclose') {
      requireFor(payload, payload.studentId, subjectId)
      const entry = records.logDisclosure({
        studentId: subjectId, recipient: payload.recipient, purpose: payload.purpose, records: payload.records,
        basis: payload.basis, consentScope: payload.consentScope, proposalId: proposal.id, approvedBy: approverIds(proposal),
      })
      emit(proposal, 'compliance.disclosure_logged', [{ type: 'person', id: subjectId }, { type: 'disclosure', id: entry.id }], {
        basis: entry.basis, records: entry.records, consentScope: entry.consentScope,
      })
      return { action, disclosureId: entry.id }
    }
    if (action === 'grant' || action === 'withdraw') {
      if (!consent || typeof consent.set !== 'function') throw new ComplianceExecutionError(['No consent store is configured.'])
      const scopes = Array.isArray(payload.scopes) ? payload.scopes : []
      if (!scopes.length) throw new ComplianceExecutionError(['Name the consent scopes to change.'])
      const current = consent.scopesFor(subjectId)
      const next = action === 'grant' ? [...current, ...scopes] : current.filter((scope) => !scopes.includes(scope))
      const result = consent.set(subjectId, next)
      emit(proposal, 'compliance.consent_recorded', [{ type: 'person', id: subjectId }], { action, granted: result.granted, withdrawn: result.withdrawn })
      return { action, granted: result.granted, withdrawn: result.withdrawn }
    }
    throw new ComplianceExecutionError(['The consent action must be grant, withdraw or disclose.'])
  }

  const incidentUnit = (proposal, payload, subjectId) => {
    const action = payload?.action || 'report'
    if (action === 'report') {
      const incident = records.openIncident({
        category: payload.category, severity: payload.severity, summary: payload.summary, reportedBy: subjectId,
        studentIds: payload.studentIds || [], proposalId: proposal.id,
      })
      // The summary stays in the record. The event names the incident, its category and how many students.
      emit(proposal, 'compliance.incident_opened', [{ type: 'incident', id: incident.id }], { category: incident.category, severity: incident.severity, students: incident.studentIds.length })
      return { action, incidentId: incident.id }
    }
    if (action === 'place_hold') {
      requireFor(payload, payload.studentId, subjectId)
      const hold = records.placeHold({ recordClass: payload.recordClass, studentId: payload.studentId, reason: payload.reason, placedBy: subjectId, proposalId: proposal.id })
      emit(proposal, 'compliance.hold_placed', [{ type: 'hold', id: hold.id }], { scope: hold.scope, reason: hold.reason })
      return { action, holdId: hold.id }
    }
    if (action === 'release_hold') {
      const hold = records.releaseHold(payload.holdId, { releasedBy: subjectId, proposalId: proposal.id })
      emit(proposal, 'compliance.hold_released', [{ type: 'hold', id: hold.id }], { scope: hold.scope })
      return { action, holdId: hold.id }
    }
    throw new ComplianceExecutionError(['The incident action must be report, place_hold or release_hold.'])
  }

  const exportUnit = (proposal, payload, subjectId) => {
    const range = { from: payload?.range?.from, to: payload?.range?.to }
    const manifest = {
      kind: payload?.kind,
      range,
      obligations: service.completion(),
      ...records.counts(range),
    }
    // Counts and obligation totals only; no names, no free text, no staff (F-23).
    const entry = records.recordExport({ kind: manifest.kind, range, counts: { disclosures: manifest.disclosures, incidents: manifest.incidents, holds: manifest.holds, obligations: manifest.obligations.length }, requestedBy: subjectId, proposalId: proposal.id })
    emit(proposal, 'compliance.evidence_exported', [{ type: 'export', id: entry.id }], { kind: entry.kind, range, counts: entry.counts })
    return { exportId: entry.id, manifest: { ...manifest, producedAt: entry.producedAt } }
  }

  const RUNNERS = {
    [COMPLIANCE_WORK_UNITS.consent]: consentUnit,
    [COMPLIANCE_WORK_UNITS.incident]: incidentUnit,
    [COMPLIANCE_WORK_UNITS.evidenceExport]: exportUnit,
  }

  return ({ proposal } = {}) => {
    const errors = complianceExecutionErrors(proposal)
    if (errors.length) throw new ComplianceExecutionError(errors)
    const subjectId = proposal.intent.subject.id
    return { proposalId: proposal.id, steps: proposal.steps.map((step) => ({ workUnitId: step.workUnitId, ...RUNNERS[step.workUnitId](proposal, step.payload || {}, subjectId) })) }
  }
}
