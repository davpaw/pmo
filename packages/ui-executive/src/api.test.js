import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { executiveModule } from './index.js'
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (routes = {}, actor = { id: 'server-executive', roles: ['executive'] }) => {
 const calls = []
 const store = createHost({ modules: [executiveModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
  const path = new URL(url).pathname, method = options.method || 'GET'
  calls.push({ path, method, body: options.body && JSON.parse(options.body) })
  if (path === '/v1/platform/auth/session') return actor === 401 ? response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) : response({ actor })
  const body = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/proposals' ? { proposals: [] } : { data: { found: true, title: 'Server enrollment', columns: [{ id: 'headcount', label: 'Headcount', kind: 'metric' }], rows: [{ dims: { term: 'F26', name: 'private-person' }, values: { headcount: 2, studentId: 'private-person' }, sizes: { headcount: 2 }, suppressed: { headcount: true }, basis: { headcount: 'observed' } }], asOf: '2026-12-05' } })
  return Array.isArray(body) ? response(body[1], body[0]) : response(body)
 } } })
 return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const page = store => renderAppHtml(store.getState(), store.meta)
const form = (values, dataset = {}) => ({ dataset, elements: { namedItem: name => ({ value: values[name] || '' }) } })
const openSubscriptions = async store => { store.navigate('report-subscriptions'); await new Promise(resolve => setTimeout(resolve, 0)) }
const values = { reportId: 'published-report', operation: 'subscribe', channel: 'inbox', rationale: 'Follow the published enrollment report.' }

test('configured Executive reads only server aggregates, preserves suppression and has no local scenario actions', async () => {
 const { store, writes } = rig(); await store.ready
 assert.match(page(store), /Server enrollment|Hidden/)
 assert.doesNotMatch(page(store), /private-person|Expected enrolled|Move the aid|data-change="scenario"/)
 assert.match(page(store), /Forecast assumptions and capacity interventions have no connected operation/)
 assert.equal(store.setScenario, undefined); assert.equal(store.proposeIntervention, undefined)
 assert.equal(writes().length, 0)
 store.setPreferences({ language: 'es-US', locale: 'de-DE', textSize: 1.25, reducedMotion: true })
 assert.match(page(store), /Oculto/); assert.match(page(store), /05.12.2026/)
})
test('subscriptions create one governed request and never claim delivery before server execution', async () => {
 const { store, writes } = rig({ 'POST /v1/reports/report-subscription': [202, { proposal: { id: 'subscription-request', status: 'awaiting_approval' } }] }); await store.ready; await openSubscriptions(store)
 assert.match(page(store), /data-action="subscription-wizard-start"/); assert.doesNotMatch(page(store), /data-form="executive-subscription"|name="reportId"/)
 const binding = store.meta.bindings.submit['executive-subscription']
 const first = await binding(store, form(values)), again = await binding(store, form(values))
 assert.equal(first, again); assert.equal(writes().length, 1)
 assert.deepEqual(writes()[0].body.payload, { reportId: 'published-report', action: 'subscribe', channel: 'inbox' })
 assert.match(page(store), /subscription-request|awaiting_approval/)
 assert.match(page(store), /does not confirm a message was delivered/)
 assert.equal((await binding(store, form({ ...values, channel: 'sms' }))).code, 'INVALID_INPUT')
})
test('failed, incomplete, missing and denied server reads cannot submit a subscription or reveal demonstration data', async () => {
 for (const read of [[200, { data: { partial: true } }], [200, { data: { notLoaded: true, found: false } }], [403, { error: { code: 'FORBIDDEN' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }], [503, { error: { code: 'UNAVAILABLE' } }]]) {
  const { store, writes } = rig({ '/v1/platform/proposals': read }); await store.ready; await openSubscriptions(store)
  assert.equal((await store.meta.bindings.submit['executive-subscription'](store, form(values))).code, 'NOT_READY')
  assert.equal(writes().length, 0); assert.doesNotMatch(page(store), /Enrollment outlook · Weekly|Expected enrolled/)
 }
 for (const actor of [401, { id: 'student', roles: ['student'] }]) {
  const { store, writes } = rig({}, actor); await store.ready
  assert.equal((await store.meta.bindings.submit['executive-subscription'](store, form(values))).code, 'NOT_READY'); assert.equal(writes().length, 0)
 }
})
test('execution requires a fresh approved subscription and retains server refusal with no local outcome', async () => {
 const item = { id: 'approved-subscription', status: 'approved', revision: 'server-r1', workUnitIds: ['highered.reports.report-subscription'] }
 const { store, writes } = rig({ '/v1/platform/proposals': { proposals: [item] }, 'POST /v1/platform/proposals/approved-subscription/execute': [403, { error: { code: 'STEP_UP_REQUIRED' } }] }); await store.ready; await openSubscriptions(store)
 const binding = store.meta.bindings.submit['executive-execute']
 assert.equal((await binding(store, form({}, { id: item.id, revision: 'old' }))).code, 'PROPOSAL_CHANGED')
 const result = await binding(store, form({}, { id: item.id, revision: item.revision }))
 assert.equal(result.status, 403); assert.match(page(store), /STEP_UP_REQUIRED/)
 assert.equal(store.getState().resources['executive-requests'].data.proposals[0].status, 'approved')
 assert.equal(writes().length, 1)
 store.setConnection(false)
 assert.equal((await binding(store, form({}, { id: item.id, revision: item.revision }))).code, 'PROPOSAL_CHANGED')
})
