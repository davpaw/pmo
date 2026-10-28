import { explainDecision } from '@highered/policy-engine'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

/**
 * Inbox and proposal-card view models. Pure: a proposal view in, a plain
 * structure out. Nothing here approves anything; the controls it reports are
 * what the service would accept, so the UI never offers a button that is
 * certain to fail.
 */
const HOUR = 60 * 60 * 1000
const SOON_MS = 24 * HOUR
const PLANNING_INPUT = 'highered.schedule-optimizer.planning-input'
const unitLabel = new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit.label]))

/** The only step fields an approver may change when modifying, with their limits. */
export const ADJUSTABLE_FIELDS = Object.freeze({
  [PLANNING_INPUT]: Object.freeze({
    sectionsToOpen: Object.freeze({ min: 0, max: 10, label: 'Sections to open' }),
    seatsPerSection: Object.freeze({ min: 1, max: 200, label: 'Seats per section' }),
  }),
})

export const refOf = (proposalId) => String(proposalId).replace(/^proposal-/, '').replace(/-/g, '').slice(0, 6)

const money = (minor) => `${minor < 0 ? '-' : ''}$${(Math.abs(Number(minor) || 0) / 100).toFixed(2)}`

export const describeImpact = (simulation) => {
  if (!simulation) return []
  const lines = []
  const { capacity, graduation = [], seats = [], aid = [], cost = [] } = simulation.impacts || {}
  if (capacity) {
    lines.push(`Opens ${capacity.sectionsOpened} section${capacity.sectionsOpened === 1 ? '' : 's'} (+${capacity.seatsAdded} seats); students at risk of missing their deadline go from ${capacity.atRiskBefore} to ${capacity.atRiskAfter}.`)
  }
  for (const item of graduation) {
    lines.push(`${item.studentId}: graduates ${item.graduationTerm ?? 'after the planning horizon'}${item.deadline ? `, ${item.meetsDeadline ? 'meets' : 'misses'} the ${item.deadline} deadline` : ''}.`)
  }
  for (const item of seats) lines.push(`${item.courseId}: ${item.remaining} seats remaining (${item.status}).`)
  for (const item of aid) lines.push(`${item.studentId}: aid risk ${item.aidRisk ?? 'unknown'}${item.sapStatus ? `, SAP ${item.sapStatus}` : ''}.`)
  for (const item of cost) lines.push(`${item.studentId}: cost change ${money(item.deltaMinor)}, open balance ${money(item.balanceMinor)}.`)
  return lines
}

const severityWeight = { high: 20, medium: 10, low: 3 }

export const urgencyOf = (proposal, { now = new Date().toISOString() } = {}) => {
  const tasks = (proposal.approvalTasks || []).filter((task) => task.status === 'open')
  const overdue = tasks.some((task) => Date.parse(now) >= Date.parse(task.dueAt))
  const escalated = tasks.some((task) => task.escalatedTo)
  const violations = proposal.simulation?.violations || []
  const expiresSoon = Date.parse(proposal.expiresAt) - Date.parse(now) <= SOON_MS
  const score = (overdue ? 50 : 0) + (escalated ? 30 : 0) + (expiresSoon ? 15 : 0)
    + violations.reduce((total, violation) => total + (severityWeight[violation.severity] ?? 5), 0)
  return { score, overdue, escalated, expiresSoon, violations: violations.length }
}

const eligibleTasks = (proposal, actor) => (proposal.approvalTasks || []).filter((task) => task.status === 'open'
  && (!task.role || task.role === actor.role || task.escalatedTo === actor.role))

const control = (enabled, reason = '') => ({ enabled, reason: enabled ? '' : reason })

export const controlsFor = (proposal, actor = {}) => {
  const awaiting = proposal.status === 'awaiting_approval'
  const eligible = actor.id ? eligibleTasks(proposal, actor) : []
  const aboutActor = proposal.intent?.subject?.id === actor.id
  const why = !actor.id ? 'Sign in as an approver.'
    : !awaiting ? `This proposal is ${proposal.status.replace(/_/g, ' ')}.`
      : aboutActor ? 'You cannot decide a request about yourself.'
        : !eligible.length ? `It is waiting on ${[...new Set((proposal.approvalTasks || []).filter((task) => task.status === 'open').map((task) => task.escalatedTo || task.role))].join(', ') || 'another role'}.`
          : ''
  const adjustable = proposal.steps.some((step) => ADJUSTABLE_FIELDS[step.workUnitId])
  return {
    approve: control(!why, why),
    reject: control(!why, why),
    modify: control(!why && adjustable, why || 'Nothing in this plan can be adjusted by an approver.'),
    run: control(proposal.status === 'approved' && Boolean(actor.id), proposal.status === 'approved' ? 'Sign in as an approver.' : 'Only an approved proposal can be run.'),
  }
}

