import { evaluatePolicies, policyAppliesToStep } from '@highered/policy-engine'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

/**
 * Checks that run on a policy change before reviewers see it.
 *
 * 1. Invariants: properties that must hold for every combination of facts,
 *    consent, and approvals, not only the ones in recorded history. Each state
 *    is run through the real decision point, once with the policies in force
 *    and once with the candidate swapped in.
 *      - human-in-the-loop: changing work never becomes executable with no
 *        approval. Absolute.
 *      - no-self-approval: an approval by the person a request is about never
 *        satisfies it. Blocks a regression, reports a gap that already existed.
 *      - consent-holds: a consent requirement is never dropped without a
 *        denial taking its place. Blocks a regression.
 * 2. Requalification: what depends on the policy being changed, so reviewers
 *    see what has to be re-checked before the change takes effect.
 *
 * Nothing here changes a policy. It reports; the workflow decides.
 */

const MAX_STATES_PER_UNIT = 300
const MAX_EXAMPLES = 20
const MAX_LISTED = 25
const SYNTHETIC_SUBJECT = Object.freeze({ id: 'synthetic-subject', roles: ['student'] })
const SYNTHETIC_ACTOR_ID = 'synthetic-actor'
const OTHER = '__other__'
/** Proposals that have not finished: a policy change can alter what they need. */
const OPEN_STATUSES = new Set(['drafted', 'policy_checked', 'simulated', 'awaiting_approval', 'approved'])

export const INVARIANTS = Object.freeze([
  { id: 'human-in-the-loop', title: 'Changing work never runs without a person approving it', blocks: 'always' },
  { id: 'no-self-approval', title: 'The person a request is about cannot approve it', blocks: 'regression' },
  { id: 'consent-holds', title: 'A consent requirement is never dropped without a denial in its place', blocks: 'regression' },
])

const listMatches = (list, value) => !Array.isArray(list) || !list.length || list.includes(value)
const unique = (items) => [...new Set(items)]
const isDerived = (path) => /^(actor|subject|consent|approval|approvals|step)(\.|$)/.test(path)

const setPath = (target, path, value) => {
  const keys = path.split('.')
  let node = target
  keys.slice(0, -1).forEach((key) => {
    if (node[key] === null || typeof node[key] !== 'object') node[key] = {}
    node = node[key]
  })
  node[keys.at(-1)] = value
}

/** Values worth trying for each fact a policy's conditions read, at and either side of each boundary. */
const valuesByPath = (policies) => {
  const values = new Map()
  const add = (path, ...items) => {
    if (!values.has(path)) values.set(path, new Set([undefined]))
    for (const item of items) values.get(path).add(item)
  }
  for (const policy of policies) {
    for (const condition of policy.conditions || []) {
      const path = condition.source?.path
      if (!path || isDerived(path)) continue
      if (condition.valueFrom?.path) {
        add(path, 1, 2)
        if (!isDerived(condition.valueFrom.path)) add(condition.valueFrom.path, 1, 2)
        continue
      }
      const { operator, value } = condition
      if (operator === 'in') add(path, ...(Array.isArray(value) ? value.slice(0, 3) : []), OTHER)
      else if (operator === 'equals') add(path, value, typeof value === 'boolean' ? !value : OTHER)
      else if (Number.isFinite(Number(value))) add(path, Number(value), Number(value) - 1, Number(value) + 1)
    }
  }
  return values
}

/** Every combination when small; otherwise a fixed pseudo-random sample, so a rerun gives the same answer. */
const factStates = (policies) => {
  const entries = [...valuesByPath(policies)].map(([path, set]) => [path, [...set]])
  if (!entries.length) return { states: [{}], exhaustive: true }
  const total = entries.reduce((count, [, options]) => count * options.length, 1)
  const build = (indexes) => {
    const facts = {}
    entries.forEach(([path, options], position) => { if (options[indexes[position]] !== undefined) setPath(facts, path, options[indexes[position]]) })
    return facts
  }
  if (total <= MAX_STATES_PER_UNIT) {
    const states = []
    for (let n = 0; n < total; n += 1) {
      let rest = n
      states.push(build(entries.map(([, options]) => { const index = rest % options.length; rest = Math.floor(rest / options.length); return index })))
    }
    return { states, exhaustive: true }
  }
  let seed = 20261017
  const next = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
  const states = [build(entries.map(() => 0))]
  while (states.length < MAX_STATES_PER_UNIT) states.push(build(entries.map(([, options]) => Math.floor(next() * options.length))))
  return { states, exhaustive: false }
}

