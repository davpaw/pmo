import test from 'node:test'
import assert from 'node:assert/strict'
import * as reports from '../packages/reports/src/index.js'
import { defaultDataset } from '../packages/synthetic-data/src/index.js'
import { createModelGateway, resolveModelConfig } from '../packages/model-gateway/src/index.js'
import { createHarness } from '../packages/platform-server/src/test-harness.js'
import { ReportHostError, createReportActionHandlers, createReportHost } from '../packages/platform-server/src/index.js'

const DAY = '2026-10-19T12:30:00.000Z' // half past eight in New York, after the 08:00 run is due
const KEY = 'k'.repeat(40)
const clock = () => Date.parse(DAY)
const memory = (fail = false) => {
  const map = new Map()
  return { map, getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { if (fail) throw new Error('disk path /private'); map.set(key, String(value)) } }
}
const dataset = (asOf = DAY) => () => { const base = defaultDataset(); return { ...base, meta: { ...base.meta, asOf } } }
const definition = () => reports.normalizeDefinition({ title: 'Occupancy', metrics: ['housing.occupancy'], dimensions: ['building'], schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email' } })
const hostOn = (storage, options = {}) => createReportHost({ reports, storage, now: () => '2026-10-18T00:00:00.000Z', dataset: dataset(), ...options })
const published = (host) => {
  const { report } = host.saveDraft({ definition: definition(), author: 'author' })
  const done = host.publish({ id: report.id, version: report.version, approver: 'steward' })
  assert.equal(done.ok, true, JSON.stringify(done))
  return report
}
const consenting = (host, sent) => host.deliveryFor({ now: clock, send: async (...args) => { sent.push(args); return { ok: true } }, consentFor: () => true })

test('a published report survives a restart, and an unreadable saved library stops the start', () => {
  const storage = memory()
  const report = published(hostOn(storage))
  const after = hostOn(storage)
  assert.equal(after.list().some((item) => item.id === report.id && item.state === 'published'), true)

  storage.map.set('reports-library-v1', '{not json')
  assert.throws(() => hostOn(storage), ReportHostError)
  storage.map.set('reports-library-v1', JSON.stringify({ schema: 'something-else' }))
  assert.throws(() => hostOn(storage), ReportHostError)
})

test('a definition edited in the store is no longer run, even with its fingerprint recomputed', async () => {
  const storage = memory()
  published(hostOn(storage, { sealKey: KEY }))
  const stored = JSON.parse(storage.map.get('reports-library-v1'))
  const version = stored.library.reports[0].versions[0]
  version.definition.title = 'Edited in the store'
  version.fingerprint = reports.fingerprint(version.definition)
  storage.map.set('reports-library-v1', JSON.stringify(stored))
  const sent = []
  const host = hostOn(storage, { sealKey: KEY })
  const result = await host.tick({ at: DAY, dispatch: consenting(host, sent) })
  assert.equal(sent.length, 0)
  assert.equal((result.outcomes || []).filter((item) => item.status === 'queued').length, 0)
})

test('a tick runs a due report, delivers it once and does not send again on later ticks', async () => {
  const storage = memory()
  const host = hostOn(storage)
  published(host)
  const sent = []
  const dispatch = consenting(host, sent)
  const first = await host.tick({ at: DAY, dispatch })
  assert.equal(first.outcomes[0].status, 'queued')
  assert.equal(sent.length, 1)
  assert.equal(sent[0][0], 'reports')
  await host.tick({ at: DAY, dispatch })
  await host.tick({ at: '2026-10-19T12:31:00.000Z', dispatch })
  assert.equal(sent.length, 1)
  assert.ok(JSON.parse(storage.map.get('reports-library-v1')).library, 'the queue and receipts were saved')
})

test('a refused delivery stays pending and is sent once when it is accepted; no consent sends nothing', async () => {
  const host = hostOn(memory())
  published(host)
  let accept = false
  const sent = []
  const dispatch = host.deliveryFor({ now: clock, send: async (...args) => { sent.push(args); return { ok: accept } }, consentFor: () => true })
  const first = await host.tick({ at: DAY, dispatch })
  assert.notEqual(first.deliveries[0].status, 'accepted')
  accept = true
  const second = await host.tick({ at: DAY, dispatch })
  assert.equal(second.deliveries[0].status, 'accepted')
  await host.tick({ at: DAY, dispatch })
  assert.equal(sent.length, 2)

  const noConsent = hostOn(memory())
  published(noConsent)
  const quiet = []
  const result = await noConsent.tick({ at: DAY, dispatch: noConsent.deliveryFor({ now: clock, send: async (...args) => { quiet.push(args); return { ok: true } } }) })
  assert.equal(quiet.length, 0)
  assert.notEqual(result.deliveries[0].status, 'accepted')
})

test('when the library cannot be saved nothing is sent and the change is refused with a code', async () => {
  const healthy = memory()
  const host = hostOn(healthy)
  published(host)
  healthy.setItem = () => { throw new Error('disk path /private') }
  const sent = []
  const result = await host.tick({ at: DAY, dispatch: consenting(host, sent) })
  assert.equal(result.code, 'storage_unavailable')
  assert.equal(sent.length, 0)
  const refused = host.saveDraft({ definition: definition(), author: 'author' })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'storage_unavailable')
  assert.doesNotMatch(JSON.stringify(refused), /private/)
})

test('with no data published a pass does nothing, and the scheduler never overlaps passes', async () => {
  const none = hostOn(memory(), { dataset: () => null })
  published(none)
  assert.equal((await none.tick({ at: DAY, dispatch: async () => ({ ok: true }) })).skipped, 'dataset_unavailable')

  let current = '2026-10-18T00:00:00.000Z'
  const host = hostOn(memory(), { now: () => current })
  published(host)
  current = DAY
  let release
  const gate = new Promise((resolve) => { release = resolve })
  let calls = 0
  const timers = []
  const scheduler = host.startScheduler({ dispatch: async () => { calls++; await gate; return { ok: true } }, setTimer: (fn) => { timers.push(fn); return { unref() {} } }, clearTimer: () => {} })
  assert.equal(host.startScheduler({ dispatch: async () => ({ ok: true }) }), scheduler, 'a second start returns the running scheduler')
  const running = scheduler.pass()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(await scheduler.pass(), { skipped: 'busy' })
  release()
  await running
  assert.equal(calls, 1)
  scheduler.stop()
  assert.equal(timers.length, 1)
})

test('only a data steward other than the author publishes through a live scoped proposal, once', () => {
  const storage = memory(), host = hostOn(storage), events = []
  const { report } = host.saveDraft({ definition: definition(), author: 'author' })
  const handlers = createReportActionHandlers({ host, audit: entry => events.push(entry) })
  const step = { payload: { reportId: report.id, version: report.version }, workUnitId: 'highered.reports.report-build' }
  const context = (actorId, role = 'data-steward') => ({
    proposal: { id: `proposal-${actorId}`, status: 'approved', expiresAt: '2026-11-01T00:00:00Z', intent: { subject: { id: 'author' } }, steps: [step], decision: { executable: true, policyVersions: [{ policyId: 'reports.publish', version: 1 }] }, approvals: [{ actorId, role, roles: [role], rationale: 'checked' }] },
    step, actor: { id: actorId }, grant: { proposalId: `proposal-${actorId}`, workUnitIds: [step.workUnitId], expiresAt: '2026-11-01T00:00:00Z' },
  })
  assert.throws(() => handlers[step.workUnitId](context('analyst', 'institutional-research')), /steward/)
  assert.throws(() => handlers[step.workUnitId](context('author')), { code: 'REPORT_REFUSED' })
  const call = context('steward'), done = handlers[step.workUnitId](call)
  assert.equal(done.status, 'published')
  assert.equal(host.get(report.id).report.state, 'published')
  assert.deepEqual(done.policyVersions, call.proposal.decision.policyVersions)
  assert.equal(events.at(-1).approvedBy[0].actorId, 'steward')
  assert.throws(() => handlers[step.workUnitId](call), { code: 'ALREADY_EXECUTED' })
  const restarted = createReportActionHandlers({ host: hostOn(storage), audit: () => {} })
  assert.throws(() => restarted[step.workUnitId](call), { code: 'ALREADY_EXECUTED' })
})

const AI_ENV = { HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-report-test-key-3333', HIGHERED_AI_PRIMARY_MODEL: 'text-a', HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary' }
const gatewayWith = (seen) => createModelGateway({ config: resolveModelConfig(AI_ENV), fetch: async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ choices: [{ message: { content: 'not a report' } }] }), { status: 200, headers: { 'content-type': 'application/json' } }) } })
const withApi = (seen) => {
  const host = hostOn(memory())
  return createHarness({ apiOptions: { reportHost: host, modelGateway: gatewayWith(seen) } })
}
const SENTENCE = 'Email me occupancy by building every morning, write to jane.doe@example.edu'

