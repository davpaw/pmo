import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { applicantModule, applicantResources } from './index.js'
const response = (body, status = 200) => ({ status, json: async () => body })
const rig = (routes = {}, actor = { id: 'server-applicant', roles: ['student'] }) => {
  const calls = []
  const store = createHost({ modules: [applicantModule], platform: { url: 'https://college.example', fetchImpl: async (url, options = {}) => {
    const path = new URL(url).pathname, method = options.method || 'GET'
    calls.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined })
    if (path === '/v1/platform/auth/session') return actor === 401 ? response({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401) : response({ actor })
    const value = routes[method + ' ' + path] ?? routes[path] ?? (path === '/v1/platform/notifications/inbox' ? { notices: [{ id: 'private-notice', readAt: null }], total: 1 } : { data: { found: true, applicationId: 'server-application', status: 'open', revision: 'server-revision' } })
    const resolved = typeof value === 'function' ? await value(options) : value
    return Array.isArray(resolved) ? response(resolved[1], resolved[0]) : response(resolved)
  } } })
  return { store, calls, writes: () => calls.filter(call => call.method !== 'GET') }
}
const page = store => renderAppHtml(store.getState(), store.meta)
const submit = (store, operation, values = {}) => store.meta.bindings.submit['applicant-proposal'](store, { dataset: { operation }, elements: { namedItem: name => ({ value: values[name] || '' }) } })
const seeds = /Sofia Alvarez|Alex Rivera|AP-00|Fixture data|submit-application|respond-aid/

test('configured Applicant reads server lifecycle resources, without local actions or seeded state', async () => {
  const { store, calls, writes } = rig(); await store.ready
  assert.equal(store.getState().role, 'applicant')
  assert.match(page(store), /server-application/); assert.doesNotMatch(page(store), seeds)
  for (const action of ['submitApplication', 'acceptOffer', 'respondAid', 'register', 'markNoticesRead']) assert.equal(store[action], undefined)
  assert.ok(applicantResources.journey.every(resource => calls.some(call => call.path === resource.path)))
  assert.equal(writes().length, 0)
})
test('missing, partial, refused and unavailable reads never offer or submit an offer decision', async () => {
  for (const value of [[200, { data: { found: false, notLoaded: true } }], [200, { data: { partial: true } }], [403, { error: { code: 'FORBIDDEN' } }], [501, { error: { code: 'NOT_IMPLEMENTED' } }], [503, { error: { code: 'UNAVAILABLE' } }]]) {
    const { store, writes } = rig({ '/v1/enrollment/offer': value }); await store.ready
    assert.doesNotMatch(page(store), /data-operation="acceptOffer"|data-operation="declineOffer"/)
    assert.equal((await submit(store, 'acceptOffer', { rationale: 'Accept this offer.' })).code, 'NOT_READY')
    assert.equal(writes().length, 0); assert.doesNotMatch(page(store), seeds)
  }
  const expired = rig({}, 401); await expired.store.ready; assert.equal(expired.store.getState().actor, null)
  const denied = rig({}, { id: 'staff', roles: ['department-admin'] }); await denied.store.ready
  assert.equal((await submit(denied.store, 'acceptOffer', { rationale: 'A reason.' })).code, 'NOT_READY'); assert.equal(denied.writes().length, 0)
})
test('an offer response is one server proposal, not a local acceptance; unknown actions cannot escape', async () => {
  const { store, writes } = rig({ 'POST /v1/enrollment/acceptance': [202, { proposal: { id: 'server-proposal', status: 'awaiting_approval' } }] }); await store.ready
  const first = await submit(store, 'acceptOffer', { rationale: 'Accept the recorded offer.' })
  assert.equal(first.body.proposal.id, 'server-proposal')
  assert.equal(await submit(store, 'acceptOffer', { rationale: 'Accept the recorded offer.' }), first)
  assert.equal(writes().length, 1); assert.deepEqual(writes()[0].body.payload, { decision: 'accept', expectedRevision: 'server-revision' })
  assert.match(page(store), /server-proposal|awaiting_approval/)
  assert.equal(store.getState().resources['enrollment.offer'].data.data.status, 'open')
  assert.equal((await submit(store, 'submitApplication', { rationale: 'New application.' })).code, 'NOT_READY')
  store.setConnection(false)
  assert.equal((await submit(store, 'declineOffer', { rationale: 'Decline instead.' })).code, 'NOT_READY'); assert.equal(writes().length, 1)
})
test('a known missing document can request evidence review without a local receipt or completion', async () => {
  const { store, writes } = rig({ '/v1/admissions/application-status': { data: { found: true, applicationId: 'server-application', revision: 'server-revision', missing: ['transcript'] } }, 'POST /v1/admissions/document-submission': [202, { proposal: { id: 'evidence-proposal', status: 'awaiting_approval' } }] }); await store.ready
  assert.match(page(store), /data-operation="uploadItem"/)
  assert.equal((await submit(store, 'uploadItem', { evidenceRef: 'existing-evidence', rationale: 'Review my transcript reference.' })).status, 202)
  assert.deepEqual(writes()[0].body.payload, { evidenceRef: 'existing-evidence', expectedRevision: 'server-revision' })
  assert.deepEqual(store.getState().resources['admissions.application-status'].data.data.missing, ['transcript'])
})
test('notices do not read administrative delivery logs or recreate the local notice list; shared preferences remain effective', async () => {
  const { store, calls } = rig(); await store.ready; store.navigate('notices'); await new Promise(resolve => setTimeout(resolve, 0))
  assert.match(page(store), /Private decision notices/)
  assert.ok(calls.some(call => call.path === '/v1/platform/notifications/inbox'))
  assert.ok(!calls.some(call => call.path === '/v1/platform/notifications'))
  store.setPreferences({ language: 'es-US', locale: 'es-ES', textSize: 1.25, reducedMotion: true })
  assert.match(page(store), /Avisos privados/); assert.equal(store.getState().preferences.textSize, 1.25)
  store.navigate('journey'); await new Promise(resolve => setTimeout(resolve, 0))
  assert.match(page(store), /label for="applicant-reason-acceptOffer"/); assert.match(page(store), /Enviar solicitud/)
})

