import { evaluatePolicies, isPolicyActive } from './evaluate.js'
import { policyApplicability } from './policy-inventory.js'
import { policyGovernanceErrors } from './policy-governance.js'
import { validatePolicy } from '../../../src/contracts/policy.js'

export const POLICY_ANALYSIS_VERSION = '2026-12-04.policy-analysis.v1'
const copy = (v) => JSON.parse(JSON.stringify(v))
const identity = (p) => `${p.id}@${p.version}`
const overlaps = (a, b) => Date.parse(a.effectiveFrom) < Date.parse(b.effectiveUntil || '9999-01-01') && Date.parse(b.effectiveFrom) < Date.parse(a.effectiveUntil || '9999-01-01')

/** Preserve the real predecessor until the candidate starts, including expiry gaps. */
export const prospectivePolicySet = (baseline, candidates) => {
  if (new Set(candidates.map((p) => p.id)).size !== candidates.length) throw new TypeError('Candidate policy ids must be distinct.')
  return [...baseline.map((p) => {
    const next = candidates.find((c) => c.id === p.id)
    return next && Date.parse(p.effectiveFrom) < Date.parse(next.effectiveFrom) && (!p.effectiveUntil || Date.parse(p.effectiveUntil) > Date.parse(next.effectiveFrom))
      ? { ...copy(p), effectiveUntil: next.effectiveFrom, ...(p.metadata?.exception ? { metadata: { ...copy(p.metadata), exception: { ...copy(p.metadata.exception), expiresAt: next.effectiveFrom } } } : {}) } : copy(p)
  }), ...copy(candidates)]
}

/** Structural findings do not infer that a rule is unreachable from absence in a sample. */
export const analyzePolicyStructure = ({ policies, workUnits = [] }) => {
  const findings = []
  const add = (code, rows, message, severity = 'blocking') => findings.push({ code, policyVersions: rows.map(identity).sort(), message, severity })
  for (const p of policies) {
    const errors = validatePolicy(p)
    if (errors.length) { add('invalid-policy', [p], errors.join('; ')); continue }
    const parent = policies.filter((v) => v.id === p.metadata?.relationship?.parentPolicyId && isPolicyActive(v, p.effectiveFrom)).sort((a, b) => b.version - a.version)[0]
    if (p.metadata?.exception || p.metadata?.relationship?.mode === 'override') {
      const errors = policyGovernanceErrors(p, parent)
      if (errors.length) add('unauthorized-override', [p], errors.join('; '))
    }
    for (const dep of p.dependsOn || []) {
      if (dep.type === 'policy') {
        const targets = policies.filter((v) => v.id === dep.id)
        if (!targets.length) add('missing-dependency', [p], `Unknown policy dependency ${dep.id}.`)
        else if (!targets.some((v) => Date.parse(v.effectiveFrom) <= Date.parse(p.effectiveFrom) && (!v.effectiveUntil || (p.effectiveUntil && Date.parse(v.effectiveUntil) >= Date.parse(p.effectiveUntil))))) add('dependency-window-gap', [p, ...targets], 'A dependency does not cover the dependent effective window.', 'warning')
      } else if (dep.type === 'work-unit' && !workUnits.some((u) => u.id === dep.id)) add('missing-dependency', [p], `Unknown work unit ${dep.id}.`)
    }
    if (p.appliesWhen === 'conditions_met') {
      const numeric = new Map()
      for (const c of p.conditions) if (typeof c.value === 'number' && !c.valueFrom && ['gte', 'gt', 'lte', 'lt', 'equals'].includes(c.operator)) {
        const bound = numeric.get(c.source.path) || { lower: -Infinity, upper: Infinity, lowerOpen: false, upperOpen: false }
        if (['gt', 'gte', 'equals'].includes(c.operator) && c.value >= bound.lower) { bound.lowerOpen = c.value === bound.lower ? bound.lowerOpen || c.operator === 'gt' : c.operator === 'gt'; bound.lower = c.value }
        if (['lt', 'lte', 'equals'].includes(c.operator) && c.value <= bound.upper) { bound.upperOpen = c.value === bound.upper ? bound.upperOpen || c.operator === 'lt' : c.operator === 'lt'; bound.upper = c.value }
        numeric.set(c.source.path, bound)
      }
      if ([...numeric.values()].some((b) => b.lower > b.upper || (b.lower === b.upper && (b.lowerOpen || b.upperOpen)))) add('unreachable-rule', [p], 'Contradictory numeric trigger bounds prevent this rule from matching.', 'warning')
    }
    if (p.effectiveUntil) add('expiry-boundary', [p], `Control ends at ${p.effectiveUntil}; continued coverage must be assessed.`, 'warning')
  }
  const cycles = new Set()
  for (const at of [...new Set(policies.map((p) => p.effectiveFrom))]) {
    const active = policies.filter((p) => isPolicyActive(p, at))
    const graph = new Map()
    for (const p of active) graph.set(p.id, [...new Set([...(graph.get(p.id) || []), ...(p.dependsOn || []).filter((d) => d.type === 'policy').map((d) => d.id), ...[p.metadata?.relationship?.parentPolicyId].filter(Boolean)])])
    const visited = new Set(), visiting = new Set()
    const visit = (id, stack = []) => {
      if (visiting.has(id)) { const ids = stack.slice(stack.indexOf(id)).sort(); const rows = active.filter((p) => ids.includes(p.id)); const key = rows.map(identity).sort().join('|'); if (!cycles.has(key)) { cycles.add(key); add('cyclic-dependency', rows, 'Policy dependency or parent cycle in an overlapping effective window.'); } return }
      if (visited.has(id)) return
      visiting.add(id); for (const target of graph.get(id) || []) if (graph.has(target)) visit(target, [...stack, id])
      visiting.delete(id); visited.add(id)
    }
    for (const id of graph.keys()) visit(id)
  }
  for (let i = 0; i < policies.length; i++) for (let j = i + 1; j < policies.length; j++) {
    const a = policies[i], b = policies[j]
    if (!overlaps(a, b)) continue
    if (a.id === b.id) { add('overlapping-versions', [a, b], 'Versions of one policy overlap.'); continue }
    const shape = (p) => JSON.stringify([p.kind, p.appliesTo, p.conditions, p.appliesWhen, p.effect, p.consentScope, p.approverRole, p.approverRoles, p.metadata ? Object.fromEntries(['institutionId', 'organizationIds', 'includeDescendants', 'workspaceIds', 'moduleIds', 'jurisdictions', 'roles', 'populations', 'dataClasses', 'relationship', 'exception', 'enforcement'].map((key) => [key, p.metadata[key]])) : null])
    if (shape(a) === shape(b)) add('duplicate-rule', [a, b], 'Equivalent rule and applicability; neither adds control.', 'warning')
  }
  return findings
}

