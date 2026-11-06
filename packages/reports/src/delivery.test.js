import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { createReportLibrary, createReportRunner, normalizeDefinition } from './index.js'
import { createReportDelivery } from './delivery.js'
import { MAX_ROLE_AUDIENCE } from './runner.js'
const now = '2026-10-19T12:00:00.000Z'
const setup = () => {
  const library = createReportLibrary({ now: () => '2026-10-18T00:00:00.000Z' })
  const definition = normalizeDefinition({ title: 'Occupancy', metrics: ['housing.occupancy'], dimensions: ['building'], schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email' } })
  const { id, version } = library.saveDraft({ definition, author: 'author' }).report
  library.requestPublish({ id, version, requester: 'author' })
  library.approvePublish({ id, version, approver: 'steward' })
  return { library, id }
}
test('scheduled report delivery requires current publication and consent; failed jobs survive snapshot restore and retry', async () => {
  const { library, id } = setup()
  let sent = 0; let consent = false
  const send = async () => { sent++; return { ok: true } }
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset() })
  const dispatch = createReportDelivery({ now: () => Date.parse(now), library, send, consentFor: () => consent })
  const first = await runner.tickAndDeliver(now, dispatch)
  assert.equal(first.outcomes[0].status, 'queued')
  assert.equal(first.deliveries[0].status, 'failed')
  assert.equal(sent, 0)
  const restored = createReportLibrary({ snapshot: library.snapshot() })
  const next = createReportRunner({ persist: async () => {}, library: restored, dataset: defaultDataset() })
  consent = true
  const retried = await next.tickAndDeliver(now, createReportDelivery({ now: () => Date.parse(now), library: restored, send, consentFor: () => consent }))
  assert.equal(retried.deliveries[0].status, 'accepted')
  assert.equal(sent, 1)
  await next.tickAndDeliver(now, createReportDelivery({ now: () => Date.parse(now), library: restored, send, consentFor: () => consent }))
  assert.equal(sent, 1)
  assert.equal(restored.runs(id)[0].delivered[0].status, 'queued', 'the legacy recipient list explicitly records queuing')
})
test('retired reports and removed subscribers cannot receive queued report deliveries', async () => {
  const { library, id } = setup()
  library.subscribe({ id, subscriber: 'subscriber', channel: 'email' })
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset() })
  const intents = runner.tick(now)[0].intents
  library.unsubscribe({ id, subscriber: 'subscriber' })
  let sent = 0
  const dispatch = createReportDelivery({ now: () => Date.parse(now), library, send: async () => { sent++; return { ok: true } }, consentFor: () => true })
  assert.equal((await dispatch(intents.find((i) => i.to.id === 'subscriber'))).code, 'consent_required')
  library.retire({ id, actor: 'author' })
  assert.equal((await dispatch(intents[0])).code, 'publication_required')
  assert.equal(sent, 0)
})

test('report delivery stops before network I/O if a host cannot save the pending queue', async () => {
  for (const persist of [null, async () => { throw Error('private storage path') }]) {
    const { library } = setup()
    let sent = 0
    const runner = createReportRunner({ library, dataset: defaultDataset(), persist })
    const result = await runner.tickAndDeliver(now, async () => { sent++; return { ok: true } })
    assert.ok(['persistence_required', 'storage_unavailable'].includes(result.code))
    assert.equal(sent, 0)
  }
})

test('a delivery that keeps failing is given up after ten attempts, and finished jobs do not pile up', async () => {
  const { library } = setup()
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset() })
  let sent = 0
  const refuse = async () => { sent++; return { ok: false } }
  await runner.tickAndDeliver(now, refuse)
  for (let pass = 0; pass < 12; pass += 1) await runner.tickAndDeliver(now, refuse)
  assert.equal(sent, 10)
  assert.equal(library.pendingDeliveries().length, 0)
  for (let index = 0; index < 600; index += 1) {
    const intent = { reportId: 'RPT-0001', version: 1, queuedAt: `2026-10-19T12:${String(index).padStart(4, '0')}`, to: { kind: 'person', id: 'p' }, channel: 'inbox' }
    library.queueDelivery(intent)
    library.deliveryResult(JSON.stringify([intent.reportId, intent.version, intent.queuedAt, intent.to, intent.channel]), true)
  }
  assert.ok(library.snapshot().deliveries.length <= 501)
})

test('a report whose records were not published is not run on empty tables', () => {
  const { library, id } = setup()
  const runner = createReportRunner({ persist: async () => {}, library, dataset: { ...defaultDataset(), tables: {} } })
  const [outcome] = runner.tick(now)
  assert.equal(outcome.status, 'invalid')
  assert.equal(outcome.intents.length, 0)
  assert.equal(library.pendingDeliveries().length, 0)
  assert.ok(id)
})

