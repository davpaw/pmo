import { createPolicy, validatePolicy } from './policy.js'

/**
 * Who approves each compliance action, as versioned policy data. Without a
 * named approver the default rule lets any person approver clear a consent,
 * an incident or an evidence export. The separation-of-duties rule is judged
 * against each approval, using the proposal's subject, which a caller cannot
 * override.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

const CONSENT = 'highered.compliance.consent'
const INCIDENT = 'highered.compliance.incident'
const EVIDENCE_EXPORT = 'highered.compliance.evidence-export'

export const COMPLIANCE_POLICIES = Object.freeze([
  policy({
    id: 'compliance.consent-registrar',
    title: 'The registrar approves consent and disclosure changes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: [CONSENT] },
    objective: 'Granting or withdrawing a consent decides who may see a student record, so the office that answers for student records checks it first.',
    explanation: 'Granting or withdrawing a consent or disclosure needs the registrar.',
    dependsOn: [{ type: 'module', id: 'compliance' }, { type: 'role', id: 'registrar' }],
  }),
  policy({
    id: 'compliance.incident-compliance-officer',
    title: 'The compliance officer approves a reported compliance concern before it is opened',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'compliance-officer',
    appliesTo: { workUnitIds: [INCIDENT] },
    objective: 'An opened incident starts a regulatory clock and names people, so the person who answers for compliance decides it is opened.',
    explanation: 'Opening a compliance incident needs the compliance officer.',
    dependsOn: [{ type: 'module', id: 'compliance' }, { type: 'role', id: 'compliance-officer' }],
  }),
  policy({
    id: 'compliance.evidence-export-compliance-officer',
    title: 'The compliance officer approves an audit evidence export',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'compliance-officer',
    appliesTo: { workUnitIds: [EVIDENCE_EXPORT] },
    objective: 'Audit evidence leaves the portal and names people, so the person who answers for compliance releases it.',
    explanation: 'Exporting audit evidence needs the compliance officer.',
    dependsOn: [{ type: 'module', id: 'compliance' }, { type: 'role', id: 'compliance-officer' }],
  }),
  policy({
    id: 'compliance.subject-cannot-approve',
    title: 'Nobody approves a compliance action about themselves',
    kind: 'separation_of_duties', effect: 'deny',
    appliesTo: { workUnitIds: [CONSENT, INCIDENT, EVIDENCE_EXPORT] },
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    objective: 'Stop a registrar or compliance officer approving their own consent, incident or evidence export.',
    explanation: 'A person cannot approve a compliance action whose subject is themselves.',
    dependsOn: [{ type: 'module', id: 'compliance' }],
  }),
])

export const COMPLIANCE_POLICY_IDS = Object.freeze(COMPLIANCE_POLICIES.map((item) => item.id))

export const validateCompliancePolicies = (policies = COMPLIANCE_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}