const STRICT_OUTCOMES = new Set(['deny', 'require_consent'])

/**
 * @param {object} input
 * @param {object[]} input.baseline policies in force when the change would take effect
 * @param {object} input.candidate the new version; replaces any policy with its id
 * @param {object[]} [input.workUnits]
 * @returns {object} counts per invariant, a capped list of synthetic examples, and `blocking`
 */
export const checkInvariants = ({ baseline = [], candidate, workUnits = GW_MCP_WORK_UNIT_REGISTRY, policyScope = {} } = {}) => {
  const at = candidate.effectiveFrom
  const proposed = [...baseline.filter((policy) => policy.id !== candidate.id), candidate]
  const everything = unique([...baseline, candidate])
  const allRoles = unique(everything.flatMap((policy) => [...(policy.appliesTo?.roles || [])]))
  const allScopes = unique(everything.map((policy) => policy.consentScope).filter(Boolean))
  const evaluate = (policies, unit, facts, { consent = [], approvals = [] } = {}) => {
    const { action, ...context } = facts
    return evaluatePolicies({
      policies, now: at, workUnits,
      proposal: { steps: [{ workUnitId: unit.id, payload: action || {} }] },
      context: { ...context, policyScope, subject: SYNTHETIC_SUBJECT, actor: { id: SYNTHETIC_ACTOR_ID, roles: allRoles }, consent: { scopes: consent }, approvals },
    })
  }

  const tally = Object.fromEntries(INVARIANTS.map((item) => [item.id, { checked: 0, violations: 0, regressions: 0, preexisting: 0 }]))
  const examples = []
  let states = 0
  let exhaustive = true
  const note = (invariant, kind, unit, facts, before, after) => {
    tally[invariant].violations += 1
    if (kind === 'regression') tally[invariant].regressions += 1
    if (kind === 'preexisting') tally[invariant].preexisting += 1
    if (examples.length < MAX_EXAMPLES) examples.push({ invariant, kind, workUnitId: unit.id, facts, before, after })
  }

  for (const unit of workUnits) {
    const probe = { actor: { roles: allRoles } }
    const relevant = everything.filter((policy) => policyAppliesToStep(policy, unit, probe))
    const generated = factStates(relevant)
    exhaustive = exhaustive && generated.exhaustive
    for (const facts of generated.states) {
      states += 1
      const granted = { consent: allScopes }
      const after = evaluate(proposed, unit, facts, granted)
      const before = evaluate(baseline, unit, facts, granted)

      if (unit.effect !== 'read') {
        tally['human-in-the-loop'].checked += 1
        if (after.executable) note('human-in-the-loop', 'absolute', unit, facts, before.outcome, after.outcome)

        // self-approval: offer the subject's own approval to every required approver role
        const selfApprove = (policies, decision) => {
          if (!decision.requiredApprovals.length) return false
          const approvals = decision.requiredApprovals.map((item) => ({ actorId: SYNTHETIC_SUBJECT.id, role: item.role || undefined, roles: item.role ? [item.role] : [] }))
          return evaluate(policies, unit, facts, { consent: allScopes, approvals }).requiredApprovals.some((item) => item.satisfiedBy === SYNTHETIC_SUBJECT.id)
        }
        tally['no-self-approval'].checked += 1
        const selfAfter = selfApprove(proposed, after)
        if (selfAfter) note('no-self-approval', selfApprove(baseline, before) ? 'preexisting' : 'regression', unit, facts, before.outcome, after.outcome)
      }

      tally['consent-holds'].checked += 1
      const bareBefore = evaluate(baseline, unit, facts)
      if (bareBefore.requiredConsents.length) {
        const bareAfter = evaluate(proposed, unit, facts)
        const dropped = bareBefore.requiredConsents.filter((scope) => !bareAfter.requiredConsents.includes(scope))
        if (dropped.length && !STRICT_OUTCOMES.has(bareAfter.outcome) && !bareAfter.denials.length) {
          note('consent-holds', 'regression', unit, facts, bareBefore.outcome, bareAfter.outcome)
        }
      }
    }
  }

  const results = INVARIANTS.map((item) => ({ ...item, ...tally[item.id] }))
  const blocking = results.some((item) => (item.blocks === 'always' ? item.violations > 0 : item.regressions > 0))
  return {
    ok: !blocking,
    blocking,
    states,
    exhaustive,
    results,
    preexisting: results.reduce((count, item) => count + item.preexisting, 0),
    examples,
  }
}

// ---- requalification -----------------------------------------------------------------------

