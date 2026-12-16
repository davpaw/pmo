import { DEFAULT_ELIGIBILITY_RULE, createEligibilityService } from '@highered/aid-eligibility'
import { createFinanceService } from '@highered/finance-operations'
import { createStudentAidService } from '@highered/student-aid'
import { personOf } from '@highered/ui-kernel'
import { sapEligibilityOptions } from '../../../src/contracts/money-policies.js'

export const ELIGIBILITY_ERRORS = Object.freeze({
  ELIGIBILITY_RULE_REJECTED: { title: 'Threshold not allowed', message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' },
  ELIGIBILITY_UNCHANGED: { title: 'Nothing to change', message: 'These thresholds are already in force.', action: 'Enter different thresholds.' },
  ELIGIBILITY_REQUESTED: { title: 'Already sent', message: 'This change is already waiting for the director.', action: 'Wait for the decision.' },
  RENEWAL_RATE_REJECTED: { title: 'Rate not allowed', message: 'The renewal rate must be a whole number from 0 to 100.', action: 'Enter a whole number from 0 to 100.' },
  ELIGIBILITY_NOT_PREVIEWED: { title: 'Preview first', message: 'A change is sent only after you preview these values and they are within the limit.', action: 'Preview the effect, then choose Send and confirm.' },
  ELIGIBILITY_BLOCKED: { title: 'Too many students affected', message: 'This change would newly put more students at risk than the director allows.', action: 'Propose a smaller change, or ask the director to widen the limit.' },
  TERMS_REQUEST_REJECTED: { title: 'Request not drafted', message: 'Choose what to ask about and keep the reason short.', action: 'Choose a topic and shorten the reason.' },
  TERMS_REQUEST_NOT_CONFIRMED: { title: 'Request not sent', message: 'A request is sent only after you draft and confirm it.', action: 'Write the draft, choose Send this request, then confirm.' },
  GATE_NOTE_NOT_NEEDED: { title: 'No note needed', message: 'There is no proposal over the limit to write about.', action: 'Preview or send a threshold change first.' },
  GATE_NOTE_NOT_CONFIRMED: { title: 'Note not sent', message: 'A note is sent only after you confirm it.', action: 'Choose Send this note, then confirm.' },
})

/**
 * The latest result a reviewer can hold against the limit: the preview in progress, otherwise the last proposal that
 * was checked. The count is already a floor when small. Nothing here changes a record.
 */
export const latestGateResult = (state) => {
  const preview = state.eligibilityPreview
  if (preview) return { source: 'preview', rule: preview.rule, newlyAtRisk: preview.simulation.newlyAtRisk, considered: preview.simulation.considered, limitPct: state.impactGate.maxNewlyAtRiskPct, fits: preview.allowed, at: null }
  const check = state.impactGateChecks[0]
  return check ? { source: 'check', rule: check.rule, newlyAtRisk: check.newlyAtRisk, considered: null, limitPct: check.limitPct, fits: check.outcome === 'passed', at: check.at } : null
}

export const ACCOUNTS_ERRORS = Object.freeze({
  PLAN_TERMS_REJECTED: { title: 'Setting not allowed', message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' },
  PLAN_CHECK_REJECTED: { title: 'Cannot check that request', message: 'The balance or the number of installments is not a usable number.', action: 'Enter a balance up to $1,000,000 and a whole number of installments.' },
})

let eligibility = null
let finances = null
let aid = null
/** The student records, built the first time a screen needs them. */
export const eligibilityData = () => (eligibility ||= createEligibilityService())
export const financeData = () => (finances ||= createFinanceService())
export const aidData = () => (aid ||= createStudentAidService())

/**
 * The maximum timeframe, extra counter requirements and award renewal terms in force. They come from the institution
 * policy data set through setup, not from this screen; until a college sets them the timeframe is off.
 */
export const AID_TERMS = sapEligibilityOptions()

/** The thresholds in force: the latest approved change, otherwise where the office started. */
export const currentRule = (state) => {
  const approved = state.eligibilityChanges.find((change) => state.proposals.find((item) => item.id === change.proposalId)?.status === 'approved')
  return approved ? approved.rule : DEFAULT_ELIGIBILITY_RULE
}

export const changeStatus = (state, change) => {
  const proposal = state.proposals.find((item) => item.id === change.proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting-director'
  return proposal.status === 'approved' ? (currentRule(state) === change.rule ? 'in-force' : 'replaced') : 'declined'
}

export const STATUS_CHIP = Object.freeze({
  'awaiting-director': ['Awaiting the director', 'warn'],
  'in-force': ['In force', 'ok'],
  replaced: ['Approved, later replaced', 'info'],
  declined: ['Declined', 'danger'],
})

export const ruleText = (rule) => `GPA at least ${rule.minGpa.toFixed(2)} and pace at least ${rule.minPace}%`

export const ruleProposal = ({ id, change, current, simulation, gate, now, reason = '' }) => ({
  id, kind: 'eligibility-rule', title: 'Change the aid eligibility thresholds', subjectName: 'Aid eligibility rule', subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: 'aid-director', scopes: [],
  plan: [`Change the thresholds from ${ruleText(current)} to ${ruleText(change.rule)}. It applies to the next review and does not reopen any award already decided.`],
  rationale: ['The effect below is modeled from current academic standing, not observed.', 'Counts under five are shown as a floor.', ...(reason ? [`Reviewer’s reason: ${reason}`] : [])],
  citations: ['Illustrative SAP thresholds', `${simulation.considered} students with coursework`],
  impact: {
    'students considered': simulation.considered,
    'at risk now': simulation.before,
    'at risk under the change': simulation.after,
    'newly at risk': simulation.newlyAtRisk,
    'newly clear': simulation.newlyClear,
    'limit on newly at risk': `${gate.maxNewlyAtRiskPct}% of students`,
    basis: 'modeled',
  },
  trace: [
    { rule: 'The change stays within the allowed ranges', outcome: 'pass' },
    { rule: 'Newly at-risk students stay within the director’s limit', outcome: 'pass' },
    { rule: 'The reviewer cannot loosen the limit that checks their own proposal', outcome: 'pass' },
    { rule: 'The person who proposes a change cannot approve it', outcome: 'pass' },
  ],
  proposedBy: personOf('aid-reviewer'),
  // The numbers behind the plan text, so the Decisions screen draws them in the person's language and locale.
  money: { current: { minGpa: current.minGpa, minPace: current.minPace }, proposed: { minGpa: change.rule.minGpa, minPace: change.rule.minPace }, considered: simulation.considered, newlyAtRisk: simulation.newlyAtRisk, limitPct: gate.maxNewlyAtRiskPct },
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('aid-reviewer')} asked for approval` }, { at: now, label: 'Policy: financial aid director approval required' }],
})