export const buildProposalCard = (proposal, { actor = {}, now = new Date().toISOString() } = {}) => {
  const urgency = urgencyOf(proposal, { now })
  const first = proposal.steps[0]
  return {
    id: proposal.id,
    ref: refOf(proposal.id),
    status: proposal.status,
    version: proposal.version ?? 1,
    revision: proposal.revision ?? null,
    title: unitLabel.get(first?.workUnitId) || first?.workUnitId || 'Proposal',
    summary: first?.summary || proposal.rationale,
    subjectId: proposal.intent?.subject?.id ?? null,
    agentId: proposal.agentId,
    createdAt: proposal.createdAt,
    expiresAt: proposal.expiresAt,
    plan: proposal.steps.map((step, index) => ({
      index,
      workUnitId: step.workUnitId,
      label: unitLabel.get(step.workUnitId) || step.workUnitId,
      agentId: step.agentId ?? proposal.agentId,
      summary: step.summary || '',
      adjustable: Object.entries(ADJUSTABLE_FIELDS[step.workUnitId] || {}).map(([field, limits]) => ({ field, value: step.payload?.[field] ?? null, ...limits })),
    })),
    rationale: proposal.rationale,
    citations: proposal.citations || [],
    policyTrace: {
      outcome: proposal.decision?.outcome ?? null,
      executable: Boolean(proposal.decision?.executable),
      lines: proposal.decision ? explainDecision(proposal.decision) : [],
      tasks: (proposal.approvalTasks || []).map((task) => ({ role: task.role, status: task.status, satisfiedBy: task.satisfiedBy, dueAt: task.dueAt, escalatedTo: task.escalatedTo })),
    },
    impact: {
      simulated: Boolean(proposal.simulation),
      highlights: describeImpact(proposal.simulation),
      scenarios: (proposal.simulation?.scenarios || []).map((scenario) => ({ id: scenario.id, label: scenario.label, outcome: scenario.outcome })),
      violations: (proposal.simulation?.violations || []).map(({ code, severity, message }) => ({ code, severity, message })),
    },
    urgency,
    controls: controlsFor(proposal, actor),
  }
}

const DECIDED = ['approved', 'executed', 'observed', 'rejected', 'rolled_back']
const lastAt = (proposal) => proposal.history?.[proposal.history.length - 1]?.at ?? proposal.createdAt

/**
 * What one approver sees: items needing their decision (exceptions first), and
 * the latest outcomes for context. `exceptions` are items that are overdue,
 * escalated, or carry a simulated violation; they are also in `items`.
 */
export const buildInbox = ({ proposals, actor, now = new Date().toISOString(), recentLimit = 5 } = {}) => {
  const waiting = new Set(proposals.approvalQueue({ role: actor.role }).map((task) => task.proposalId))
  const cards = [...waiting]
    .map((id) => buildProposalCard(proposals.get(id), { actor, now }))
    .sort((left, right) => right.urgency.score - left.urgency.score || left.createdAt.localeCompare(right.createdAt))
  const exceptions = cards.filter((card) => card.urgency.violations || card.urgency.overdue || card.urgency.escalated)
  const recent = proposals.list()
    .filter((proposal) => DECIDED.includes(proposal.status))
    .sort((left, right) => lastAt(right).localeCompare(lastAt(left)))
    .slice(0, recentLimit)
    .map((proposal) => buildProposalCard(proposal, { actor, now }))
  return {
    actor: { id: actor.id, role: actor.role, name: actor.name ?? actor.id },
    counts: { needsDecision: cards.length, exceptions: exceptions.length, recent: recent.length },
    items: cards,
    exceptions,
    recent,
    empty: !cards.length,
  }
}