const roleSetup = () => {
  const library = createReportLibrary({ now: () => '2026-10-18T00:00:00.000Z' })
  const definition = normalizeDefinition({ title: 'Occupancy', metrics: ['housing.occupancy'], dimensions: ['building'], schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email', audience: 'registrar' } })
  const { id, version } = library.saveDraft({ definition, author: 'author' }).report
  library.requestPublish({ id, version, requester: 'author' })
  library.approvePublish({ id, version, approver: 'steward' })
  return { library, id }
}
const stamp = () => Date.parse(now)

test('a role audience is delivered to each current holder who agreed, once per run, and to nobody else', async () => {
  const { library } = roleSetup()
  let holders = ['E1', 'E2', 'E3', 'E1']
  const consenting = new Set(['E1', 'E3'])
  const sentTo = []
  const send = async (_channel, payload) => { sentTo.push(payload.to.id); return { ok: true } }
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset(), resolveRole: () => holders })
  const dispatch = createReportDelivery({ now: stamp, library, send, consentFor: (to) => consenting.has(to.id), holdsRole: (_role, person) => holders.includes(person) })
  const first = await runner.tickAndDeliver(now, dispatch)
  assert.deepEqual(first.outcomes[0].intents.map((item) => item.to.id), ['E1', 'E2', 'E3'], 'a person who appears twice is told once, and no role-kind intent is queued')
  assert.deepEqual(sentTo.sort(), ['E1', 'E3'])
  assert.deepEqual(first.deliveries.map((item) => item.status).sort(), ['accepted', 'accepted', 'skipped'])
  await runner.tickAndDeliver(now, dispatch)
  assert.deepEqual(sentTo.sort(), ['E1', 'E3'], 'the same run is not sent again')
  assert.equal(library.pendingDeliveries().length, 0, 'a skip is final, not retried')
  assert.ok(first.deliveries.every((item) => !('to' in item)))
})

test('a skipped send is recorded by reason without naming the person', async () => {
  const { library, id } = roleSetup()
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset(), resolveRole: () => ['E1', 'E2'] })
  const dispatch = createReportDelivery({ now: stamp, library, send: async () => ({ ok: true }), consentFor: (to) => to.id === 'E1', holdsRole: () => true })
  const result = await runner.tickAndDeliver(now, dispatch)
  assert.deepEqual(result.deliveries.find((item) => item.status === 'skipped'), { reportId: id, status: 'skipped', code: 'consent_required' })
  assert.deepEqual(library.skippedDeliveries(id), { consent_required: 1 })
  const stored = JSON.stringify(library.snapshot().deliveries.filter((job) => job.status === 'skipped'))
  assert.doesNotMatch(stored, /E2|Occupancy|summary/)
})

test('someone who no longer holds the role when the send leaves receives nothing', async () => {
  const { library, id } = roleSetup()
  let holders = ['E1', 'E2']
  const sentTo = []
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset(), resolveRole: () => holders })
  const intents = runner.tick(now)[0].intents
  holders = ['E1']
  const dispatch = createReportDelivery({ now: stamp, library, send: async (_c, payload) => { sentTo.push(payload.to.id); return { ok: true } }, consentFor: () => true, holdsRole: (_role, person) => holders.includes(person) })
  assert.equal((await dispatch(intents.find((item) => item.to.id === 'E2'))).code, 'not_role_holder')
  assert.equal((await dispatch(intents.find((item) => item.to.id === 'E1'))).ok, true)
  assert.deepEqual(sentTo, ['E1'])
  assert.equal(await createReportDelivery({ now: stamp, library, send: async () => ({ ok: true }), consentFor: () => true })(intents[0]).then((r) => r.code), 'not_role_holder', 'without a way to check the role nothing goes out')
  assert.ok(id)
})

test('a role audience nobody holds queues nothing, and without a resolver it stays held back as before', async () => {
  const empty = roleSetup()
  const none = createReportRunner({ persist: async () => {}, library: empty.library, dataset: defaultDataset(), resolveRole: () => [] }).tick(now)[0]
  assert.equal(none.intents.length, 0)
  assert.equal(none.status, 'no_delivery')
  const plain = roleSetup()
  const outcome = createReportRunner({ persist: async () => {}, library: plain.library, dataset: defaultDataset() }).tick(now)[0]
  assert.deepEqual(outcome.intents.map((item) => item.to), [{ kind: 'role', id: 'registrar' }])
  const dispatch = createReportDelivery({ now: stamp, library: plain.library, send: async () => ({ ok: true }), consentFor: (to) => to.kind === 'person', holdsRole: () => true })
  assert.equal((await dispatch(outcome.intents[0])).code, 'consent_required')
})

test('a person who is both a role holder and a subscriber is told once, and a very long role is cut', async () => {
  const { library, id } = roleSetup()
  library.subscribe({ id, subscriber: 'E1', channel: 'email' })
  const holders = Array.from({ length: 300 }, (_, index) => `E${index + 1}`)
  const outcome = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset(), resolveRole: () => holders }).tick(now)[0]
  assert.equal(outcome.intents.filter((item) => item.to.id === 'E1').length, 1)
  assert.equal(outcome.intents.length, MAX_ROLE_AUDIENCE)
})

test('a send that keeps failing to a role member is still given up after ten tries', async () => {
  const { library } = roleSetup()
  const runner = createReportRunner({ persist: async () => {}, library, dataset: defaultDataset(), resolveRole: () => ['E1'] })
  let sent = 0
  const dispatch = createReportDelivery({ now: stamp, library, send: async () => { sent += 1; return { ok: false } }, consentFor: () => true, holdsRole: () => true })
  for (let pass = 0; pass < 13; pass += 1) await runner.tickAndDeliver(now, dispatch)
  assert.equal(sent, 10)
  assert.equal(library.pendingDeliveries().length, 0)
})
