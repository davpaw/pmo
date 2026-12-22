import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { getAgentForWorkUnit } from '../../../src/contracts/agent.js'
import { POLICY_SCENARIO_VERSION } from './policy-simulation.js'
import { createHarness } from './test-harness.js'

const metadata = (institutionId = 'north', organizationIds = ['north']) => ({
  schemaVersion: POLICY_METADATA_VERSION, institutionId, organizationIds, includeDescendants: true, ownerId: 'owner',
  workspaceIds: ['records'], moduleIds: ['records'], categories: ['privacy', 'internal'], frameworks: ['ferpa'], jurisdictions: [], roles: [], populations: [], dataClasses: [],
  duration: 'ongoing', enforcement: 'mapped', reviewBy: '2027-12-01', timezone: 'America/New_York',
  sources: [{ id: 'source', reference: 'example://approved-source', section: '1', approvedBy: 'admin-1' }], relationship: { mode: 'accumulate' }, allowOverride: false,
})
const policy = (id, institutionId, organizations) => createPolicy({ id, title: 'Private record release', kind: 'consent', effect: 'require_consent', consentScope: 'records-release', effectiveFrom: '2026-01-01', explanation: 'Consent before release.', objective: 'Protect records.', appliesTo: { moduleIds: ['records'] }, metadata: { ...metadata(institutionId, organizations), ruleMappings: [{ ruleId: id, sourceId: 'source', testIds: ['consent-case'] }] } })
const config = () => ({ ownerId: 'owner', requirementsOwnerId: 'requirements-owner', organizations: [
  { id: 'north', institutionId: 'north', parentId: null }, { id: 'campus', institutionId: 'north', parentId: 'north' },
  { id: 'dept', institutionId: 'north', parentId: 'campus' },
], assignments: [
  { actorId: 'author-1', institutionId: 'north', organizationIds: ['north'], actions: ['read', 'write'] },
  { actorId: 'reviewer-1', institutionId: 'north', organizationIds: ['campus'], actions: ['read', 'review'] },
], requirements: [] })

test('catalog API filters distinct policies and enforces organization/tenant scope across old and new endpoints', async () => {
  const h = createHarness({ seedPolicies: [policy('north-rule', 'north'), policy('south-rule', 'south')] })
  assert.equal((await h.call('author-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: config() } })).status, 403)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: config() } })).status, 200)
  const result = await h.call('author-1', 'GET', '/v1/platform/policy-catalog', { query: { category: 'privacy', framework: 'ferpa', workspace: 'records', module: 'records', groupBy: 'category' } })
  assert.equal(result.status, 200)
  assert.equal(result.body.total, 1)
  assert.equal((await h.call('reviewer-1', 'GET', '/v1/platform/policy-catalog')).body.total, 1, 'campus reviewer can read inherited institution policy')
  assert.deepEqual(result.body.groups, { privacy: 1, internal: 1 })
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policies', { query: { history: 'true' } })).body.history.length, 1)
  const denied = await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy: policy('foreign-draft', 'south'), changeNote: 'No access.' } })
  assert.equal(denied.status, 403)
  const explained = await h.call('author-1', 'GET', '/v1/platform/policy-catalog/effective', { query: { institutionId: 'north', organizationId: 'dept', moduleId: 'records', workspaceId: 'records' } })
  assert.equal(explained.body.rows[0].inherited, true)
  assert.deepEqual(explained.body.scope.ancestorIds, ['campus', 'north'])
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policy-catalog/effective', { query: { institutionId: 'south', organizationId: 'south' } })).status, 403)
  h.restart()
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policy-catalog')).body.total, 1)
})

