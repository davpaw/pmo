import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { aidReviewerModule, aidDirectorModule, accountsModule } from './index.js'
const modules = [aidReviewerModule, aidDirectorModule, accountsModule]
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (roles = ['financial_aid_reviewer'], routes = {}) => {
 const calls = []
 const store = createHost({ modules, platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const u = new URL(url), path = u.pathname + u.search, method = options.method || 'GET'; calls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined })
  if (u.pathname === '/v1/platform/auth/session') return response({ actor: { id: 'money-person', roles } })
  let value = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/inbox' ? { queue: [], recent: [] } : path === '/v1/platform/proposals' ? { proposals: [] } : path === '/v1/finances/reconciliation' ? { data: { found: true, accounts: 12345, ledger: { balanceCents: 123456, currency: 'USD' } } } : { data: { found: false } })
  if (typeof value === 'function') value = await value(options)
  return Array.isArray(value) ? response(value[1], value[0]) : response(value)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
const submit = (store, binding, values, data = {}, action) => store.meta.bindings.submit[binding](store, form(values, data), { submitter: { value: action } })
const page = store => renderAppHtml(store.getState(), store.meta)
const wait = () => new Promise(resolve => setTimeout(resolve, 0))
const seed = /Sofia Alvarez|Alex Rivera|Fixture data|data-form="plan-terms"|data-form="impact-gate"/
const proposal = extra => ({ id: 'server-rule', revision: 'r1', status: 'awaiting_approval', workUnitIds: ['highered.aid-eligibility.rule-simulation'], ...extra })

test('each connected money role reads server resources without local account/rule actions or role switching', async () => {
 for (const role of ['financial_aid_reviewer', 'aid-director', 'student-accounts']) {
  const { store, writes } = rig([role]); await store.ready
  assert.doesNotMatch(page(store), seed)
  for (const action of ['previewEligibility', 'requestEligibilityRule', 'setImpactGate', 'setPlanTerms', 'checkPlanRequest']) assert.equal(store[action], undefined)
  assert.equal(writes().length, 0)
  assert.equal(store.setRole(role === 'student-accounts' ? 'aid-director' : 'student-accounts').ok, false)
 }
})
test('record lookup requires the route, person reference and reason, and sends no arbitrary balance', async () => {
 const { store, calls, writes } = rig(['student-accounts']); await store.ready; store.navigate('plan-check'); await wait()
 assert.equal((await submit(store, 'money-lookup', { kind: 'finances.plan-request-check', subject: 'person-1' })).code, 'INVALID_INPUT')
 await submit(store, 'money-lookup', { kind: 'finances.plan-request-check', subject: 'person-1', accessReason: 'Review this account', installments: '4', balance: '99999999' })
 const lookup = calls.find(call => call.path.startsWith('/v1/finances/plan-request-check?'))
 assert.ok(lookup); const url = new URL(lookup.path, 'https://college.example')
 assert.equal(url.searchParams.get('subject'), 'person-1'); assert.equal(url.searchParams.get('accessReason'), 'Review this account'); assert.equal(url.searchParams.get('installments'), '4'); assert.equal(url.searchParams.has('balance'), false)
 assert.equal((await submit(store, 'money-lookup', { kind: 'student-aid.multi-year-plan', subject: 'person-1', accessReason: 'Review aid' })).code, 'INVALID_INPUT')
 assert.equal(writes().length, 0)
})
test('reviewer rule simulations are server proposals and duplicate submissions retain their id', async () => {
 const { store, writes } = rig(undefined, { 'POST /v1/aid-eligibility/rule-simulation': [202, { proposal: proposal() }] }); await store.ready
 const values = { minGpa: '2.1', minPace: '67', rationale: 'Review the measured threshold impact.' }
 const first = await submit(store, 'money-rule', values)
 assert.equal(first.body.proposal.id, 'server-rule'); assert.equal(await submit(store, 'money-rule', values), first)
 assert.equal(writes().length, 1); assert.deepEqual(writes()[0].body.payload, { rule: { minGpa: 2.1, minPace: 67 } })
 assert.match(page(store), /server-rule/); assert.equal(store.getState().eligibilityPreview, undefined)
 store.setConnection(false); assert.equal((await submit(store, 'money-rule', values)).code, 'NOT_READY')
})
test('partial, denied, not-loaded and expired request lists never enable or send a rule change', async () => {
 for (const value of [[200, { partial: true, proposals: [] }], [200, { data: { loaded: false } }], [200, { data: { found: false, notLoaded: true } }], [403, { error: { code: 'FORBIDDEN' } }], [401, { error: { code: 'AUTHENTICATION_REQUIRED' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }]]) {
  const { store, writes } = rig(undefined, { '/v1/platform/proposals': value }); await store.ready
  assert.doesNotMatch(page(store), /data-form="money-rule"/); assert.doesNotMatch(page(store), seed)
  assert.equal((await submit(store, 'money-rule', { minGpa: '2', minPace: '67', rationale: 'A reason.' })).code, 'NOT_READY'); assert.equal(writes().length, 0)
 }
})
test('director decisions require the current matching request and execution preserves a server step-up refusal', async () => {
 let current = proposal()
 const { store, writes } = rig(['aid-director'], { '/v1/platform/inbox': () => ({ queue: current.status === 'awaiting_approval' ? [current, proposal({ id: 'foreign', workUnitIds: ['highered.finances.payment-plan'] })] : [], recent: current.status === 'approved' ? [current] : [] }), 'POST /v1/platform/proposals/server-rule/approve': () => { current = proposal({ revision: 'r2', status: 'approved' }); return { proposal: current } }, 'POST /v1/platform/proposals/server-rule/execute': [403, { error: { code: 'STEP_UP_REQUIRED' } }] }); await store.ready
 const values = { rationale: 'Reviewed the recorded impact.' }
 assert.doesNotMatch(page(store), />foreign</)
 assert.equal((await submit(store, 'money-decision', values, { id: current.id, revision: 'old' }, 'approve')).code, 'PROPOSAL_CHANGED')
 assert.equal((await submit(store, 'money-decision', values, { id: current.id, revision: 'r1' }, 'approve')).status, 200)
 assert.equal((await submit(store, 'money-decision', values, { id: current.id, revision: 'r1' }, 'reject')).code, 'PROPOSAL_CHANGED')
 assert.equal((await submit(store, 'money-decision', values, { id: current.id, revision: 'r2' }, 'execute')).body.error.code, 'STEP_UP_REQUIRED')
 assert.equal(writes().length, 2); assert.match(page(store), /STEP_UP_REQUIRED/); assert.equal(current.status, 'approved')
 assert.equal((await submit(store, 'money-rule', { minGpa: '2', minPace: '67', rationale: 'A reason.' })).code, 'NOT_READY')
})
test('reconciliation projects aggregates only, suppresses small counts and formats amounts using declared currency', async () => {
 const { store } = rig(['student-accounts'], { '/v1/finances/reconciliation': { data: { found: true, accounts: 12345, accountsWithExceptions: 2, ledger: { currency: 'USD', balanceCents: 123456, names: ['PRIVATE CANARY'] }, byKind: { mismatch: { accounts: 1, differenceCents: 25, studentIds: ['PRIVATE ID'] } }, students: [{ name: 'PRIVATE STUDENT' }] } } }); await store.ready
 assert.match(page(store), /fewer than 5/); assert.match(page(store), /\$1,234\.56/); assert.doesNotMatch(page(store), /PRIVATE CANARY|PRIVATE ID|PRIVATE STUDENT/)
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /12\.345/); assert.match(page(store), /1\.234,56/); assert.match(page(store), /menos de 5/)
 store.navigate('plan-terms'); await wait(); assert.match(page(store), /La edición de límites/); assert.doesNotMatch(page(store), /data-form="plan-terms"/)
})
test('connected, the reviewer Impact gate screen defines at risk and says what the server does not send, with no note or limit controls', async () => {
 const { store, writes } = rig(); await store.ready; store.navigate('impact-gate'); await wait()
 const out = page(store)
 assert.match(out, /data-limit-scope/)
 assert.match(out, /does not send this screen the aid director’s limit or the preview numbers/)
 assert.doesNotMatch(out, /data-gate-note|data-gate-fit|gate-note-ask|data-form="impact-gate"/)
 for (const action of ['sendGateNote', 'askSendGateNote', 'cancelGateNote']) assert.equal(store[action], undefined)
 store.setPreferences({ language: 'es-US', locale: 'es-US' })
 assert.match(page(store), /no envía a esta pantalla el límite del director/)
 assert.equal(writes().length, 0)
})
test('connected, the Accounts screen shows only the platform aggregates, says ageing and trend need the platform, and links to the reason-gated lookup', async () => {
 const { store, writes } = rig(['student-accounts']); await store.ready
 const out = page(store)
 assert.match(out, /data-accounts-scope/)
 assert.match(out, /appear only when the platform supplies them/)
 assert.match(out, /data-route="plan-check" data-count-link="lookup"/)
 assert.doesNotMatch(out, /data-accounts-ageing|data-bucket/)
 store.setPreferences({ language: 'es-US', locale: 'es-US' })
 assert.match(page(store), /solo cuando la plataforma los envía/)
 assert.equal(writes().length, 0)
})