test('the report designer is offline without consent, sends a redacted sentence with it, and is open only to report authors', async () => {
  const seen = []
  const h = withApi(seen)
  const offline = await h.call('research-1', 'POST', '/v1/platform/reports/design', { body: { question: SENTENCE } })
  assert.equal(offline.status, 200)
  assert.equal(offline.body.modelUsed, false)
  assert.equal(seen.length, 0)

  await h.call('research-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
  const consented = await h.call('research-1', 'POST', '/v1/platform/reports/design', { body: { question: SENTENCE } })
  assert.equal(consented.status, 200)
  assert.ok(seen.length >= 1, 'the model was asked')
  assert.ok(seen.every((item) => !String(item.init.body).includes('jane.doe@example.edu')), 'the address was masked before leaving')

  assert.equal((await h.call('student-1', 'POST', '/v1/platform/reports/design', { body: { question: SENTENCE } })).status, 403)
  assert.equal((await h.call('steward-1', 'POST', '/v1/platform/reports/design', { body: { question: SENTENCE } })).status, 403)
  assert.equal((await h.call('research-1', 'POST', '/v1/platform/reports/design', { body: { question: 'x' } })).status, 400)
})

test('reports are saved and listed per owner; a steward sees all, and a student sees none', async () => {
  const h = withApi([])
  const saved = await h.call('research-1', 'POST', '/v1/platform/reports', { body: { definition: definition() } })
  assert.equal(saved.status, 201)
  const id = saved.body.report.id
  assert.equal((await h.call('research-1', 'GET', '/v1/platform/reports')).body.reports.length, 1)
  assert.equal((await h.call('steward-1', 'GET', '/v1/platform/reports')).body.reports.length, 1)
  assert.equal((await h.call('admin-1', 'GET', `/v1/platform/reports/${id}`)).status, 200)
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/reports/${id}`)).status, 403)
  const bad = await h.call('research-1', 'POST', '/v1/platform/reports', { body: { definition: { title: '', metrics: ['nope'] } } })
  assert.equal(bad.status, 422)
})

test('a report to a role goes to its current holders who agreed, and the host records skips without naming anyone', async () => {
  const storage = memory()
  let holders = ['E1', 'E2', 'E3']
  const host = hostOn(storage, { roleHolders: (role) => (role === 'registrar' ? holders : []) })
  const roleDefinition = reports.normalizeDefinition({ title: 'Occupancy', metrics: ['housing.occupancy'], dimensions: ['building'], schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email', audience: 'registrar' } })
  const { report } = host.saveDraft({ definition: roleDefinition, author: 'author' })
  assert.equal(host.publish({ id: report.id, version: report.version, approver: 'steward' }).ok, true)
  const sent = []
  const dispatch = host.deliveryFor({ now: clock, send: async (...args) => { sent.push(args[1].to.id); return { ok: true } }, consentFor: (to) => to.id !== 'E2' })
  holders = ['E1', 'E2']
  const result = await host.tick({ at: DAY, dispatch })
  assert.deepEqual(sent, ['E1'], 'E3 left the role, E2 did not agree')
  assert.deepEqual(result.deliveries.map((item) => item.status).sort(), ['accepted', 'skipped'])
  assert.deepEqual(host.skippedDeliveries(report.id), { consent_required: 1 })
  assert.doesNotMatch(storage.map.get('reports-library-v1'), /"status":"skipped"[^}]*E2|E2[^}]*"status":"skipped"/)
  await host.tick({ at: DAY, dispatch })
  assert.deepEqual(sent, ['E1'])
})

test('without a way to find role holders a role audience is held back as before', async () => {
  const host = hostOn(memory())
  const roleDefinition = reports.normalizeDefinition({ title: 'Occupancy', metrics: ['housing.occupancy'], dimensions: ['building'], schedule: { cadence: 'daily', at: '08:00', timezone: 'America/New_York' }, delivery: { channel: 'email', audience: 'registrar' } })
  const { report } = host.saveDraft({ definition: roleDefinition, author: 'author' })
  host.publish({ id: report.id, version: report.version, approver: 'steward' })
  const sent = []
  const dispatch = host.deliveryFor({ now: clock, send: async (...args) => { sent.push(args); return { ok: true } }, consentFor: (to) => to.kind === 'person' })
  const result = await host.tick({ at: DAY, dispatch })
  assert.equal(sent.length, 0)
  assert.equal(result.deliveries[0].status, 'failed')
})