test('unknown requirements stay unknown; bad references, ancestry and fabricated approvals are refused', async () => {
  const h = createHarness()
  const configure = (configuration) => h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration } })
  assert.equal((await configure(config())).status, 200)
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policy-catalog/requirements', { query: { institutionId: 'north', organizationId: 'dept' } })).body.coverage, 'unknown')
  const broken = config(); broken.organizations[0].parentId = 'dept'
  assert.notEqual((await configure(broken)).status, 200)
  const shared = config(); shared.organizations.push({ id: 'south', institutionId: 'south', parentId: null })
  assert.notEqual((await configure(shared)).status, 200, 'catalog cannot turn one deployment into shared hosting')
  const requirement = { id: 'required-release', institutionId: 'north', organizationIds: ['north'], workspaceIds: ['records'], moduleIds: ['records'], policyIds: [], testIds: [], ownerId: 'owner', approvedBy: 'admin-1', approvedAt: '2026-10-18', obligation: 'Require consent.', sourceReference: 'example://source', expectedOutcome: 'require_consent' }
  assert.equal((await configure({ ...config(), requirements: [requirement] })).status, 200)
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policy-catalog/requirements', { query: { institutionId: 'north', organizationId: 'dept' } })).body.coverage, 'defined')
  assert.notEqual((await configure({ ...config(), requirements: [{ ...requirement, approvedBy: 'somebody-else' }] })).status, 200)
  const invalid = policy('invalid', 'north', ['missing'])
  assert.equal((await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy: invalid, changeNote: 'Invalid org.' } })).status, 403)
})

