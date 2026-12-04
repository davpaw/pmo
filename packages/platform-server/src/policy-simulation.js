import { createHash } from 'node:crypto'
import { POLICY_ANALYSIS_VERSION, analyzePolicyScenario, analyzePolicyStructure, generatePolicyScenarios, prospectivePolicySet, requirementAppliesToScenario, isPolicyActive } from '@highered/policy-engine'
import { replayPolicyChange } from './policy-replay.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

export const POLICY_SCENARIO_VERSION = '2026-12-04.policy-scenario.v1'
export const POLICY_REPORT_VERSION = '2026-12-04.policy-simulation.v1'
const canonical = (v) => v === undefined ? 'null' : v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
export const simulationHash = (value) => createHash('sha256').update(canonical(value)).digest('hex')
const clone = (v) => JSON.parse(JSON.stringify(v))
const same = (a, b) => canonical(a) === canonical(b)
const keys = (p) => `${p.id}@${p.version}`
const LIMITS = Object.freeze({ policies: 100, authored: 100, generated: 300, historical: 500, findings: 200, results: 400, inputBytes: 1000000 })
const error = (message) => { const e = new TypeError(message); e.code = 'SIMULATION_INVALID'; throw e }

export const validatePolicyScenarios = (scenarios) => {
  if (!Array.isArray(scenarios) || scenarios.length > LIMITS.authored) error('At most 100 authored scenarios are accepted.')
  const ids = new Set()
  for (const s of scenarios) {
    if (s?.schemaVersion !== POLICY_SCENARIO_VERSION || typeof s.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(s.id) || ids.has(s.id) || s.id.startsWith('generated-')) error('Scenario version and unique identifier are required.')
    ids.add(s.id)
    const context = s.context
    if (context && (context.policyScopeByStep || context.serverByStep)) error('Authored scenarios use one explicit scope and server fact snapshot, not derived per-step contexts.')
    if (context?.actor?.roles !== undefined && (!Array.isArray(context.actor.roles) || context.actor.roles.some((v) => typeof v !== 'string'))) error('Actor roles must be names.')
    if (context?.consent?.scopes !== undefined && (!Array.isArray(context.consent.scopes) || context.consent.scopes.some((v) => typeof v !== 'string'))) error('Consent scopes must be names.')
    if (context?.approvals !== undefined && (!Array.isArray(context.approvals) || context.approvals.some((v) => !v || typeof v !== 'object' || (v.roles !== undefined && (!Array.isArray(v.roles) || v.roles.some((r) => typeof r !== 'string')))))) error('Approvals must be a valid synthetic list.')
    if (!Number.isFinite(Date.parse(s.at)) || !Array.isArray(s.proposal?.steps) || !s.proposal.steps.length || s.proposal.steps.length > 10 || !s.context || typeof s.context !== 'object' || Array.isArray(s.context)) error('Each scenario needs a valid date, bounded proposal steps and context.')
    if (s.expected !== undefined && (!s.expected || typeof s.expected !== 'object' || Array.isArray(s.expected) || !Object.keys(s.expected).length || Object.keys(s.expected).some((key) => !['outcome', 'executable', 'requiredConsents', 'approverRoles', 'denialCodes'].includes(key)))) error('Unsupported or empty expected decision fields.')
    if (s.expected?.outcome !== undefined && !['allow', 'deny', 'require_approval', 'require_consent', 'recommend_only'].includes(s.expected.outcome)) error('Expected outcome is invalid.')
    if (s.expected?.executable !== undefined && typeof s.expected.executable !== 'boolean') error('Expected executable must be boolean.')
    for (const key of ['requiredConsents', 'approverRoles', 'denialCodes']) if (s.expected?.[key] !== undefined && (!Array.isArray(s.expected[key]) || s.expected[key].some((v) => v !== null && typeof v !== 'string'))) error('Expected controls must be arrays of names.')
  }
}

/** Dimension-by-dimension comparison: consent and approval controls have no single strictness rank. */
export const decisionChanges = (before, after) => {
  const dimensions = Object.fromEntries(Object.keys(before).map((key) => [key, same(before[key], after[key]) ? 'unchanged' : 'changed']))
  return { changed: Object.values(dimensions).includes('changed'), dimensions }
}

