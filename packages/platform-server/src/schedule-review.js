import { evaluatePolicies } from '@highered/policy-engine'
import { SCHEDULE_REVIEW_VERSION, validScheduleReview } from '../../../src/contracts/contextual-read.js'

export const SCHEDULE_APPROVAL = 'highered.schedule-optimizer.scenario-approval'
const paths = ['server.schedule.hardViolations', 'server.schedule.unassignedPct']
/** Derive displayable limits from the same applicable policy versions the engine considers. Never supply a default gate. */
export const scenarioGateRead = ({ policies, workUnits, actor, subject, policyScope, now }) => {
  const result = evaluatePolicies({ policies, workUnits, now, proposal: { steps: [{ workUnitId: SCHEDULE_APPROVAL, payload: {} }] }, context: { actor, subject: { id: subject }, policyScope, server: { schedule: { hardViolations: 0, unassignedPct: 0 } } } })
  const considered = new Set(result.trace.filter(entry => entry.effect === 'deny' && !entry.overriddenBy).map(entry => entry.policyId))
  const rules = policies.filter(rule => considered.has(rule.id) && rule.conditions?.some(condition => paths.includes(condition.source?.path)))
  const values = paths.map(path => rules.flatMap(rule => rule.conditions.filter(condition => condition.source?.path === path)))
  if (values.some(items => !items.length || items.some(condition => condition.operator !== 'lte' || !Number.isFinite(condition.value) || condition.value < 0))) return { found: false, notLoaded: true }
  const [maxHardViolations, maxUnassignedPct] = values.map(items => Math.min(...items.map(condition => condition.value)))
  if (maxHardViolations !== 0 || maxUnassignedPct > 100) return { found: false, notLoaded: true }
  return { found: true, gate: { maxHardViolations, maxUnassignedPct }, policyVersions: rules.map(rule => ({ id: rule.id, version: rule.version })) }
}

/** Submission evidence is server measured and stays immutable when later policy or source facts change. */
export const scenarioReview = ({ measured, payload, descriptor, now }) => {
  if (!descriptor?.found || !measured || measured.term !== payload?.term) return null
  const value = { version: SCHEDULE_REVIEW_VERSION, proposalVersion: 1, term: measured.term, demandPct: measured.demandPct, roomOutage: measured.roomOutage || null,
    sections: measured.sections, unassignedPct: measured.unassignedPct, hardViolations: measured.hardViolations,
    gate: descriptor.gate, policyVersions: descriptor.policyVersions, recordedAt: now }
  if ((payload.demandPct ?? 100) !== value.demandPct || (payload.roomOutage || null) !== value.roomOutage) return null
  return validScheduleReview(value) ? value : null
}