test('scope changes revoke direct lifecycle authority as well as guessed-draft API actions', async () => {
  const h = createHarness()
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: config() } })
  assert.throws(() => h.api.policies.draft({ actor: { id: 'author-1', kind: 'person', roles: ['policy-author'] }, policy: policy('foreign', 'south'), changeNote: 'Foreign scope.' }), { code: 'POLICY_SCOPE_REQUIRED' })
  const foreign = h.api.policies.draft({ actor: { id: 'author-1', kind: 'person', roles: ['policy-author'] }, policy: policy('old-scope', 'north'), changeNote: 'Initially assigned.' })
  const restricted = config(); restricted.assignments[0].organizationIds = ['campus']
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: restricted } })
  for (const action of ['adopt', 'simulate', 'submit', 'publish']) assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${foreign.id}/${action}`, { body: {} })).status, 403)
  assert.equal((await h.call('reviewer-1', 'POST', `/v1/platform/policies/drafts/${foreign.id}/review`, { body: { decision: 'approve', rationale: 'No.' } })).status, 403)
})

test('runtime proposals use administrator-approved organization facts and ignore forged payload scope', async () => {
  const h = createHarness({ seedPolicies: [policy('scoped-consent', 'north')] })
  const configuration = { ...config(), subjectOrganizations: [{ subjectId: 'student-1', organizationId: 'dept' }] }
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration } })).status, 200)
  const made = await h.call('student-1', 'POST', '/v1/records/disclosure', { body: { goal: 'Ask for release.', payload: { policyScope: { organizationId: 'south' } }, facts: { policyScope: { organizationId: 'south' } } } })
  assert.equal(made.status, 409)
  assert.equal(made.body.error.code, 'CONSENT_REQUIRED')
  const stored = h.api.proposals.list().find((p) => p.intent.subject.id === 'student-1')
  assert.ok(stored.decision.requiredConsents.includes('records-release'))
  assert.equal(stored.facts.policyScope.organizationId, 'dept')
  assert.deepEqual(stored.facts.policyScope.ancestorIds, ['campus', 'north'])
  const unknown = await h.call('student-2', 'POST', '/v1/records/disclosure', { body: { goal: 'Ask for release.', facts: { policyScope: { organizationId: 'dept' } } } })
  assert.equal(unknown.status, 403)
  const denied = h.api.proposals.list().find((p) => p.intent.subject.id === 'student-2')
  assert.ok(denied.decision.denials.some((d) => d.code === 'POLICY_SCOPE_MISSING'))
})

test('scoped read controls run at the HTTP boundary before data is returned', async () => {
  const p = policy('scoped-read', 'north')
  p.effect = 'deny'; p.kind = 'eligibility'; p.consentScope = null
  p.appliesTo = { workUnitIds: ['highered.records.transcript'] }
  const h = createHarness({ seedPolicies: [p], apiOptions: { readHandlers: { 'highered.records.transcript': () => ({ privateCanary: 'must-not-return' }) } } })
  const configuration = { ...config(), subjectOrganizations: [{ subjectId: 'student-1', organizationId: 'dept' }] }
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration } })
  const denied = await h.call('student-1', 'GET', '/v1/records/transcript')
  assert.equal(denied.status, 403)
  assert.equal(JSON.stringify(denied.body).includes('must-not-return'), false)
  assert.equal(h.api.audit.query({ type: 'policy.read_denied' }).length, 1)
})

test('policy comparison and replay are server scoped, synthetic by default, and change no operational stores', async () => {
  const h = createHarness({ seedPolicies: [policy('north-rule', 'north'), policy('private-south-rule', 'south')] })
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: config() } })
  const next = policy('north-rule', 'north'); next.effectiveFrom = '2026-12-10'
  const made = await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy: next, changeNote: 'Govern release.' } })
  assert.equal(made.status, 201)
  const id = made.body.draft.id
  // A real case exists, but a policy-author role does not grant access to its facts.
  await h.call('student-1', 'POST', '/v1/records/disclosure', { body: { goal: 'Request release.' } })
  const count = h.api.proposals.list().length
  assert.ok(count > 0)
  const before = JSON.stringify(h.api.proposals.list())
  for (const replay of [false, true]) {
    const sim = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/simulate`, { body: { replay } })
    assert.equal(sim.status, 200)
    assert.equal(sim.body.simulation.summary.replayed, 0)
    assert.doesNotMatch(JSON.stringify(sim.body), /private-south-rule|student-1/)
    assert.ok(sim.body.simulation.analysis.organizationSnapshot.some((o) => o.id === 'dept'))
  }
  const forged = { schemaVersion: POLICY_SCENARIO_VERSION, id: 'forged-scope', at: '2026-12-10', proposal: { steps: [{ workUnitId: 'highered.records.transcript' }] }, context: { policyScope: { institutionId: 'north', organizationId: 'dept', ancestorIds: ['invented'] } } }
  assert.equal((await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/simulate`, { body: { scenarios: [forged] } })).status, 400)
  const compare = await h.call('author-1', 'POST', '/v1/platform/policies/compare', { body: { draftIds: [id], at: '2026-12-10' } })
  assert.equal(compare.status, 200)
  assert.equal(JSON.stringify(h.api.proposals.list()), before)
  assert.equal(h.api.policies.history('north-rule').length, 1)
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/policies/compare', { body: { draftIds: [id], at: '2026-12-10' } })).status, 403)
  // Replay of an author's separately owned request now also needs explicit institution access.
  const control={id:'fixture-access-author',kind:'person',roles:['institution-admin']},independent={id:'fixture-access-reviewer',kind:'person',roles:['policy-reviewer']}
  const access=structuredClone(h.api.institutionAccess.list(control).published.at(-1).policy)
  access.rules.push({id:'explicit-own-request-replay',effect:'allow',principals:{roles:[],actors:['author-1']},scope:{workspaces:[],workUnits:['highered.records.disclosure']},operations:['read','inspect'],subjects:{mode:'any'}})
  const draft=h.api.institutionAccess.draft(control,{policy:access,changeNote:'Permit this actor to read their separately owned disclosure request.'})
  h.api.institutionAccess.review(independent,draft.id,{expectedRevision:draft.revision,rationale:'Independent narrow read grant for replay regression.'})
  h.api.institutionAccess.publish(control,draft.id,{expectedRevision:draft.revision})
  h.api.proposals.draft({ intent: createIntent({ subject: { id: 'student-2', roles: ['student'] }, goal: 'Authorized review.', consentScopes: [], createdAt: '2026-10-18T12:00:00Z' }), agentId: getAgentForWorkUnit('highered.records.disclosure').id, steps: [{ workUnitId: 'highered.records.disclosure', payload: {} }], facts: { requestedBy: { id: 'author-1' }, policyScope: { institutionId: 'north', organizationId: 'dept', ancestorIds: ['campus', 'north'] } }, rationale: 'Requested by the author in a separate domain role.' })
  const permitted = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${id}/simulate`, { body: { replay: true } })
  assert.equal(permitted.status, 200)
  assert.equal(permitted.body.simulation.summary.replayed, 1)
  assert.doesNotMatch(JSON.stringify(permitted.body), /student-1|student-2|proposalId/)
  const restricted = config(); restricted.assignments[0].organizationIds = ['campus']
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: restricted } })
  assert.equal((await h.call('author-1', 'POST', '/v1/platform/policies/compare', { body: { draftIds: [id], at: '2026-12-10' } })).status, 403)
})

