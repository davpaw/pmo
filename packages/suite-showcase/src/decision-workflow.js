import { getRoleApplication } from './showcase-model.js'

export const WORKFLOW_STORAGE_KEY = 'highered-suite-showcase-workflow-v1'

const STEP_PATTERNS = [
  { phase: 'Scope the decision', input: 'Authorized question, role scope, current policy, and fresh supporting signals.', output: 'An explainable set of viable options with citations.', human: 'The person affected or responsible chooses which option deserves review.' },
  { phase: 'Prepare a governed proposal', input: 'The selected option plus rule checks, capacity, cost, consent, and dependency context.', output: 'A reversible proposal and exception path—never an automatic institutional commitment.', human: 'The accountable owner confirms the proposal or routes the exception.' },
  { phase: 'Close the loop', input: 'Approved outcome, required notices, and an audit-ready service receipt.', output: 'A clear next step for each connected workspace and only meaningful notifications.', human: 'The policy owner confirms completion and any required follow-up.' },
]

const stepId = (roleId, index) => `${roleId}:step-${index + 1}`

export const normalizeDecisionWorkflowState = (roleId, state = {}) => {
  state = state && typeof state === 'object' && !Array.isArray(state) ? state : {}
  const total = getRoleApplication(roleId).decisions.length
  const allowedIds = Array.from({ length: total }, (_, index) => stepId(roleId, index))
  const submitted = Array.isArray(state.completedIds) ? state.completedIds : []
  const submittedSet = new Set(submitted)
  // Completion is deliberately contiguous: later workflow steps cannot appear
  // complete while an earlier decision remains unreviewed.
  const completedIds = []
  for (const id of allowedIds) {
    if (!submittedSet.has(id)) break
    completedIds.push(id)
  }
  const openIndex = Math.max(0, Math.min(total - 1, (typeof state.openIndex === 'number' || typeof state.openIndex === 'string' ? Number.parseInt(state.openIndex, 10) : 0) || 0))
  return { openIndex, completedIds }
}

export const canCompleteDecisionStep = (roleId, state = {}, index = 0) => {
  const normalized = normalizeDecisionWorkflowState(roleId, state)
  return index >= 0 && index === normalized.completedIds.length && index < getRoleApplication(roleId).decisions.length
}

export const buildRoleDecisionWorkflow = (roleId, state = {}) => {
  const application = getRoleApplication(roleId)
  const normalized = normalizeDecisionWorkflowState(application.id, state)
  const steps = application.decisions.map(([title, detail], index) => {
    const id = stepId(application.id, index)
    const completed = normalized.completedIds.includes(id)
    const available = canCompleteDecisionStep(application.id, normalized, index)
    return {
      id,
      index,
      title,
      detail,
      service: application.api,
      ...STEP_PATTERNS[index],
      status: completed ? 'Complete' : available ? 'Ready for review' : 'Waiting on prior decision',
      completed,
      available,
    }
  })
  const activeStep = steps[normalized.openIndex] || steps[0]
  return { ...normalized, steps, activeStep, completeCount: normalized.completedIds.length, isComplete: normalized.completedIds.length === steps.length }
}
