import { createPolicy } from '../../../../src/contracts/policy.js'

const unit = (key) => `highered.compliance.${key}`
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', ...overrides })

/**
 * Stand-ins for the compliance policies until the owning office publishes its
 * own (finding F-22 in packages/compliance/src/review.js). They say what the
 * compliance agent may do: prepare, never decide. The agent cites the ones it
 * relied on, and the proposal service evaluates the same ones to decide who
 * must approve, or whether the request is refused.
 */
export const COMPLIANCE_AGENT_POLICIES = Object.freeze([
  policy({
    id: 'demo.compliance.ai-may-prepare', title: 'AI may prepare compliance proposals', kind: 'autonomy', effect: 'allow',
    appliesTo: { moduleIds: ['compliance'] },
    explanation: 'AI may prepare compliance work for review; a person approves it before anything runs.',
  }),
  policy({
    id: 'demo.compliance.consent-approval', title: 'A compliance officer approves consent and disclosure changes', kind: 'approval_threshold',
    effect: 'require_approval', approverRole: 'compliance-officer', appliesTo: { workUnitIds: [unit('consent')] },
    explanation: 'Changing consent or disclosing a student record needs compliance officer approval.',
  }),
  policy({
    id: 'demo.compliance.incident-approval', title: 'A compliance officer approves incidents and retention holds', kind: 'approval_threshold',
    effect: 'require_approval', approverRole: 'compliance-officer', appliesTo: { workUnitIds: [unit('incident')] },
    explanation: 'Opening an incident, or placing or releasing a retention hold, needs compliance officer approval.',
  }),
  policy({
    id: 'demo.compliance.export-approval', title: 'An administrator approves evidence exports', kind: 'approval_threshold',
    effect: 'require_approval', approverRole: 'institution-admin', appliesTo: { workUnitIds: [unit('evidence-export')] },
    explanation: 'An audit evidence export needs institution administrator approval.',
  }),
  policy({
    id: 'demo.compliance.disclosure-basis', title: 'A disclosure needs a stated basis', kind: 'eligibility', effect: 'deny',
    appliesTo: { workUnitIds: [unit('consent')] },
    conditions: [
      { source: { path: 'action.action' }, operator: 'equals', value: 'disclose' },
      { source: { path: 'action.basis' }, operator: 'equals', value: 'other' },
    ],
    objective: 'Prevent a disclosure of a student record that cannot be accounted for under FERPA 99.32.',
    explanation: 'A disclosure must name consent, directory information, a school-official need, an emergency or a legal order; "other" is not enough.',
  }),
  policy({
    id: 'demo.compliance.no-self-approval', title: 'No self-approval of compliance actions', kind: 'separation_of_duties', effect: 'deny',
    appliesTo: { workUnitIds: [unit('consent'), unit('incident'), unit('evidence-export')] },
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    objective: 'Keep the person a compliance action is about from approving it.',
    explanation: 'The person a compliance action is about cannot approve it.',
  }),
])

const applies = (list, value) => !Array.isArray(list) || !list.length || list.includes(value)

/** The stand-in policies that bear on one compliance work unit, optionally narrowed by a word in the title or explanation. */
export const compliancePoliciesFor = ({ workUnitId = null, q = '' } = {}) => {
  const word = String(q || '').trim().toLowerCase()
  return COMPLIANCE_AGENT_POLICIES.filter((item) => (
    (!workUnitId || (applies(item.appliesTo.workUnitIds, workUnitId) && applies(item.appliesTo.moduleIds, 'compliance')))
    && (!word || `${item.id} ${item.title} ${item.explanation}`.toLowerCase().includes(word))
  ))
}
