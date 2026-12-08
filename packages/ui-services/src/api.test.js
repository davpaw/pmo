import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { supportCoachModule, idOfficeModule, departmentAdminModule, accessAdminModule } from './index.js'
const modules = { 'support-coach': supportCoachModule, 'id-office': idOfficeModule, 'department-admin': departmentAdminModule, 'access-admin': accessAdminModule }
const authority = { 'support-coach': 'support-coach', 'id-office': 'id-office', 'department-admin': 'department-admin', 'access-admin': 'access-admin' }
const reads = { 'support-coach': ['/v1/support/case-status', 'highered.support.case-status'], 'id-office': ['/v1/identity/credential-status', 'highered.identity.credential-status'], 'department-admin': ['/v1/people/profile', 'highered.people.profile'], 'access-admin': ['/v1/people/profile', 'highered.people.profile'] }
const response = (body, status = 200) => ({ status, json: async () => body })
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
const page = store => renderAppHtml(store.getState(), store.meta)
const rig = (role, routes = {}, actor = { id: 'server-person', roles: [authority[role]] }) => {
 const calls = []
 const store = createHost({ modules: [modules[role]], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const path = new URL(url).pathname, method = options.method || 'GET'; calls.push({ path, method, query: new URL(url).searchParams, body: options.body && JSON.parse(options.body) })
  if (path === '/v1/platform/auth/session') return actor === 401 ? response({ error: { code: 'SESSION_EXPIRED' } }, 401) : response({ actor })
  const value = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/inbox' ? { queue: [], recent: [] } : path === '/v1/platform/proposals' ? { proposals: [] } : path === reads[role][0] ? { workUnitId: reads[role][1], data: { found: true, id: 'record-person', status: 'replacement-pending', access: [{ system: 'housing', state: 'pending' }], cases: [{ id: 'case-current', status: 'open' }], sharing: { mayShare: true }, assignments: [] } } : { data: { routing: { open: 2, readyToRoute: 'fewer than 5' }, queue: { printing: 'fewer than 5' }, waits: { production: { recorded: false } }, entries: [], rule: { intervalDays: 90, graceDays: 7 }, schedule: [], raw: 'PRIVATE-CANARY' } })
  return Array.isArray(value) ? response(value[1], value[0]) : response(value)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const lookup = async store => store.meta.bindings.submit['services-lookup'](store, form({ subject: 'record-person', accessReason: 'Review assigned service record' }))
const operations = { 'support-coach': ['support.case-route', { caseId: 'case-current' }], 'id-office': ['student-id.card-advance', { to: 'printing', evidenceRef: 'production-evidence' }], 'department-admin': ['people.role-request', { role: 'advisor', scope: 'Science', action: 'grant' }], 'access-admin': ['people.role-decision', { assignmentId: 'owner-assignment-reference', decision: 'approve' }] }
for (const role of Object.keys(modules)) {
 test(`${role} uses authorized server reads and a governed request without local service actions`, async () => {
  const [operation, fields] = operations[role], path = role === 'id-office' ? '/v1/identity/card-advance' : `/v1/${operation.replace('.', '/')}`
  const { store, calls, writes } = rig(role, { ['POST ' + path]: [202, { proposal: { id: 'server-request', status: 'awaiting_approval' } }] }); await store.ready
  assert.doesNotMatch(page(store), /PRIVATE-CANARY/)
  for (const action of ['setSupportRule', 'setIssueRule', 'requestRole', 'setReviewRule', 'openReview']) assert.equal(store[action], undefined)
  assert.equal((await store.meta.bindings.submit['services-request'](store, form({ rationale: 'Review current evidence.', ...fields }, { operation }))).code, 'NOT_READY')
  await lookup(store)
  assert.ok(calls.some(call => call.path === reads[role][0] && call.query.get('subject') === 'record-person' && call.query.get('accessReason') === 'Review assigned service record'))
  assert.match(page(store), /data-form="services-request"/)
  const input = form({ rationale: 'Review current evidence.', ...fields }, { operation }), binding = store.meta.bindings.submit['services-request']
  const first = await binding(store, input), again = await binding(store, input)
  assert.equal(first.status, 202); assert.equal(again.code, 'NOT_READY'); assert.equal(writes().length, 1)
  assert.equal(writes()[0].body.subject, 'record-person'); assert.deepEqual(writes()[0].body.payload, fields)
  assert.match(page(store), /server-request|awaiting_approval/)
  store.setConnection(false); assert.equal((await binding(store, input)).code, 'NOT_READY'); assert.equal(writes().length, 1)
 })
}
test('case consent and the current case are required; a coach cannot submit a People or card command', async () => {
 const { store, writes } = rig('support-coach'); await store.ready; await lookup(store)
 const binding = store.meta.bindings.submit['services-request']
 assert.equal((await binding(store, form({ caseId: 'foreign-case', rationale: 'Route this case.' }, { operation: 'support.case-route' }))).code, 'CASE_CHANGED')
 assert.equal((await binding(store, form({ rationale: 'A reason.' }, { operation: 'people.role-decision' }))).code, 'NOT_READY')
 const denied = rig('support-coach', { '/v1/support/case-status': { workUnitId: reads['support-coach'][1], data: { found: true, cases: [{ id: 'case-current', status: 'open' }], sharing: { mayShare: false } } } }); await denied.store.ready; await lookup(denied.store)
 assert.equal((await denied.store.meta.bindings.submit['services-request'](denied.store, form({ caseId: 'case-current', rationale: 'Route this case.' }, { operation: 'support.case-route' }))).code, 'CONSENT_REQUIRED')
 assert.equal(writes().length, 0); assert.equal(denied.writes().length, 0)
})
test('failed, missing, partial, expired and denied reads never submit service commands or reveal demonstration records', async () => {
 for (const value of [[200, { data: { found: false, notLoaded: true } }], [200, { data: { partial: true } }], [403, { error: { code: 'FORBIDDEN' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }], [503, { error: { code: 'UNAVAILABLE' } }]]) {
  const { store, writes } = rig('id-office', { '/v1/identity/credential-status': value }); await store.ready; await lookup(store)
  assert.equal((await store.meta.bindings.submit['services-request'](store, form({ summary: 'Replacement required.', rationale: 'Review replacement.' }, { operation: 'student-id.replacement' }))).code, 'NOT_READY'); assert.equal(writes().length, 0)
 }
 for (const actor of [401, { id: 'student', roles: ['student'] }]) {
  const { store, writes } = rig('department-admin', {}, actor); await store.ready
  assert.equal((await lookup(store)).code, 'ROLE_REQUIRED'); assert.equal(writes().length, 0)
 }
})
test('review uses the current relevant proposal and execution retains a server MFA refusal', async () => {
 const proposal = { id: 'role-review', status: 'approved', revision: 'server-r1', workUnitIds: ['highered.people.role-request'] }
 const { store, writes } = rig('access-admin', { '/v1/platform/inbox': { queue: [], recent: [proposal] }, 'POST /v1/platform/proposals/role-review/execute': [403, { error: { code: 'STEP_UP_REQUIRED' } }] }); await store.ready
 assert.match(page(store), /data-form="services-decision" data-id="role-review" data-revision="server-r1" data-resource="services-inbox"[^>]*>[^]*name="operation" value="execute"/)
 const binding = store.meta.bindings.submit['services-decision'], input = form({}, { id: proposal.id, revision: proposal.revision, resource: 'services-inbox' })
 assert.equal((await binding(store, form({}, { ...input.dataset, revision: 'old' }), { submitter: { value: 'execute' } })).code, 'PROPOSAL_CHANGED')
 assert.equal((await binding(store, input, { submitter: { value: 'execute' } })).status, 403)
 assert.equal(writes().length, 1); assert.match(page(store), /STEP_UP_REQUIRED/)
})
test('Services preserves shared language/locale preferences and labels its unavailable configuration operations', async () => {
 const { store } = rig('id-office'); await store.ready
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /edición de reglas|La edición/)
 await lookup(store)
 assert.match(page(store), /Referencia de evidencia|Registrar etapa real de producción/)
 assert.equal(store.getState().preferences.textSize, 1.25)
})
