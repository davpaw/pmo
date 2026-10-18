import { explainDecision } from '@highered/policy-engine'
import { createProposalService, ProposalError } from '@highered/proposals'
import { getAuditLog } from '@highered/demo-state'
import { getAgentForWorkUnit } from './contracts/agent.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from './contracts/gw-mcp-work-units.js'
import { createIntent } from './contracts/intent.js'
import { createPolicy } from './contracts/policy.js'

/**
 * Demo wiring of the real proposal service into the workspace studios.
 *
 * The studios used to describe "Review before execution"; here the review is
 * real: questions that map to a proposing work unit create an actual proposal,
 * policy is evaluated, an approver decides with a rationale, and every step
 * lands in the hash-chained audit log. Only the executor is a stub, so no
 * institutional record is changed.
 *
 * DEMO_POLICIES stand in for institutional policy sets until each owning
 * module publishes its own: AI may prepare proposals that a person approves,
 * and the person a proposal is about cannot approve it.
 */
const STORAGE_KEY = 'highered-demo-proposals-v1'
export const DEMO_SUBJECT = Object.freeze({ id: 'demo-student', roles: ['student'] })
export const DEMO_REVIEWER = Object.freeze({ kind: 'person', id: 'demo-reviewer', role: 'reviewer', roles: ['reviewer'] })

export const DEMO_POLICIES = Object.freeze([
  createPolicy({
    id: 'demo.ai-may-prepare', title: 'AI may prepare proposals for review', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01',
    appliesTo: { effects: ['propose', 'write'] }, explanation: 'AI may prepare this proposal; a person must approve it before it runs.',
  }),
  createPolicy({
    id: 'demo.no-self-approval', title: 'No self-approval', kind: 'separation_of_duties', effect: 'deny', effectiveFrom: '2026-01-01',
    conditions: [{ source: { path: 'actor.id' }, operator: 'equals', valueFrom: { path: 'subject.id' } }],
    explanation: 'The person a request is about cannot approve it.',
  }),
])

const sessionStore = () => {
  try { return globalThis.sessionStorage || null } catch { return null }
}

let service = null
const getService = () => {
  if (service) return service
  service = createProposalService({ policies: DEMO_POLICIES, audit: getAuditLog() })
  try { service.restore(JSON.parse(sessionStore()?.getItem(STORAGE_KEY) || '[]')) } catch { /* start empty */ }
  return service
}
const persist = () => {
  try { sessionStore()?.setItem(STORAGE_KEY, JSON.stringify(getService().snapshot())) } catch { /* presentational */ }
}

/** Test seam: drop the cached service so the next call rebuilds from storage. */
export const resetDemoProposals = () => { service = null }

const unitById = new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))

const present = (record) => ({
  ...record,
  label: unitById.get(record.steps[0]?.workUnitId)?.label || record.steps[0]?.workUnitId || 'Proposal',
  explanation: record.decision ? explainDecision(record.decision) : [],
})

/** Turn a question into a real proposal when it maps to work that changes something. Returns null for answers. */
export const prepareDemoProposal = ({ workUnitId, question = '' } = {}) => {
  const unit = unitById.get(workUnitId)
  const agent = unit ? getAgentForWorkUnit(unit.id) : null
  if (!unit || unit.effect === 'read' || !agent) return null
  const svc = getService()
  const goal = String(question).trim() || unit.label
  const draft = svc.draft({
    intent: createIntent({ subject: DEMO_SUBJECT, goal, utterance: goal }),
    agentId: agent.id,
    steps: [{ workUnitId: unit.id, payload: {} }],
    rationale: `Prepared from the request: "${goal}".`,
  })
  svc.checkPolicy(draft.id)
  let current = svc.get(draft.id)
  if (current.status === 'policy_checked' && current.decision.outcome === 'require_approval') current = svc.submitForApproval(draft.id)
  persist()
  return present(current)
}

export const listDemoProposals = (moduleId) => getService().list()
  .filter((record) => record.steps.some((step) => unitById.get(step.workUnitId)?.moduleId === moduleId))
  .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  .map(present)

export const getDemoProposal = (id) => {
  try { return present(getService().get(id)) } catch { return null }
}

/** Approve, reject, or execute (against a stub executor) as the demo reviewer. */
export const decideDemoProposal = async ({ id, action, rationale = '', actor = DEMO_REVIEWER } = {}) => {
  const svc = getService()
  try {
    if (action === 'approve') svc.approve(id, { actor, rationale })
    else if (action === 'reject') svc.reject(id, { actor, rationale })
    else if (action === 'execute') {
      await svc.execute(id, {
        actor,
        session: { authenticated: true, subjectId: actor.id, roles: actor.roles, scopes: ['highered:*'], stepUpVerified: true },
        executor: () => ({ demo: true, note: 'Demonstration only; no institutional record was changed.' }),
      })
    } else return { ok: false, code: 'UNKNOWN_ACTION', message: `Unknown action ${action}.` }
    return { ok: true }
  } catch (error) {
    if (error instanceof ProposalError) return { ok: false, code: error.code, message: error.message }
    throw error
  } finally {
    persist()
  }
}

export const getDemoAuditSummary = (proposalId) => {
  const log = getAuditLog()
  const chain = log.verify()
  return { entries: log.query({ proposalId }).length, chainValid: chain.valid, chainLength: chain.entries }
}
