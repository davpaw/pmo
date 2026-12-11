import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { aidModule } from './index.js'
import { AID_QUEUE_MESSAGES } from './aid-queue-copy.js'

// Step 8.11.9: each aid row says why it waits and what it is waiting for; the queue sorts and filters; Need is explained.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => createHost({ modules: [aidModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)

test('a row states the financial need, why it waits and since when, from the record only', () => {
  const out = page(open())
  assert.match(out, /Financial need \$13,000/)
  assert.match(out, /Waiting: no package proposed yet/)
  assert.match(out, /Waiting since Oct 1[0-9], 2026/)
  assert.match(out, /Offer due Nov 15/)
  assert.match(out, /Decided: the student accepted the aid/)
  assert.doesNotMatch(out, /Need \$/)
})

test('the screen says what financial need means and that the officer is expected to act', () => {
  const out = page(open())
  assert.match(out, /Financial need is the figure recorded on the student’s aid file/)
  assert.match(out, /release the package or hold it with a reason/)
})

test('a held row shows the officer’s reason', () => {
  const store = open()
  store.releaseAid('app-sofia', 'hold', 'Verify income documents')
  assert.match(page(store), /Waiting: on hold, Verify income documents/)
})

test('the queue can be filtered and sorted without changing a record', () => {
  const store = open()
  assert.equal(store.setAidQueueView('need', null).ok, true)
  assert.ok(page(store).indexOf('Chen Wei') > 0)
  assert.equal(store.setAidQueueView(null, 'decided').ok, true)
  const filtered = page(store)
  assert.match(filtered, /Chen Wei/)
  assert.doesNotMatch(filtered, /Sofia Alvarez/)
  assert.equal(store.setAidQueueView('bogus', null).code, 'UNKNOWN_VIEW')
  assert.equal(store.setAidQueueView(null, 'offered').ok, true)
  assert.match(page(store), /No aid packages match this filter/)
  assert.equal(store.getState().applications.find((app) => app.id === 'app-sofia').aid.status, 'needs-package')
  assert.match(store.meta.bindings.change['aid-queue-sort'] ? 'bound' : '', /bound/)
  store.meta.bindings.change['aid-queue-filter'](store, { value: 'all' })
  assert.match(page(store), /Sofia Alvarez/)
})

test('a drafted package lists its assumptions and releases nothing until the officer confirms', () => {
  const store = open()
  store.selectApplication('app-sofia')
  const out = page(store)
  assert.match(out, /Assumptions behind this draft/)
  assert.match(out, /Financial need used: \$13,000\.00/)
  assert.match(out, /Nothing is released until you choose to release it/)
  assert.equal(store.getState().applications.find((app) => app.id === 'app-sofia').aid.status, 'needs-package')
})

test('the queue reads in Spanish with locale amounts and dates and has every message', () => {
  const out = page(open({ language: 'es-US', locale: 'es-ES' }))
  assert.match(out, /Paquetes de ayuda/)
  assert.match(out, /Necesidad financiera 13\.000/)
  assert.match(out, /Espera desde el/)
  assert.doesNotMatch(out, /queue\.|row\.|group\./)
  assert.deepEqual(Object.keys(AID_QUEUE_MESSAGES['es-US']).sort(), Object.keys(AID_QUEUE_MESSAGES['en-US']).sort())
})

test('the connected view uses the same queue name and the same meaning of financial need', async () => {
  const response = (body) => ({ status: 200, json: async () => body })
  const store = createHost({ modules: [aidModule], platform: { url: 'https://college.example', fetchImpl: async (url) => String(url).endsWith('/auth/session') ? response({ actor: { id: 'a', roles: ['financial_aid_reviewer'] } }) : response({ queue: [], recent: [] }) } })
  await store.ready
  const out = page(store)
  assert.match(out, /Aid packages awaiting review/)
  assert.match(out, /Financial need is the figure recorded on the student’s aid file/)
})
