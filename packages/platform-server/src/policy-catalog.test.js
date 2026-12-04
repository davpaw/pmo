import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, POLICY_METADATA_VERSION } from '../../../src/contracts/policy.js'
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