/** Generate a bounded deterministic product: missing facts, literal boundaries, roles, scopes and dates. */
export const generatePolicyScenarios = ({ policies, workUnits, scopes = [{}], at, max = 300 }) => {
  const paths = new Map(), unsupported = []
  const set = (target, path, value) => { const keys = path.split('.'); let node = target; for (const key of keys.slice(0, -1)) { if (!Object.hasOwn(node, key) || node[key] === null || typeof node[key] !== 'object' || Array.isArray(node[key])) node[key] = {}; node = node[key] } node[keys.at(-1)] = value }
  for (const p of policies) for (const c of p.conditions || []) {
    if (!c.source?.path || c.source.path.split('.').some((k) => ['__proto__', 'constructor', 'prototype'].includes(k))) { unsupported.push(`${identity(p)}:unsafe-path`); continue }
    if (c.valueFrom || c.source.path.startsWith('action.') || /^(step|actor|subject|approvals?)\./.test(c.source.path)) { unsupported.push(`${identity(p)}:derived-or-relative-condition`); continue }
    if (!['equals', 'in', 'gt', 'gte', 'lt', 'lte'].includes(c.operator)) { unsupported.push(`${identity(p)}:${c.operator}`); continue }
    const values = c.operator === 'in' ? [...(Array.isArray(c.value) ? c.value : []), '__other__'] : typeof c.value === 'number' ? [c.value - 1, c.value, c.value + 1] : [c.value, typeof c.value === 'boolean' ? !c.value : '__other__']
    if (!paths.has(c.source.path)) paths.set(c.source.path, [undefined])
    const prior = paths.get(c.source.path)
    for (const value of values) if (!prior.some((v) => JSON.stringify(v) === JSON.stringify(value))) prior.push(value)
  }
  const dates = [...new Set([at, ...policies.flatMap((p) => [p.effectiveFrom, p.effectiveUntil].filter(Boolean).flatMap((d) => Number.isFinite(Date.parse(d)) ? [-1, 0, 1].map((delta) => new Date(Date.parse(d) + delta).toISOString()) : []))])]
  const roleSets = [[], ...[...new Set(policies.flatMap((p) => [...(p.appliesTo?.roles || []), ...(p.metadata?.roles || [])]))].map((role) => [role])]
  const axes = [workUnits, scopes.length ? scopes : [{}], dates, roleSets, ...paths.values()]
  const total = axes.reduce((n, values) => n * values.length, 1)
  const scenarios = []
  const count = Math.min(300, Math.max(0, max), total)
  const anchors = [axes.map(() => 0)]
  // Round-robin axis probes prevent a large first axis from consuming the entire bound.
  const width = Math.max(0, ...axes.map((values) => values.length))
  for (let index = 0; index < width && anchors.length < count; index++) for (let axis = 0; axis < axes.length && anchors.length < count; axis++) {
    if (index >= axes[axis].length) continue
    const indexes = axes.map((values, position) => position >= 4 && values.length > 1 ? Math.min(2, values.length - 1) : 0)
    indexes[axis] = index
    anchors.push(indexes)
  }
  let seed = 20261204
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  for (let n = 0; n < count; n++) {
    let indexes
    if (total <= count) {
      let rest = n
      indexes = axes.map((axis) => { const index = rest % axis.length; rest = Math.floor(rest / axis.length); return index })
    } else indexes = anchors[n] || axes.map((axis) => Math.floor(next() * axis.length))
    const values = axes.map((axis, index) => axis[indexes[index]])
    const [unit, scope, date, roles, ...facts] = values
    const context = { policyScope: copy(scope), actor: { id: 'synthetic-actor', roles }, subject: { id: 'synthetic-subject' }, approvals: [], consent: { scopes: [] } }
    let i = 0; for (const path of paths.keys()) { if (facts[i] !== undefined) set(context, path, copy(facts[i])); i++ }
    scenarios.push({ id: `generated-${n + 1}`, origin: 'generated', at: date, proposal: { steps: [{ workUnitId: unit.id, payload: {} }] }, context })
  }
  return { scenarios, bounds: { tested: count, combinations: Number.isSafeInteger(total) ? total : null, truncated: total > count, exhaustive: false, finiteProductComplete: total <= count, unsupported: [...new Set(unsupported)].sort() } }
}

