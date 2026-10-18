import { createEvent } from '../../../src/contracts/event.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { forecastCohort, twinSupply } from '@highered/simulation'
import { prepareProposal } from './reference-slice.js'
import { mergeFragment } from './runtime.js'

/**
 * The capacity slice: "keep the cohort on track to graduate on time."
 *
 * No person asks for this. A monitor raises the intent, the student-success
 * agent forecasts the cohort against the seats that exist, and scheduling asks
 * for the sections that would help. The proposal is simulated, the registrar
 * approves it, the owning service opens the sections, and afterwards the
 * forecast is run again so what happened can be compared with what was
 * expected. That comparison feeds calibration, which only re-ranks future
 * recommendations.
 */

const PLANNING_INPUT = 'highered.schedule-optimizer.planning-input'
const GOAL = 'Keep the cohort on track to graduate on time'
const DEFAULT_SECTION_SEATS = 30

export const CAPACITY_MONITOR = Object.freeze({ id: 'capacity-monitor', roles: ['system'] })

/**
 * @returns {Promise<{ intent: object, proposal: object | null, findings: object, trace: object[] }>}
 *   `proposal` is null when every student is already on track.
 */
export const requestCapacityReview = async ({
  runtime, proposals, simulator = null, simulationContext = {}, limit = 5, utterance = GOAL,
}) => {
  const intent = createIntent({
    subject: CAPACITY_MONITOR,
    channel: 'agent-console',
    utterance,
    goal: GOAL,
    constraints: [{ kind: 'requirement', key: 'on-time-graduation', value: true }],
    targetEntities: [{ type: 'cohort', id: 'demo-cohort' }],
  })
  const { fragment, trace } = await runtime.run({ intent, agentId: 'student-success-agent', capability: 'capacity-watch', args: { limit } })
  if (!mergeFragment(fragment).steps.length) return { intent, proposal: null, findings: fragment.findings, trace }
  const { proposal, merged } = prepareProposal({ proposals, intent, fragment, simulator, simulationContext })
  return { intent, proposal, findings: fragment.findings, contributions: merged.contributions, trace }
}

/**
 * The owning service's side of execution in the demo: it records the new
 * sections as an event and the twin folds them in. No schedule is published.
 */
export const sectionsOpenedExecutor = ({ publish, now = () => new Date().toISOString() }) => ({ proposal }) => {
  const opened = []
  for (const step of proposal.steps.filter((item) => item.workUnitId === PLANNING_INPUT && item.payload.sectionsToOpen > 0)) {
    const { courseIds, termId, sectionsToOpen, seatsPerSection } = step.payload
    for (const courseId of courseIds) {
      const sections = Array.from({ length: sectionsToOpen }, (_, index) => ({
        id: `${courseId}-${termId}-N${index + 1}`, capacity: seatsPerSection ?? DEFAULT_SECTION_SEATS,
      }))
      publish(createEvent({
        type: 'scheduling.sections_opened',
        at: now(),
        entityRefs: [{ type: 'course', id: courseId }],
        actor: { kind: 'system', id: 'scheduling-service' },
        causedBy: { intentId: proposal.intentId, proposalId: proposal.id },
        payload: { courseId, termId, sections },
      }))
      opened.push({ courseId, termId, sections: sections.length })
    }
  }
  return { applied: opened, demo: true }
}

/**
 * Compare what the simulation expected with what the twin now shows, record
 * the proposal as observed, and teach calibration. Nothing about policy
 * changes here.
 */
export const observeCapacityOutcome = ({ proposals, proposalId, twin, services, publish = null, now = () => new Date().toISOString() }) => {
  const proposal = proposals.get(proposalId)
  const expected = proposal.simulation?.impacts?.capacity
  if (!expected) throw new TypeError('The proposal has no capacity simulation to compare against.')

  const after = forecastCohort({
    cohort: services.cohort(),
    supply: twinSupply(twin),
    now: now(),
    courseCredits: (courseId) => services.catalog.course(courseId)?.credits ?? 4,
  })
  const actual = { atRisk: after.summary.atRisk, rescued: expected.atRiskBefore - after.summary.atRisk }
  const outcome = {
    expected: { atRisk: expected.atRiskAfter, rescued: expected.rescued },
    actual,
    delta: { atRisk: actual.atRisk - expected.atRiskAfter },
    matched: actual.atRisk === expected.atRiskAfter,
  }
  services.calibration?.record({ kind: 'open_section', expected: expected.rescued, actual: actual.rescued, proposalId })
  const observed = proposals.observe(proposalId, { outcome })
  publish?.(createEvent({
    type: 'simulation.outcome_observed',
    at: now(),
    entityRefs: [{ type: 'proposal', id: proposalId }],
    actor: { kind: 'system', id: 'observer' },
    causedBy: { intentId: proposal.intentId, proposalId },
    payload: outcome,
  }))
  return { proposal: observed, outcome }
}
