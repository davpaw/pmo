import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createLifecycleApi, lifecycleResources, LIFECYCLE_API_UNAVAILABLE } from './api.js'

test('lifecycle resources are registered reads and unimplemented local transitions are explicit', () => {
  assert.equal(lifecycleResources['enrollment.matriculation'].path, '/v1/enrollment/matriculation')
  assert.equal(createLifecycleApi({ actions: ['submitApplication'] }).allows('/v1/admissions/application-submit', 'POST'), true)
  assert.throws(() => createLifecycleApi({ actions: ['unknown'] }))
})
test('a request sends a proposal once, preserves the server response and does not mutate a lifecycle state', async () => {
  let calls = 0
  const domain = createLifecycleApi({ actions: ['acceptOffer'] })
  const store = { getState: () => ({ actor: { id: 'a' } }), async change(path, body) { calls++; assert.equal(path, '/v1/enrollment/acceptance'); assert.equal(body.payload.decision, 'accept'); return { status: 202, body: { proposal: { id: 'server-1', status: 'awaiting_approval' } } } } }
  const results = await Promise.all([domain.submit(store, 'acceptOffer', { rationale: 'Reviewed offer', expectedRevision: 'seen-revision' }), domain.submit(store, 'acceptOffer', { rationale: 'Reviewed offer', expectedRevision: 'seen-revision' })])
  assert.equal(calls, 1)
  assert.equal(results[0].body.proposal.id, 'server-1')
  assert.deepEqual(results[0], results[1])
  assert.equal(domain.allows('/v1/platform/recover', 'POST'), false)
})
test('denied and uncertain writes remain refusals and are not replayed', async () => {
  for (const status of [0, 403, 409]) {
    let calls = 0
    const domain = createLifecycleApi({ actions: ['acceptOffer'] })
    const store = { getState: () => ({ actor: { id: 'a' } }), change: async () => { calls++; return { status, body: { error: { code: 'REFUSED' } } } } }
    assert.equal((await domain.submit(store, 'acceptOffer', { rationale: 'Review acceptance', expectedRevision: 'seen-revision' })).status, status)
    await domain.submit(store, 'acceptOffer', { rationale: 'Review acceptance', expectedRevision: 'seen-revision' })
    assert.equal(calls, 1)
  }
})
test('forms have labels, reasons and explicit unavailable wording; server values are escaped', () => {
  const domain = createLifecycleApi({ actions: ['acceptOffer'], unavailable: ['setNoticePref'] })
  const markup = toHtml(domain.render('enrollment.offer', { data: { name: '<script>bad</script>', revision: 'seen-revision' } }))
  assert.match(markup, /&lt;script&gt;/)
  assert.match(markup, /data-action="lifecycle-wizard-start"/)
  assert.match(markup, /<input type="hidden" name="expectedRevision" value="seen-revision"/)
  assert.doesNotMatch(markup, /<textarea|<form class="card" data-form="lifecycle-proposal"/)
  assert.match(markup, /platform notification preferences/)
  assert.match(markup, /Approval and execution are separate/)
})


test('observed submissions refuse stale, missing and changed records and preserve staff lookup context', async () => {
 const domain = createLifecycleApi({ actions: ['releaseAid', 'clearHold'] })
 const actor = { id: 'aid-reviewer' }, writes = []
 const state = { actor, identity: { status: 'loaded' }, connection: { online: true }, resources: {}, detail: { status: 'loaded', data: { workUnitId: 'highered.student-aid.aid-summary', data: { revision: 'award-r1', awards: [] } } } }
 const store = { getState: () => state, loadDetail: async () => {}, change: async (path, body) => { writes.push({ path, body }); return { status: 202 } } }
 const values = { subject: 'person-a', accessReason: 'Review current awards', expectedRevision: 'award-r1', aidYear: '2026-27', decision: 'hold', evidenceRef: 'review-evidence', rationale: 'Hold pending office review.' }
 assert.equal((await domain.submitObserved(store, 'releaseAid', values)).code, 'ACCESS_REASON_REQUIRED')
 await domain.loadRecord(store, '/v1/student-aid/aid-summary', values.subject, values.accessReason)
 assert.equal((await domain.submitObserved(store, 'releaseAid', { ...values, expectedRevision: 'old' })).code, 'RECORD_CHANGED')
 assert.equal((await domain.submitObserved(store, 'releaseAid', { ...values, subject: 'person-b' })).code, 'ACCESS_REASON_REQUIRED')
 state.detail.stale = true
 assert.equal((await domain.submitObserved(store, 'releaseAid', values)).code, 'NOT_READY')
 state.detail.stale = false
 assert.equal((await domain.submitObserved(store, 'releaseAid', values)).status, 202)
 assert.equal(writes.length, 1)
 assert.equal(writes[0].body.payload.expectedRevision, 'award-r1')
 state.actor = { id: 'other-person' }
 assert.equal((await domain.submitObserved(store, 'releaseAid', values)).code, 'ACCESS_REASON_REQUIRED')
})
test('hold clearance uses its own revision even when the schedule is explicitly incomplete', async () => {
 const domain = createLifecycleApi({ actions: ['clearHold'] }), actor = { id: 'registrar' }
 const state = { actor, identity: { status: 'loaded' }, connection: { online: true }, resources: {}, detail: { status: 'partial', data: { workUnitId: 'highered.registration.schedule', data: { found: true, partial: true, missing: ['schedule'], holds: [{ id: 'hold-a', revision: 'hold-r1' }] } } } }
 const store = { getState: () => state, loadDetail: async () => {}, change: async () => ({ status: 202 }) }
 await domain.loadRecord(store, '/v1/registration/schedule', 'person-a', 'Review registrar hold')
 assert.match(toHtml(domain.render('detail', state.detail.data, state)), /data-operation="clearHold"/)
 const values = { subject: 'person-a', accessReason: 'Review registrar hold', expectedRevision: 'hold-r1', holdId: 'hold-a', evidenceRef: 'evidence', rationale: 'Verified clearance evidence.' }
 assert.equal((await domain.submitObserved(store, 'clearHold', values)).status, 202)
 assert.equal((await domain.submitObserved(store, 'clearHold', { ...values, holdId: 'foreign' })).code, 'RECORD_CHANGED')
})
test('new lifecycle forms translate, format declared currency and dates, and retain source values', () => {
 const domain = createLifecycleApi({ actions: ['createOffer'] })
 const body = { data: { revision: 'r1', depositCents: 123456, currency: 'USD', deadline: '2030-12-05' } }
 const markup = toHtml(domain.render('enrollment.offer', body, { preferences: { language: 'es-US', locale: 'de-DE' } }))
 assert.match(markup, /Solicitar oferta de inscripción|Enviar solicitud/)
 assert.match(markup, /1.234,56/)
 assert.match(markup, /05.12.2030/)
 assert.equal(body.data.depositCents, 123456)
})