/** Full decisions are internal. A report removes literal fact values and all subject/approver identities. */
export const analyzePolicyScenario = ({ policies, scenario, workUnits }) => {
  const decision = evaluatePolicies({ policies, proposal: scenario.proposal, context: scenario.context, now: scenario.at, workUnits })
  const applicability = policies.filter((p) => isPolicyActive(p, scenario.at)).flatMap((p) => scenario.proposal.steps.map((step, index) => {
    const unit = workUnits.find((u) => u.id === step.workUnitId)
    return { policyId: p.id, version: p.version, stepIndex: index, ...(unit ? policyApplicability(p, { ...scenario.context.policyScope, workspaceId: unit.moduleId, moduleId: unit.moduleId, roles: scenario.context.actor?.roles || [] }) : { status: 'unknown', reason: 'Unknown work unit.' }) }
  }))
  const trace = decision.trace.map(({ conditions, explanation, ...row }) => ({ ...row, ...(conditions ? { conditions: conditions.map(({ path, status }) => ({ path, status })) } : {}) }))
  const observed = { outcome: decision.outcome, executable: decision.executable, requiredConsents: [...decision.requiredConsents].sort(), approverRoles: decision.requiredApprovals.map((r) => r.role).sort(), denialCodes: decision.denials.map((d) => d.code).sort() }
  const conflicts = []
  for (const a of trace.filter((t) => t.applied && t.kind === 'autonomy' && t.effect === 'allow')) {
    const b = trace.find((t) => t.applied && t.kind === a.kind && t.effect === 'recommend_only' && t.stepIndex === a.stepIndex)
    if (b) conflicts.push({ code: 'incompatible-obligations', policyVersions: [`${a.policyId}@${a.version}`, `${b.policyId}@${b.version}`].sort(), severity: 'blocking', message: 'Matched autonomy rules request incompatible behavior; the runtime keeps recommend-only.' })
  }
  const missingFacts = [...new Set(trace.flatMap((t) => (t.conditions || []).filter((c) => c.status === 'missing').map((c) => c.path)))].sort()
  return { observed, trace, applicability, missingFacts, conflicts }
}

/** Requirement denominators use their own approved applicability, independently of linked rules. */
export const requirementAppliesToScenario = (requirement, scenario, workUnits) => {
  const scope = scenario.context.policyScope || {}
  return requirement.institutionId === scope.institutionId
    && requirement.organizationIds.some((id) => [scope.organizationId, ...(scope.ancestorIds || [])].includes(id))
    && ['moduleIds', 'workspaceIds'].every((key) => !requirement[key]?.length || scenario.proposal.steps.some((step) => requirement[key].includes(workUnits.find((u) => u.id === step.workUnitId)?.moduleId)))
    && ['roles', 'populations', 'dataClasses', 'jurisdictions'].every((key) => !requirement[key]?.length || requirement[key].some((v) => (key === 'roles' ? scenario.context.actor?.roles || [] : scope[key] || []).includes(v)))
}
