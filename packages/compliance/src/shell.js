import { DESIGN_POLICIES } from '../../../src/contracts/module-designs.js'
import { createComplianceReadHandlers } from './handlers.js'
import { COMPLIANCE_OVERSIGHT_ROLES, COMPLIANCE_WORK_UNITS } from './work-units.js'
import { FINDINGS, SEVERITIES } from './review.js'

/**
 * The compliance role shell: who it is for, what its screens are, and the overview a compliance officer lands on.
 *
 * Every screen is one of the existing compliance work units, so nothing here reads or writes outside the policy
 * gate. The overview is totals only: how many obligations are due or overdue and how many attestations are still
 * outstanding. It never names a staff member (the aggregate tier), so "who has not completed" is answered as a count
 * and the list of people stays with each person's own obligations view.
 */
export const COMPLIANCE_ROLE = 'compliance-officer'
export const DUE_SOON_DAYS = 30

const screen = (id, label, workUnitId, kind, summary) => Object.freeze({ id, label, workUnitId, kind, summary })

export const COMPLIANCE_ROLE_SHELL = Object.freeze({
  id: 'compliance',
  role: COMPLIANCE_ROLE,
  roles: COMPLIANCE_OVERSIGHT_ROLES,
  label: 'Compliance',
  tier: 'aggregate',
  home: 'overview',
  screens: Object.freeze([
    screen('overview', 'Overview', COMPLIANCE_WORK_UNITS.obligation, 'read', 'Obligations due and overdue, and how many attestations are outstanding.'),
    screen('policies', 'Policies', COMPLIANCE_WORK_UNITS.policy, 'read', 'The policies in effect that decide who approves what.'),
    screen('consent', 'Consent and disclosure', COMPLIANCE_WORK_UNITS.consent, 'propose', 'Record or withdraw consent and log a disclosure; a named approver decides.'),
    screen('incidents', 'Incidents and holds', COMPLIANCE_WORK_UNITS.incident, 'propose', 'Open an incident or a retention hold; a named approver decides.'),
    screen('evidence', 'Evidence export', COMPLIANCE_WORK_UNITS.evidenceExport, 'propose', 'Request an evidence export; a named approver decides and the export is audited.'),
  ]),
})

const DAY = 24 * 60 * 60 * 1000

const stateOf = (row, at) => {
  if (row.outstanding === 0) return 'complete'
  if (Date.parse(row.dueAt) < Date.parse(at)) return 'overdue'
  return Date.parse(row.dueAt) <= Date.parse(at) + DUE_SOON_DAYS * DAY ? 'due-soon' : 'upcoming'
}

/**
 * The overview for one compliance officer, or an auditor or administrator, from the compliance service.
 * @returns {{ found: boolean, refused?: boolean, message?: string, asOf?: string, totals?: object, obligations?: object[], policies?: object, findings?: object }}
 */
export const buildComplianceHome = (service, { actor, now = new Date().toISOString(), policies = DESIGN_POLICIES, findings = FINDINGS } = {}) => {
  if (!(actor?.roles ?? []).some((role) => COMPLIANCE_ROLE_SHELL.roles.includes(role))) {
    return { found: false, refused: true, message: 'The compliance overview is for compliance oversight roles.' }
  }
  const regulation = new Map(service.obligations().map((item) => [item.id, item.regulation ?? null]))
  const obligations = service.completion().map((row) => ({
    obligationId: row.obligationId, name: row.name, regulation: regulation.get(row.obligationId) ?? null, dueAt: row.dueAt,
    assigned: row.assigned, complete: row.complete, outstanding: row.outstanding, state: stateOf(row, now),
  })).sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt)) || a.obligationId.localeCompare(b.obligationId))
  const count = (state) => obligations.filter((row) => row.state === state).length
  const inEffect = createComplianceReadHandlers(service, { policies, now: () => now })[COMPLIANCE_WORK_UNITS.policy]({ query: {} })
  const open = findings.filter((item) => item.status === 'open')
  return {
    found: true,
    asOf: now,
    totals: {
      obligations: obligations.length, overdue: count('overdue'), dueSoon: count('due-soon'), complete: count('complete'),
      assigned: obligations.reduce((sum, row) => sum + row.assigned, 0), outstanding: obligations.reduce((sum, row) => sum + row.outstanding, 0),
    },
    obligations,
    policies: { inEffect: inEffect.policies.length + inEffect.more, titles: inEffect.policies.map((item) => item.title) },
    findings: { open: open.length, bySeverity: Object.fromEntries(SEVERITIES.map((severity) => [severity, open.filter((item) => item.severity === severity).length])) },
  }
}
