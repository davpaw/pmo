import { createEvent } from '../../../src/contracts/event.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { createPolicy } from '../../../src/contracts/policy.js'
import { proposeFromFragment } from './assemble.js'
import { DEMO_AGENTS } from './agents/index.js'
import { createDemoServices } from './demo-services.js'
import { createAgentRuntime } from './runtime.js'

/**
 * The reference slice: "I want to switch to computer science and still
 * graduate by spring 2029."
 *
 * An intent goes to the coordinator, the owning agents each contribute what
 * they own, and the result is one proposal that cites its evidence. Policy
 * decides who must approve it; a person approves; only then does the owning
 * service act. This module wires that path for the demo.
 *
 * PROGRAM_CHANGE_POLICIES are stand-ins until the owning offices publish
 * theirs: AI may prepare, an advisor signs off on the plan and the schedule,
 * aid and the registrar review their own parts, and nobody approves a
 * proposal about themselves.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', ...overrides })

export const PROGRAM_CHANGE_POLICIES = Object.freeze([
  policy({
    id: 'demo.ai-may-prepare', title: 'AI may prepare proposals for review', kind: 'autonomy', effect: 'allow',
    appliesTo: { effects: ['propose', 'write'] }, explanation: 'AI may prepare this proposal; a person must approve it before it runs.',
  }),
  policy({
    id: 'demo.program-change-advisor', title: 'An advisor approves plan and schedule changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    appliesTo: { workUnitIds: ['highered.academics.academic-plan', 'highered.registration.schedule-plan'] },
    explanation: 'Changing a student\'s program or schedule needs advisor approval.',
  }),
  policy({
    id: 'demo.aid-review', title: 'Financial aid reviews aid exceptions', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.aid-eligibility.exception-review'] },
    explanation: 'Aid exceptions need a financial-aid reviewer.',
  }),
  policy({
    id: 'demo.registrar-optimizer-input', title: 'Registrar reviews optimizer inputs', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar',
    appliesTo: { workUnitIds: ['highered.schedule-optimizer.planning-input'] },
    explanation: 'Changes to scheduling inputs need the registrar.',
  }),
  policy({
    id: 'demo.no-self-approval', title: 'No self-approval', kind: 'separation_of_duties', effect: 'deny',
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    explanation: 'The person a request is about cannot approve it.',
  }),
])

/** A runtime with the demo agents and fixtures. Pass `services` to share them with a simulator. */
export const createDemoAgentRuntime = ({ twin, now, balances, onTrace, services = createDemoServices({ twin, now, balances }) } = {}) => createAgentRuntime({
  agents: DEMO_AGENTS,
  services,
  now,
  onTrace,
})

/**
 * Capture the intent, gather the agents' fragments, draft the proposal, check
 * policy, and put it in front of its approvers when policy asks for that.
 *
 * @returns {{ intent: object, proposal: object, findings: object, trace: object[] }}
 */
export const requestProgramChange = async ({
  runtime, proposals, studentId, toProgramId, deadline, creditsPerTerm = 15,
  utterance = '', channel = 'web', subject = { id: studentId, roles: ['student'] },
  simulator = null, simulationContext = {},
}) => {
  const goal = `Switch to ${toProgramId} and graduate by ${deadline}`
  const intent = createIntent({
    subject,
    channel,
    utterance: utterance || goal,
    goal,
    constraints: [
      { kind: 'deadline', key: 'graduation', value: deadline, hard: true },
      { kind: 'limit', key: 'creditsPerTerm', value: creditsPerTerm },
    ],
    targetEntities: [{ type: 'student', id: studentId }, { type: 'program', id: toProgramId }],
  })
  const { fragment, trace } = await runtime.run({
    intent, agentId: 'student-success-agent', capability: 'program-change', args: { studentId, toProgramId, deadline, creditsPerTerm },
  })
  const { proposal, merged } = prepareProposal({ proposals, intent, fragment, simulator, simulationContext })
  return { intent, proposal, findings: fragment.findings, contributions: merged.contributions, trace }
}

/**
 * Draft a proposal from a fragment, check policy, simulate it when a simulator
 * is given, and put it in front of its approvers when policy asks for that.
 */
export const prepareProposal = ({ proposals, intent, fragment, simulator = null, simulationContext = {} }) => {
  const { proposal: draft, merged } = proposeFromFragment({ proposals, intent, fragment })
  proposals.checkPolicy(draft.id)
  let proposal = proposals.get(draft.id)
  // simulate before anyone is asked to approve, so the approver reads the projected outcome
  if (simulator && proposal.status === 'policy_checked') {
    proposals.simulate(draft.id, simulator.simulate(proposal, simulationContext))
    proposal = proposals.get(draft.id)
  }
  if (['policy_checked', 'simulated'].includes(proposal.status) && proposal.decision.outcome === 'require_approval') proposal = proposals.submitForApproval(draft.id)
  return { proposal, merged }
}

/**
 * The owning service's side of execution in the demo: it records the fact as an
 * event, and the twin folds it in. No institutional record is changed.
 */
export const programChangeExecutor = ({ publish, now = () => new Date().toISOString() }) => ({ proposal }) => {
  const plan = proposal.steps.find((step) => step.workUnitId === 'highered.academics.academic-plan')
  const { studentId, fromProgramId, toProgramId } = plan.payload
  publish(createEvent({
    type: 'academics.program_changed',
    at: now(),
    entityRefs: [{ type: 'student', id: studentId }, { type: 'program', id: toProgramId }],
    actor: { kind: 'system', id: 'academics-service' },
    causedBy: { intentId: proposal.intentId, proposalId: proposal.id },
    payload: { programChange: { from: fromProgramId, to: toProgramId } },
  }))
  return { applied: ['academic-plan'], demo: true }
}
