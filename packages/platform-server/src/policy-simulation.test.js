import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryStorage } from '@highered/demo-state'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
import { createPolicyRegistry } from './policy-lifecycle.js'
import { POLICY_SCENARIO_VERSION, simulatePolicySet } from './policy-simulation.js'
import { replayPolicyChange } from './policy-replay.js'

const unit = { id: 'test.read', moduleId: 'records', effect: 'read' }
const write = { id: 'test.write', moduleId: 'records', effect: 'propose' }
const workUnits = [unit, write]
const at = '2026-12-10T00:00:00.000Z'
const scope = { institutionId: 'north', organizationId: 'campus', ancestorIds: ['root'] }
const metadata = () => ({ schemaVersion: POLICY_METADATA_VERSION, institutionId: 'north', organizationIds: ['campus'], includeDescendants: false, ownerId: 'owner', workspaceIds: ['records'], moduleIds: ['records'], categories: ['internal'], frameworks: ['ferpa'], jurisdictions: [], roles: [], populations: [], dataClasses: [], duration: 'ongoing', enforcement: 'mapped', reviewBy: '2027-01-01', timezone: 'UTC', sources: [{ id: 'source', reference: 'example://source', section: '1', approvedBy: 'owner' }], relationship: { mode: 'accumulate' }, allowOverride: false, ruleMappings: [{ ruleId: 'approval', sourceId: 'source', testIds: ['approval-case'] }] })
const policy = (id, changes = {}) => createPolicy({ id, kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'Allow governed work.', appliesTo: { moduleIds: ['records'] }, ...changes })
const scenario = (id, changes = {}) => ({ schemaVersion: POLICY_SCENARIO_VERSION, id, at, proposal: { steps: [{ workUnitId: unit.id, payload: {} }] }, context: { policyScope: scope, actor: { id: 'synthetic-actor', roles: [] }, subject: { id: 'synthetic-subject' } }, ...changes })
const run = (changes = {}) => simulatePolicySet({ baseline: [], candidates: [policy('allow')], scenarios: [], scopes: [scope], requirements: [], organizationSnapshot: [{ id: 'campus', parentId: 'root' }], at, workUnits, ...changes })
const requirement = (changes = {}) => ({ id: 'independent-review', institutionId: 'north', organizationIds: ['campus'], workspaceIds: ['records'], moduleIds: ['records'], policyIds: ['approval'], testIds: ['approval-case'], ownerId: 'owner', approvedBy: 'admin', approvedAt: '2026-12-01', obligation: 'Review changes.', sourceReference: 'example://source', expectedOutcome: 'require_approval', ...changes })

test('pinned inputs reproduce byte-identical reports and prospective dates retain predecessor until switch', () => {
  const baseline = [policy('control', { effect: 'deny', kind: 'eligibility', objective: 'Protect records.' })]
  const candidate = policy('control', { version: 2, effectiveFrom: '2026-12-11', effect: 'require_consent', kind: 'consent', consentScope: 'records', objective: 'Respect consent.' })
  const scenarios = [scenario('before'), scenario('at-switch', { at: '2026-12-11T00:00:00Z' })]
  const inputs = { baseline, candidates: [candidate], scenarios }
  const pinned = JSON.stringify(inputs)
  const report = run(inputs)
  assert.deepEqual(run(inputs), report)
  assert.equal(JSON.stringify(inputs), pinned)
  assert.equal(report.results[0].after.outcome, 'deny')
  assert.equal(report.results[1].after.outcome, 'require_consent')
  assert.equal(report.mode, 'prospective-effective-dates')
  assert.match(report.historical.mode, /historical-counterfactual/)
  assert.ok(report.results[1].trace.some((t) => t.policyId === 'control' && t.version === 2))
  assert.notEqual(run({ ...inputs, organizationSnapshot: [] }).id, report.id)
})

