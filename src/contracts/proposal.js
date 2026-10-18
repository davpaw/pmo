import { GW_MCP_WORK_UNIT_REGISTRY } from './gw-mcp-work-units.js'

/**
 * Reversible, human-readable plan of record changes built from an Intent.
 *
 * A Proposal never mutates a record. It names the registered work units that
 * would run, why, and on what evidence. Policy checks, simulation, approval,
 * and execution move it through PROPOSAL_STATUSES; enforcement of those moves
 * belongs to the proposal lifecycle layer, not this schema.
 */
export const PROPOSAL_CONTRACT_VERSION = '2026-10-17.proposal.v1'

export const PROPOSAL_STATUSES = Object.freeze([
  'drafted',
  'policy_checked',
  'simulated',
  'awaiting_approval',
  'approved',
  'executed',
  'observed',
  'rejected',
  'expired',
  'rolled_back',
])

export const PROPOSAL_TRANSITIONS = Object.freeze({
  drafted: ['policy_checked', 'rejected', 'expired'],
  policy_checked: ['simulated', 'awaiting_approval', 'approved', 'rejected', 'expired'],
  simulated: ['awaiting_approval', 'approved', 'rejected', 'expired'],
  awaiting_approval: ['approved', 'rejected', 'expired'],
  approved: ['executed', 'expired', 'rejected'],
  executed: ['observed', 'rolled_back'],
  observed: ['rolled_back'],
  rejected: [],
  expired: [],
  rolled_back: [],
})

export const canTransitionProposal = (from, to) => (PROPOSAL_TRANSITIONS[from] || []).includes(to)

const text = (value) => String(value ?? '').trim()
const newId = () => `proposal-${globalThis.crypto.randomUUID()}`

export const createProposal = ({
  id = newId(),
  intentId,
  agentId,
  steps = [],
  rationale = '',
  citations = [],
  createdAt = new Date().toISOString(),
} = {}) => ({
  schemaVersion: PROPOSAL_CONTRACT_VERSION,
  id,
  intentId,
  agentId,
  // step: { workUnitId, payload, reversible }
  steps: steps.map((step) => ({ reversible: true, payload: {}, ...step })),
  rationale: text(rationale),
  citations: citations.map((item) => ({ ...item })),
  status: 'drafted',
  history: [{ status: 'drafted', at: createdAt, actor: { kind: 'agent', id: text(agentId) } }],
  createdAt,
})

/**
 * Check a proposal against the work-unit registry and, when given, its agent.
 * Steps must be registered, must not be read-only, and must be owned by the
 * proposing agent (or handed off to it).
 */
export const validateProposal = (proposal = {}, { workUnits = GW_MCP_WORK_UNIT_REGISTRY, agent = null } = {}) => {
  const errors = []
  const byId = new Map(workUnits.map((unit) => [unit.id, unit]))
  if (proposal.schemaVersion !== PROPOSAL_CONTRACT_VERSION) errors.push('unsupported proposal version')
  if (!text(proposal.id)) errors.push('proposal.id is required')
  if (!text(proposal.intentId)) errors.push('proposal.intentId is required')
  if (!text(proposal.agentId)) errors.push('proposal.agentId is required')
  if (!PROPOSAL_STATUSES.includes(proposal.status)) errors.push('proposal.status is invalid')
  if (!Array.isArray(proposal.steps) || !proposal.steps.length) errors.push('proposal needs at least one step')
  if (!text(proposal.rationale)) errors.push('proposal.rationale is required')
  for (const step of proposal.steps || []) {
    const unit = byId.get(step.workUnitId)
    if (!unit) { errors.push(`step references unregistered work unit: ${step.workUnitId}`); continue }
    if (unit.effect === 'read') errors.push(`step ${unit.id} is read-only and cannot be a proposal step`)
    if (agent && !agent.ownsModules.includes(unit.moduleId) && !(agent.handoffWorkUnits || []).includes(unit.id)) {
      errors.push(`agent ${agent.id} does not own or hold a hand-off for ${unit.id}`)
    }
  }
  return errors
}