/** Pure, bounded read-only analysis. Caller supplies authorized snapshots; no stores or dispatchers are available here. */
export const simulatePolicySet = ({ baseline = [], candidates = [], scenarios = [], scopes = [{}], requirements = [], organizationSnapshot = [], proposals = [], visiblePolicyIds = null, at, workUnits = GW_MCP_WORK_UNIT_REGISTRY } = {}) => {
  if (!Number.isFinite(Date.parse(at))) error('An explicit valid as-of date is required.')
  if (!Array.isArray(baseline) || !Array.isArray(candidates) || !candidates.length || baseline.length + candidates.length > LIMITS.policies) error('Provide candidates and at most 100 total policy versions; split larger analyses.')
  if (!Array.isArray(scopes) || scopes.length > 100 || !Array.isArray(requirements) || requirements.length > 500 || !Array.isArray(proposals)) error('Scope, requirement or replay input exceeds its bound.')
  if (Buffer.byteLength(canonical({ baseline, candidates, scenarios, scopes, requirements, organizationSnapshot, proposals })) > LIMITS.inputBytes) error('Simulation input exceeds one megabyte; use a smaller authorized snapshot.')
  validatePolicyScenarios(scenarios)
  if (new Set(candidates.map((p) => p.id)).size !== candidates.length) error('Candidate policy ids must be distinct.')
  const proposed = prospectivePolicySet(baseline, candidates)
  const visible = new Set(visiblePolicyIds || proposed.map((p) => p.id))
  const visibleVersion = (version) => visible.has(version.replace(/@\d+$/, ''))
  const generatedUnits = workUnits.filter((u) => candidates.some((p) => (!p.appliesTo?.workUnitIds?.length || p.appliesTo.workUnitIds.includes(u.id)) && (!p.appliesTo?.moduleIds?.length || p.appliesTo.moduleIds.includes(u.moduleId)) && (!p.appliesTo?.effects?.length || p.appliesTo.effects.includes(u.effect))))
  const generated = generatePolicyScenarios({ policies: proposed.filter((p) => visible.has(p.id)), workUnits: generatedUnits, scopes, at, max: LIMITS.generated })
  const allScenarios = [...scenarios.map((s) => ({ ...clone(s), origin: 'authored' })), ...generated.scenarios]
  const candidateIds = new Set(candidates.map((p) => p.id))
  const findings = new Map()
  const beforeStructure = new Set(analyzePolicyStructure({ policies: baseline, workUnits }).map((f) => canonical([f.code, f.policyVersions, f.message])))
  const add = (finding, preexisting = false) => {
    const id = simulationHash([finding.code, finding.policyVersions || [], finding.requirementId || null, finding.scenarioId || null]).slice(0, 24)
    if (findings.has(id)) return
    findings.set(id, { id, ...finding, preexisting, blocking: finding.severity === 'blocking' && !preexisting })
  }
  for (const f of analyzePolicyStructure({ policies: proposed, workUnits })) add(f, beforeStructure.has(canonical([f.code, f.policyVersions, f.message])))
  const results = []
  const internal = []
  for (const scenario of allScenarios) {
    const before = analyzePolicyScenario({ policies: baseline, scenario, workUnits })
    const after = analyzePolicyScenario({ policies: proposed, scenario, workUnits })
    const expectedMet = scenario.expected === undefined ? null : Object.entries(scenario.expected).every(([key, value]) => same(after.observed[key], value))
    const row = { id: scenario.id, origin: scenario.origin, at: scenario.at, scope: clone(scenario.context.policyScope || {}), factsHash: simulationHash(scenario.context), proposalHash: simulationHash(scenario.proposal), expected: scenario.expected || null, expectedMet, before: before.observed, after: after.observed, changes: decisionChanges(before.observed, after.observed), trace: after.trace, applicability: after.applicability, baselineTrace: before.trace, baselineApplicability: before.applicability, missingFacts: after.missingFacts }
    results.push(row); internal.push({ scenario, before, after })
    for (const shadow of after.trace.filter((t) => t.overriddenBy)) add({ code: 'shadowed-rule', policyVersions: [`${shadow.policyId}@${shadow.version}`, ...proposed.filter((p) => p.id === shadow.overriddenBy).map(keys)], severity: 'warning', message: 'An explicitly authorized override shadows its parent for a tested case.' })
    if (expectedMet === false) add({ code: 'expected-decision-mismatch', scenarioId: scenario.id, severity: 'blocking', message: 'Observed decision differs from the authored expected result.' })
    for (const conflict of after.conflicts) {
      const ruleIds = (versions) => versions.map((v) => v.replace(/@\d+$/, '')).sort()
      const preexisting = before.conflicts.some((f) => same(ruleIds(f.policyVersions), ruleIds(conflict.policyVersions)))
      // Only generated inputs can become exported witnesses. Minimize facts by deletion while preserving the pair.
      let witness = null
      if (scenario.origin === 'generated' && conflict.policyVersions.every(visibleVersion)) {
        const minimized = clone(scenario)
        const paths = new Set(proposed.flatMap((p) => (p.conditions || []).map((c) => c.source?.path)).filter(Boolean))
        for (const path of paths) {
          if (/^(actor|subject|consent|approvals|policyScope|step)\./.test(path)) continue
          const trial = clone(minimized); const parts = path.split('.'); let node = trial.context
          for (const key of parts.slice(0, -1)) node = node?.[key]
          if (!node || !Object.hasOwn(node, parts.at(-1))) continue
          delete node[parts.at(-1)]
          if (analyzePolicyScenario({ policies: proposed, scenario: trial, workUnits }).conflicts.some((f) => same(f.policyVersions, conflict.policyVersions))) minimized.context = trial.context
        }
        minimized.id = `witness-${simulationHash([conflict.policyVersions, minimized.at, minimized.context, minimized.proposal]).slice(0, 24)}`
        witness = { schemaVersion: POLICY_SCENARIO_VERSION, ...minimized, minimization: 'greedy-fact-deletion; scope, roles, work unit and time held fixed' }
      }
      add({ ...conflict, scenarioId: scenario.origin === 'authored' ? scenario.id : undefined, witness, witnessFactsHash: simulationHash(witness?.context || scenario.context) }, preexisting)
    }
  }
  const coverageRows = requirements.map((requirement) => {
    const issues = []
    const linked = proposed.filter((p) => requirement.policyIds.includes(p.id))
    const selected = internal.filter(({ scenario }) => requirementAppliesToScenario(requirement, scenario, workUnits))
    if (!requirement.approvedBy || !requirement.approvedAt) issues.push('unapproved-requirement')
    if (!requirement.policyIds.length || requirement.policyIds.some((id) => !linked.some((p) => p.id === id))) issues.push('missing-policy')
    const currentLinked = linked.filter((p) => selected.some(({ scenario }) => isPolicyActive(p, scenario.at)))
    if (!currentLinked.length || currentLinked.some((p) => p.metadata?.enforcement !== 'mapped' || !p.metadata?.ruleMappings?.some((m) => m.ruleId === p.id && requirement.testIds.every((id) => m.testIds?.includes(id))))) issues.push('unmapped-obligation')
    const tests = selected.filter(({ scenario }) => scenario.origin === 'authored' && requirement.testIds.includes(scenario.id) && scenario.expected !== undefined)
    if (!requirement.testIds.length || requirement.testIds.some((id) => !tests.some(({ scenario }) => scenario.id === id))) issues.push('missing-test')
    if (!selected.length) issues.push('excluded-scope')
    if (tests.some(({ after }) => after.missingFacts.length || after.applicability.some((a) => a.status === 'unknown'))) issues.push('missing-fact')
    if (tests.some(({ scenario, after }) => !Object.entries(scenario.expected).every(([key, value]) => same(after.observed[key], value)) || after.observed.outcome !== requirement.expectedOutcome)) issues.push('expected-decision-mismatch')
    if (tests.some(({ scenario, after }) => !linked.some((p) => isPolicyActive(p, scenario.at) && after.applicability.some((a) => a.policyId === p.id && a.version === p.version && ['included', 'legacy'].includes(a.status)) && after.trace.some((t) => t.policyId === p.id && t.version === p.version && !t.indeterminate && !t.overriddenBy)))) issues.push('uncovered-required-action')
    const relevant = requirement.policyIds.some((id) => candidateIds.has(id))
    const row = { id: requirement.id, issues: [...new Set(issues)], status: issues.length ? 'gap' : 'tested', testIds: tests.map(({ scenario }) => scenario.id), denominator: 1 }
    for (const code of row.issues) add({ code, requirementId: requirement.id, severity: relevant && code !== 'excluded-scope' ? 'blocking' : 'warning', message: `Requirement ${requirement.id}: ${code}.` }, !relevant)
    return row
  })
  const coverage = { universe: requirements.length ? requirements.every((r) => r.approvedBy && r.approvedAt) ? 'approved-matrix' : 'unapproved-or-partial' : 'unknown', denominator: requirements.length, tested: coverageRows.filter((r) => r.status === 'tested').length, rows: coverageRows, claim: 'Bounded test evidence only; no legal compliance or complete requirement-universe assertion.' }
  if (!requirements.length) add({ code: 'unknown-requirement-universe', severity: 'warning', message: 'No approved requirements supplied. Coverage cannot be calculated.' })
  const replayInputs = proposals.slice(0, LIMITS.historical)
  const historical = candidates.map((candidate) => ({ policyVersion: keys(candidate), ...replayPolicyChange({ history: baseline, candidate, proposals: replayInputs, workUnits }) }))
  const inputPins = { baseline: simulationHash(baseline), candidates: simulationHash(candidates), authoredScenarios: simulationHash(scenarios), scopes: simulationHash(scopes), organizations: simulationHash(organizationSnapshot), requirements: simulationHash(requirements), historical: simulationHash(proposals), workUnits: simulationHash(workUnits), evaluator: POLICY_ANALYSIS_VERSION, visibility: simulationHash([...visible].sort()), at }
  const allFindings = [...findings.values()].sort((a, b) => a.id.localeCompare(b.id))
  const redactTrace = (trace) => trace.map((t) => visible.has(t.policyId) || t.policyId.startsWith('default.') ? t : { policyId: 'restricted-control', stepIndex: t.stepIndex, applied: t.applied, indeterminate: t.indeterminate })
  const redactApplicability = (rows) => rows.map((r) => visible.has(r.policyId) ? r : { policyId: 'restricted-control', status: r.status, reason: 'Control details require separate catalog access.' })
  const safeFindings = allFindings.map((f) => !f.policyVersions || f.policyVersions.every(visibleVersion) ? f : { ...f, policyVersions: f.policyVersions.map((v) => visibleVersion(v) ? v : 'restricted-control'), message: 'A restricted control participates in this finding. An authorized owner must assess its details.', witness: null })
  const safeResults = results.map((r, index) => {
    const missingFacts = [...new Set(internal[index].after.trace.filter((t) => visible.has(t.policyId)).flatMap((t) => (t.conditions || []).filter((c) => c.status === 'missing').map((c) => c.path)))].sort()
    return { ...r, trace: redactTrace(r.trace), baselineTrace: redactTrace(r.baselineTrace), applicability: redactApplicability(r.applicability), baselineApplicability: redactApplicability(r.baselineApplicability), missingFacts }
  })
  return {
    schemaVersion: POLICY_REPORT_VERSION, id: simulationHash(inputPins), pins: inputPins,
    mode: 'prospective-effective-dates', policyVersions: { baseline: baseline.map(keys).map((v) => visibleVersion(v) ? v : 'restricted-control'), candidates: candidates.map(keys) }, organizationSnapshot: clone(organizationSnapshot),
    results: safeResults.slice(0, LIMITS.results), findings: safeFindings.slice(0, LIMITS.findings), blocking: allFindings.some((f) => f.blocking), findingCount: allFindings.length,
    coverage, historical: { mode: 'historical-counterfactual-replacement-from-epoch', pinnedRecordedFacts: true, summary: historical.map(({ policyVersion, summary, unsupported = [] }) => ({ policyVersion, summary, unsupported })), truncated: proposals.length > LIMITS.historical },
    bounds: { limits: LIMITS, generated: generated.bounds, authored: scenarios.length, historical: replayInputs.length, findingsTruncated: allFindings.length > LIMITS.findings, resultsTruncated: results.length > LIMITS.results },
    unassessed: ['Unlisted requirements and external legal interpretation', 'Facts outside generated literal boundaries', 'Relative/derived conditions listed as unsupported by the generator', 'Combinations beyond reported bounds; no exhaustive proof', 'Historical records not authorized or not retained', 'Restricted policy details and literal boundaries; those controls still participate in runtime decisions', 'Expiry warnings without approved expected tests across that boundary'],
  }
}