test('scope-matched incompatible obligations carry a minimized synthetic witness; disjoint scopes do not conflict', () => {
  const allow = policy('allow', { metadata: metadata() })
  const limit = policy('limit', { effect: 'recommend_only', objective: 'Limit automation.', metadata: metadata() })
  const report = run({ baseline: [allow], candidates: [limit] })
  const conflict = report.findings.find((f) => f.code === 'incompatible-obligations')
  assert.ok(conflict?.blocking)
  assert.equal(conflict.witness.origin, 'generated')
  assert.match(conflict.witness.minimization, /greedy/)
  const reproduced = run({ baseline: [allow], candidates: [limit], scenarios: [conflict.witness] })
  assert.ok(reproduced.findings.some((f) => f.code === 'incompatible-obligations' && f.scenarioId === conflict.witness.id))
  assert.ok(report.results.some((r) => r.applicability.some((a) => a.status === 'included')))
  const other = { ...metadata(), organizationIds: ['other'] }
  assert.ok(!run({ baseline: [allow], candidates: [{ ...limit, metadata: other }] }).findings.some((f) => f.code === 'incompatible-obligations'))
  const preexisting = run({ baseline: [allow, limit], candidates: [policy('unrelated', { kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar' })] })
  assert.ok(preexisting.findings.find((f) => f.code === 'incompatible-obligations').preexisting)
  assert.equal(preexisting.blocking, false)
})

test('cycles, absent dependencies, duplicate rules and expiring controls remain explicit', () => {
  const a = policy('a', { dependsOn: [{ type: 'policy', id: 'b' }] })
  const b = policy('b', { dependsOn: [{ type: 'policy', id: 'a' }], effectiveUntil: '2026-12-12' })
  const report = run({ baseline: [a], candidates: [b, policy('copy'), policy('unknown', { dependsOn: [{ type: 'policy', id: 'absent' }] })] })
  for (const code of ['cyclic-dependency', 'missing-dependency', 'expiry-boundary', 'duplicate-rule']) assert.ok(report.findings.some((f) => f.code === code), code)
  assert.ok(report.blocking)
})

test('approved requirement denominator separates missing policies, mappings, tests, facts and excluded scope', () => {
  const approval = policy('approval', { kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', conditions: [{ source: { path: 'student.amount' }, operator: 'gte', value: 100 }], metadata: metadata() })
  const expected = scenario('approval-case', { expected: { outcome: 'deny' } })
  const report = run({ candidates: [approval], scenarios: [expected], requirements: [requirement(), requirement({ id: 'missing', policyIds: ['absent'] }), requirement({ id: 'excluded', organizationIds: ['other'] })] })
  const first = report.coverage.rows[0]
  assert.ok(first.issues.includes('missing-fact'))
  assert.ok(first.issues.includes('expected-decision-mismatch'))
  assert.ok(report.coverage.rows[1].issues.includes('missing-policy'))
  assert.ok(report.coverage.rows[1].issues.includes('unmapped-obligation'))
  assert.ok(report.coverage.rows[2].issues.includes('excluded-scope'))
  assert.ok(report.coverage.rows[2].issues.includes('missing-test'))
  assert.equal(report.coverage.denominator, 3)
  assert.equal(report.coverage.tested, 0)
  assert.equal(run().coverage.universe, 'unknown')
  assert.equal(run().coverage.denominator, 0)
  const complete = run({ candidates: [approval], scenarios: [scenario('approval-case', { context: { policyScope: scope, actor: { roles: [] }, student: { amount: 100 } }, expected: { outcome: 'require_approval' } })], requirements: [requirement()] })
  assert.equal(complete.coverage.tested, 1)
  assert.match(complete.coverage.claim, /no legal compliance/)
  const eligibility = { ...approval, kind: 'eligibility', effect: 'deny', objective: 'Require eligibility.', approverRole: null, appliesWhen: 'conditions_unmet' }
  const eligible = run({ candidates: [eligibility], scenarios: [scenario('approval-case', { context: { policyScope: scope, actor: { roles: [] }, student: { amount: 200 } }, expected: { outcome: 'allow' } })], requirements: [requirement({ expectedOutcome: 'allow' })] })
  assert.equal(eligible.coverage.tested, 1, 'a satisfied requirement is exercised even when its deny effect does not fire')

})

test('expired exceptions leave required actions uncovered and absent facts never fabricate a passing test', () => {
  const approval = policy('approval', { kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', metadata: metadata(), effectiveUntil: '2026-12-09' })
  const report = run({ candidates: [approval], scenarios: [scenario('approval-case', { expected: { outcome: 'allow' } })], requirements: [requirement({ expectedOutcome: 'allow' })] })
  assert.ok(report.coverage.rows[0].issues.includes('uncovered-required-action'))
  assert.ok(report.blocking)
})

test('relative conditions, bounds and unassessed areas are reported without proof claims', () => {
  const many = Array.from({ length: 8 }, (_, n) => ({ source: { path: `facts.n${n}` }, operator: 'gte', value: n }))
  const report = run({ candidates: [policy('bounded', { conditions: [...many, { source: { path: 'student.value' }, operator: 'equals', valueFrom: { path: 'action.value' } }] })] })
  assert.equal(report.bounds.generated.tested, 300)
  assert.equal(report.bounds.generated.truncated, true)
  assert.equal(report.bounds.generated.exhaustive, false)
  assert.ok(report.bounds.generated.unsupported.length)
  assert.ok(report.unassessed.length)
  assert.throws(() => run({ scenarios: [scenario('bad', { schemaVersion: 'unknown' })] }), { code: 'SIMULATION_INVALID' })
  assert.throws(() => run({ scenarios: Array.from({ length: 101 }, (_, n) => scenario(`case-${n}`)) }), { code: 'SIMULATION_INVALID' })
})

test('historical consent/approval tradeoffs are mixed, preserve controls separately and label counterfactual time', () => {
  const baseline = [policy('guard', { kind: 'consent', effect: 'require_consent', consentScope: 'records', objective: 'Respect consent.' })]
  const candidate = policy('guard', { version: 2, kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', effectiveFrom: '2027-01-01' })
  const record = { id: 'private-case', createdAt: at, agentId: 'agent', intent: { subject: { id: 'private-subject' }, consentScopes: [] }, steps: [{ workUnitId: unit.id }], facts: {} }
  const replay = replayPolicyChange({ history: baseline, candidate, proposals: [record], workUnits })
  assert.equal(replay.summary.mixed, 1)
  assert.equal(replay.changed[0].dimensions.consentChanged, true)
  assert.equal(replay.changed[0].dimensions.approvalsChanged, true)
  const report = run({ baseline, candidates: [candidate], proposals: [record], scenarios: [scenario('now')] })
  assert.equal(report.results[0].after.outcome, 'require_consent')
  assert.doesNotMatch(JSON.stringify(report), /private-subject|private-case/)
})

test('analysis is read-only; candidate-set comparison has no write/audit effects and blockers gate submission', () => {
  const storage = createMemoryStorage(); const events = []; const actor = { id: 'author', roles: ['policy-author'] }
  const reg = createPolicyRegistry({ storage, workUnits, now: () => '2026-12-04T00:00:00Z', audit: { append: (e) => events.push(e) } })
  reg.seed([policy('allow')])
  const d = reg.draft({ actor, policy: policy('limit', { effect: 'recommend_only', effectiveFrom: at, objective: 'Limit automation.' }), changeNote: 'Restrict.' })
  const two = reg.draft({ actor, policy: policy('other', { kind: 'approval_threshold', effect: 'require_approval', approverRole: 'registrar', effectiveFrom: at }), changeNote: 'Review.' })
  const before = storage.getItem('policy-registry-v1'), count = events.length
  const report = reg.compare([d.id, two.id], { actor, at })
  assert.equal(report.policyVersions.candidates.length, 2)
  assert.equal(storage.getItem('policy-registry-v1'), before)
  assert.equal(events.length, count)
  reg.simulate(d.id, { actor })
  assert.throws(() => reg.submit(d.id, { actor }), { code: 'SIMULATION_BLOCKED' })
  assert.deepEqual(reg.history().map((p) => p.id), ['allow'])
})

test('a permitted finite exception shadows only in its window; protected parents are reported as unauthorized', () => {
  const mapped = (id, extra = {}) => ({ ...metadata(), ruleMappings: [{ ruleId: id, sourceId: 'source', testIds: ['exception-case'] }], ...extra })
  const parent = policy('parent', { objective: 'Permit reviewed assistance.', metadata: mapped('parent', { allowOverride: true }) })
  const exception = policy('exception', { effect: 'recommend_only', objective: 'Limit assistance temporarily.', effectiveFrom: '2026-12-09', effectiveUntil: '2026-12-11', metadata: mapped('exception', { duration: 'temporary', expiryPlan: 'Resume parent controls.', relationship: { mode: 'override', parentPolicyId: 'parent' }, exception: { parentPolicyId: 'parent', authority: 'institution', rationale: 'Temporary limit.', compensatingControls: 'Manual review.', startsAt: '2026-12-09', expiresAt: '2026-12-11', organizationIds: ['campus'] } }) })
  const report = run({ baseline: [parent], candidates: [exception], scenarios: [scenario('during', { expected: { outcome: 'recommend_only' } }), scenario('expiry', { at: '2026-12-11T00:00:00Z', expected: { outcome: 'allow' } })] })
  assert.equal(report.results[0].after.outcome, 'recommend_only')
  assert.equal(report.results[1].after.outcome, 'allow')
  assert.ok(report.findings.some((f) => f.code === 'shadowed-rule'))
  assert.ok(report.findings.some((f) => f.code === 'expiry-boundary'))
  assert.equal(report.blocking, false)
  const successor = { ...exception, version: 2, effectiveFrom: '2026-12-10', metadata: { ...exception.metadata, exception: { ...exception.metadata.exception, startsAt: '2026-12-10' } } }
  const replaced = run({ baseline: [parent, exception], candidates: [successor], scenarios: [scenario('past', { at: '2026-12-09T12:00:00Z', expected: { outcome: 'recommend_only' } })] })
  assert.equal(replaced.results[0].expectedMet, true, 'closing an older exception preserves its valid historical decision')
  const history = [{ id: 'case', createdAt: at, agentId: 'agent', intent: { subject: { id: 'synthetic-subject' }, consentScopes: [] }, steps: [{ workUnitId: unit.id }], facts: { policyScope: scope } }]
  const finite = run({ baseline: [parent], candidates: [exception], proposals: history })
  assert.equal(finite.historical.summary[0].summary.unassessed, 1)
  assert.equal(finite.historical.summary[0].summary.replayed, 0)
  assert.match(finite.historical.summary[0].unsupported[0], /Finite exceptions/)
  const actor = { id: 'author', roles: ['policy-author'] }
  const registry = createPolicyRegistry({ storage: createMemoryStorage(), workUnits: [unit], scopeForPolicy: () => scope, now: () => '2026-12-04' })
  registry.seed([parent])
  for (const next of [exception, successor]) {
    const draft = registry.draft({ actor, policy: next, changeNote: 'Reviewed finite successor.' })
    registry.simulate(draft.id, { actor }); registry.submit(draft.id, { actor })
    for (const id of ['reviewer-a', 'reviewer-b']) registry.review(draft.id, { actor: { id, roles: ['policy-reviewer'] }, decision: 'approve', rationale: 'Checked exact windows and report.' })
    registry.publish(draft.id, { actor })
  }
  const closed = registry.history('exception')[0]
  assert.equal(closed.effectiveUntil, '2026-12-10')
  assert.equal(closed.metadata.exception.expiresAt, closed.effectiveUntil)

  const protectedParent = { ...parent, kind: 'consent', effect: 'require_consent', consentScope: 'records' }
  assert.ok(run({ baseline: [protectedParent], candidates: [exception] }).findings.some((f) => f.code === 'unauthorized-override' && f.blocking))
})

test('evaluator/report upgrades invalidate old assurance before publication', () => {
  const storage = createMemoryStorage(), actor = { id: 'author', roles: ['policy-author'] }
  const reg = createPolicyRegistry({ storage, workUnits, now: () => '2026-12-04' })
  const d = reg.draft({ actor, policy: policy('reviewed', { effectiveFrom: at, appliesTo: { workUnitIds: [unit.id] } }), changeNote: 'Review.' })
  reg.simulate(d.id, { actor }); reg.submit(d.id, { actor })
  reg.review(d.id, { actor: { id: 'independent', roles: ['policy-reviewer'] }, decision: 'approve', rationale: 'Reviewed exact report.' })
  reg.review(d.id, { actor: { id: 'independent-2', roles: ['policy-reviewer'] }, decision: 'approve', rationale: 'Reviewed separately.' })
  const saved = JSON.parse(storage.getItem('policy-registry-v1'))
  saved.drafts[0].simulation.binding.evaluatorVersion = 'obsolete-evaluator'
  storage.setItem('policy-registry-v1', JSON.stringify(saved))
  assert.throws(() => reg.publish(d.id, { actor }), { code: 'ASSURANCE_STALE' })
  assert.equal(reg.history().length, 0)
})