test('simulation enforces unreadable baseline controls while redacting their identifiers and traces', async () => {
  const h = createHarness()
  await h.call('admin-1', 'POST', '/v1/platform/policy-catalog/configuration', { body: { configuration: config() } })
  const candidate = policy('scoped-allow', 'north'); candidate.kind = 'autonomy'; candidate.effect = 'allow'; candidate.consentScope = null; candidate.effectiveFrom = '2026-12-10'
  const made = await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy: candidate, changeNote: 'Test complete baseline.' } })
  const expected = { schemaVersion: POLICY_SCENARIO_VERSION, id: 'legacy-consent', at: '2026-12-10', proposal: { steps: [{ workUnitId: 'highered.records.disclosure' }] }, context: { policyScope: { institutionId: 'north', organizationId: 'dept', ancestorIds: ['campus', 'north'] }, actor: { roles: [] }, consent: { scopes: [] } }, expected: { outcome: 'require_consent' } }
  const sim = await h.call('author-1', 'POST', `/v1/platform/policies/drafts/${made.body.draft.id}/simulate`, { body: { scenarios: [expected] } })
  assert.equal(sim.status, 200)
  const report = sim.body.simulation.analysis
  assert.equal(report.results[0].after.outcome, 'require_consent')
  assert.equal(report.results[0].expectedMet, true)
  assert.ok(report.results[0].trace.some((t) => t.policyId === 'restricted-control'))
  assert.doesNotMatch(JSON.stringify(report), /t\.disclosure-consent|t\.advisor|t\.ai-may-prepare/)
})

test('an author cannot replace a broader published policy by reusing its id in a writable child scope',async()=>{
 const h=createHarness({seedPolicies:[policy('protected-lineage','north',['north'])]})
 const configuration=config();configuration.assignments[0].organizationIds=['campus']
 assert.equal((await h.call('admin-1','POST','/v1/platform/policy-catalog/configuration',{body:{configuration}})).status,200)
 const candidate=policy('protected-lineage','north',['campus'])
 const denied=await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:candidate,changeNote:'Cannot retire the parent rule through an owned child.'}})
 assert.equal(denied.status,403)
 assert.equal((await h.call('author-1','POST','/v1/platform/policies/drafts',{body:{policy:policy('separate-child','north',['campus']),changeNote:'An independent owned child policy.'}})).status,201)
 const catalog=(await h.call('author-1','GET','/v1/platform/policy-catalog')).body
 assert.equal(catalog.rows.find(p=>p.id==='protected-lineage').capabilities.write,false)
})

// Step 8.20.7: a finding record carries the frameworks and source references of its policy, never anything else from the metadata.
test('findingScope carries frameworks and source references without the approver', async () => {
  const { createMemoryStorage } = await import('@highered/demo-state')
  const { createPolicyCatalog } = await import('./policy-catalog.js')
  const catalog = createPolicyCatalog({ storage: createMemoryStorage(), policies: { listPublished: () => [], history: () => [] } })
  const scope = catalog.findingScope({ metadata: metadata() })
  assert.deepEqual(scope.frameworks, ['ferpa'])
  assert.deepEqual(scope.sources, [{ id: 'source', reference: 'example://approved-source', section: '1' }])
  assert.equal(JSON.stringify(scope).includes('admin-1'), false)
  assert.deepEqual(catalog.findingScope({}), {})
})
