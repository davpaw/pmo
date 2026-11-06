import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultDataset } from '@highered/synthetic-data'
import { createReportLibrary, createReportRunner, normalizeDefinition } from './index.js'
import { createReportDelivery } from './delivery.js'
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