test('a refused server proposal remains a refusal with no local lifecycle outcome', async () => {
  const { store, writes } = rig({ 'POST /v1/enrollment/acceptance': [403, { error: { code: 'POLICY_DENIED' } }] }); await store.ready
  const refused = await submit(store, 'acceptOffer', { rationale: 'Please review my acceptance.' })
  assert.equal(refused.status, 403)
  assert.match(page(store), /POLICY_DENIED/)
  assert.equal(store.getState().resources['enrollment.offer'].data.data.status, 'open')
  assert.equal(writes().length, 1)
})

test('record numbers, declared currency and dates follow shared locale preferences without changing server values', async () => {
 const { store } = rig({ '/v1/enrollment/offer': { data: { found: true, currency: 'USD', depositCents: 123456, deadline: '2026-12-05' } } }); await store.ready
 assert.match(page(store), /\$1,234\.56/)
 store.setPreferences({ language: 'es-US', locale: 'de-DE' })
 assert.match(page(store), /1\.234,56/); assert.match(page(store), /05\.12\.2026/)
 assert.equal(store.getState().resources['enrollment.offer'].data.data.depositCents, 123456)
})


test('only a confirmed absent application offers initial submission, with its observed revision', async () => {
 const { store, writes } = rig({ '/v1/admissions/application-status': { data: { found: false, revision: 'absent' } }, 'POST /v1/admissions/application-submit': [202, { proposal: { id: 'initial-proposal', status: 'awaiting_approval' } }] }); await store.ready
 assert.match(page(store), /data-operation="submitApplication"/)
 assert.equal((await submit(store, 'submitApplication', { term: 'F26', intendedMajor: 'CS', evidenceRef: 'evidence-reference', rationale: 'Submit the reviewed application.' })).status, 202)
 assert.equal(writes()[0].body.payload.expectedRevision, 'absent')
 assert.equal(writes()[0].body.payload.term, 'F26')
 assert.equal(store.getState().resources['admissions.application-status'].data.data.found, false)
})
test('whole-package response and private read receipts send guarded requests without local outcomes', async () => {
 const { store, writes } = rig({ 'POST /v1/student-aid/package-response': [202, { proposal: { id: 'package-proposal', status: 'awaiting_approval' } }], 'POST /v1/platform/notifications/inbox/private-notice/read': { ok: true } }); await store.ready
 assert.equal((await submit(store, 'respondAid', { aidYear: '2026-27', decision: 'accept', rationale: 'Accept this entire package.' })).status, 202)
 assert.equal(writes()[0].body.payload.expectedRevision, 'server-revision')
 store.navigate('notices'); await new Promise(resolve => setTimeout(resolve, 0))
 assert.match(page(store), /data-action="applicant-notice-read"/)
 assert.equal((await store.meta.bindings.click['applicant-notice-read'](store, { dataset: { id: 'another-person-notice' } })).code, 'NOT_READY')
 await store.meta.bindings.click['applicant-notice-read'](store, { dataset: { id: 'private-notice' } })
 assert.equal(writes().at(-1).path, '/v1/platform/notifications/inbox/private-notice/read')
 assert.equal(store.getState().resources['applicant-notification-preferences'].data.notices[0].readAt, null)
})
