import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createLifecycleApi, lifecycleResources, LIFECYCLE_API_UNAVAILABLE } from './api.js'

test('lifecycle resources are registered reads and unimplemented local transitions are explicit', () => {
  assert.equal(lifecycleResources['enrollment.matriculation'].path, '/v1/enrollment/matriculation')
  assert.match(LIFECYCLE_API_UNAVAILABLE.submitApplication, /no connected operation/)
  assert.throws(() => createLifecycleApi({ actions: ['submitApplication'] }))
})
test('a request sends a proposal once, preserves the server response and does not mutate a lifecycle state', async () => {
  let calls = 0
  const domain = createLifecycleApi({ actions: ['acceptOffer'] })
  const store = { getState: () => ({ actor: { id: 'a' } }), async change(path, body) { calls++; assert.equal(path, '/v1/enrollment/acceptance'); assert.equal(body.payload.decision, 'accept'); return { status: 202, body: { proposal: { id: 'server-1', status: 'awaiting_approval' } } } } }
  const results = await Promise.all([domain.submit(store, 'acceptOffer', { rationale: 'Reviewed offer' }), domain.submit(store, 'acceptOffer', { rationale: 'Reviewed offer' })])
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
    assert.equal((await domain.submit(store, 'acceptOffer', { rationale: 'Review acceptance' })).status, status)
    await domain.submit(store, 'acceptOffer', { rationale: 'Review acceptance' })
    assert.equal(calls, 1)
  }
})
test('forms have labels, reasons and explicit unavailable wording; server values are escaped', () => {
  const domain = createLifecycleApi({ actions: ['acceptOffer'], unavailable: ['submitApplication'] })
  const markup = toHtml(domain.render('enrollment.offer', { data: { name: '<script>bad</script>' } }))
  assert.match(markup, /&lt;script&gt;/)
  assert.match(markup, /for="lifecycle-reason-acceptOffer"/)
  assert.match(markup, /no connected operation/)
  assert.match(markup, /does not change the lifecycle record/)
})