const unitsInScope = (policy, workUnits) => {
  const scope = policy?.appliesTo || {}
  return workUnits.filter((unit) => listMatches(scope.workUnitIds, unit.id) && listMatches(scope.moduleIds, unit.moduleId) && listMatches(scope.effects, unit.effect))
}

/** The nodes a policy sits on: what it governs and what it names. */
export const policyNodes = (policy, workUnits = GW_MCP_WORK_UNIT_REGISTRY) => {
  const nodes = [{ type: 'policy', id: policy.id }]
  for (const unit of unitsInScope(policy, workUnits)) nodes.push({ type: 'work-unit', id: unit.id }, { type: 'module', id: unit.moduleId })
  for (const role of [policy.approverRole, ...(policy.approverRoles || []), ...(policy.appliesTo?.roles || [])].filter(Boolean)) nodes.push({ type: 'role', id: role })
  if (policy.consentScope) nodes.push({ type: 'consent-scope', id: policy.consentScope })
  return nodes
}

const key = (node) => `${node.type}:${node.id}`

/**
 * What needs a second look if this policy changes.
 * @param {object} input
 * @param {object} input.candidate
 * @param {object|null} [input.predecessor]
 * @param {object[]} [input.active] policies in force
 * @param {object[]} [input.proposals] recorded proposals; only ids and counts leave this function
 * @param {{ id: string, type?: string, title?: string, dependsOn?: {type: string, id: string}[] }[]} [input.artifacts]
 *   things outside the policy set that declare a dependency, such as notification templates or review queues
 */
export const requalificationReport = ({ candidate, predecessor = null, active = [], proposals = [], artifacts = [], workUnits = GW_MCP_WORK_UNIT_REGISTRY } = {}) => {
  const scope = unique([...unitsInScope(candidate, workUnits), ...unitsInScope(predecessor, workUnits)])
  const scopeIds = new Set(scope.map((unit) => unit.id))
  const touched = new Set([...policyNodes(candidate, workUnits), ...(predecessor ? policyNodes(predecessor, workUnits) : [])].map(key))

  const policies = active.filter((policy) => policy.id !== candidate.id).flatMap((policy) => {
    const declared = (policy.dependsOn || []).some((link) => link.type === 'policy' && link.id === candidate.id)
    const shared = unitsInScope(policy, workUnits).filter((unit) => scopeIds.has(unit.id)).length
    if (!declared && !shared) return []
    return [{ id: policy.id, title: policy.title, kind: policy.kind, effect: policy.effect, authority: policy.authority || 'institution', relation: declared ? 'depends-on-this' : 'same-work', sharedWorkUnits: shared }]
  })

  const open = proposals.filter((record) => OPEN_STATUSES.has(record.status) && (record.steps || []).some((step) => scopeIds.has(step.workUnitId)))
  const underOld = open.filter((record) => (record.decision?.policyVersions || []).some((item) => item.id === candidate.id && item.version !== candidate.version))

  const dependentArtifacts = artifacts.filter((artifact) => (artifact.dependsOn || []).some((link) => touched.has(key(link))))
    .map((artifact) => ({ id: artifact.id, type: artifact.type || 'artifact', title: artifact.title || artifact.id }))

  const roles = unique([candidate.approverRole, ...(candidate.approverRoles || []), predecessor?.approverRole, ...(predecessor?.approverRoles || [])].filter(Boolean))
  const steps = []
  if (open.length) steps.push(`Re-check ${open.length} open request${open.length === 1 ? '' : 's'} that touch this work.`)
  if (policies.length) steps.push(`Review ${policies.length} polic${policies.length === 1 ? 'y' : 'ies'} that govern the same work or depend on this one.`)
  if (dependentArtifacts.length) steps.push(`Requalify ${dependentArtifacts.length} dependent item${dependentArtifacts.length === 1 ? '' : 's'}.`)
  if (predecessor && JSON.stringify([candidate.approverRole, candidate.approverRoles]) !== JSON.stringify([predecessor.approverRole, predecessor.approverRoles])) steps.push('Approver role changes; tell the people whose queues change.')

  return {
    workUnits: { count: scope.length, ids: scope.slice(0, MAX_LISTED).map((unit) => unit.id), modules: unique(scope.map((unit) => unit.moduleId)) },
    approverRoles: roles,
    policies: policies.slice(0, MAX_LISTED),
    openRequests: { count: open.length, ids: open.slice(0, MAX_LISTED).map((record) => record.id), decidedUnderOlderVersion: underOld.length },
    artifacts: dependentArtifacts.slice(0, MAX_LISTED),
    steps,
    total: open.length + policies.length + dependentArtifacts.length,
  }
}
