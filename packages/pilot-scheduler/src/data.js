import { createScheduleService } from '@highered/schedule-optimizer'
import { personOf } from '@highered/pilot-kernel'

export const SCHEDULER_ERRORS = Object.freeze({
  SCENARIO_BLOCKED: { title: 'Not ready for approval', message: 'The scenario gate is not met, so this scenario cannot go to the registrar yet.', action: 'Change the assumptions or resolve what the screen lists.' },
  SCENARIO_REQUESTED: { title: 'Already sent', message: 'This is already waiting for a decision.', action: 'Wait for the reviewer.' },
  SCENARIO_NOT_APPROVED: { title: 'Not approved yet', message: 'A handoff can be prepared only from a scenario the registrar has approved.', action: 'Wait for the registrar’s decision.' },
  WHATIF_INVALID: { title: 'Assumption not allowed', message: 'Demand must be a whole percent from 50 to 200, and the room must exist.', action: 'Use a value within the range shown.' },
  SCHEDULE_RULE_REJECTED: { title: 'Setting not allowed', message: 'That value is outside what is allowed.', action: 'Use a value within the range shown.' },
})

export const DEMAND_RANGE = Object.freeze({ min: 50, max: 200 })
export const TERM = '2026-fall'

let service = null
/** The section and room records, built the first time a screen needs them. */
export const scheduleData = () => (service ||= createScheduleService())

/** The scenario as the person sees it now: observed as it stands, or modeled once an assumption changes. */
export const currentView = (state) => (state.whatIf.demandPct === 100 && !state.whatIf.roomOutage
  ? scheduleData().scenario(TERM)
  : scheduleData().simulate({ term: TERM, demandPct: state.whatIf.demandPct, roomOutage: state.whatIf.roomOutage || null }))

/** Where a scenario stands: the registrar's decision, then the handoff to the scheduling office. */
export const scenarioStatus = (state, scenario) => {
  const proposal = state.proposals.find((item) => item.id === scenario.proposalId)
  if (!proposal || proposal.status === 'pending') return 'awaiting-registrar'
  if (proposal.status !== 'approved') return 'declined'
  const handoff = state.handoffs.find((item) => item.scenarioId === scenario.id)
  if (!handoff) return 'approved'
  const accepted = state.proposals.find((item) => item.id === handoff.proposalId)
  if (!accepted || accepted.status === 'pending') return 'awaiting-scheduler'
  return accepted.status === 'approved' ? 'handed-off' : 'handoff-declined'
}

export const STATUS_CHIP = Object.freeze({
  'awaiting-registrar': ['Awaiting registrar', 'warn'],
  approved: ['Approved', 'ok'],
  declined: ['Declined', 'danger'],
  'awaiting-scheduler': ['Awaiting the scheduling office', 'warn'],
  'handed-off': ['Handed off for review', 'ok'],
  'handoff-declined': ['Handoff declined', 'danger'],
})

const assumptions = (scenario) => `${scenario.demandPct}% of expected demand${scenario.roomOutage ? `, room ${scenario.roomOutage} out of service` : ''}`

export const scenarioProposal = ({ id, scenario, view, gate, now }) => ({
  id, kind: 'schedule-scenario', title: `Approve schedule scenario for ${scenario.term}`, subjectName: scenario.term, subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: 'registrar', scopes: [],
  plan: [`Approve the ${scenario.term} scenario under ${assumptions(scenario)}, then pass it to the scheduling office for review.`],
  rationale: [`${view.hardViolations} hard violations; ${view.unassignedPct}% of sections unassigned, against a limit of ${gate.maxUnassignedPct}%.`, view.basis === 'modeled' ? 'The assumptions above are modeled, not observed.' : 'This is the schedule as it stands.'],
  citations: [`${view.sections} sections in ${scenario.term}`, 'Highered constraint heuristic'],
  impact: {
    'sections': view.sections, 'unassigned': `${view.unassigned} (${view.unassignedPct}%)`, 'unassigned the gate allows': `${gate.maxUnassignedPct}%`,
    'hard violations': view.hardViolations, 'seats short under these assumptions': view.seatsShort, 'seat use': `${view.seatUtilisationPct}%`,
  },
  trace: [
    { rule: 'No hard constraint may be broken', outcome: view.hardViolations === 0 ? 'pass' : 'needs-review' },
    { rule: 'Unassigned sections stay within the registrar’s limit', outcome: view.unassignedPct <= gate.maxUnassignedPct ? 'pass' : 'needs-review' },
    { rule: 'The scheduler cannot loosen the gate that checks the scenario', outcome: 'pass' },
    { rule: 'The person who proposes a scenario cannot approve it', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('scheduler')} asked for approval` }, { at: now, label: 'Policy: registrar approval required' }],
})

export const handoffProposal = ({ id, scenario, handoff, now }) => ({
  id, kind: 'scheduler-handoff', title: `Scheduler handoff for ${scenario.term}`, subjectName: scenario.term, subjectIsYou: false,
  requestedAt: now, due: '7d', status: 'pending', approverRole: 'scheduler', scopes: [],
  plan: [`Take the approved ${scenario.term} scenario (${handoff.sections} sections) in for review. Nothing is published, reserved or enrolled by this step.`],
  rationale: handoff.reasons,
  citations: [`Approved scenario ${scenario.id}`],
  impact: { sections: handoff.sections, 'hard violations': handoff.hardViolations, 'published automatically': 'never' },
  trace: [
    { rule: 'The registrar approved the scenario first', outcome: 'pass' },
    { rule: 'This module never publishes sections, reserves rooms or enrolls students', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at: now, label: `${personOf('registrar')} prepared the handoff` }, { at: now, label: 'Policy: the scheduling office accepts it' }],
})
