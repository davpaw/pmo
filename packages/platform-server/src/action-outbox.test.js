import test from 'node:test'
import assert from 'node:assert/strict'
import { MONEY_POLICIES } from '../../../src/contracts/money-policies.js'
import { OUTBOX_MAX_ATTEMPTS, createActionOutbox, outboxPackageId, packageFields } from './action-outbox.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const UNIT = 'highered.registration.registration-change'
const START = '2026-11-04T09:00:00.000Z'

const approved = (over = {}) => ({
  id: 'prop-1',
  status: 'approved',
  intent: { subject: { id: 'student-1' } },
  steps: [{ workUnitId: UNIT, payload: { courseId: 'CS101', sectionCode: '02', action: 'swap', summary: 'Free text about my health', notes: 'private', balanceCents: 1200, flags: ['a', 'b'], nested: { x: 1 } } }],
  approvals: [{ actorId: 'registrar-1', role: 'registrar', at: START, rationale: 'free text rationale', roles: ['registrar'] }],
  decision: { policyVersions: [{ policyId: 't.registrar', version: 3 }] },
  ...over,
})

const rig = ({ destination, proposals = [approved()], isRestricted, maxAttempts, failedNow = () => false } = {}) => {
  const store = new Map()
  const events = []
  const alerts = []
  const clock = { time: Date.parse(START) }
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value) } }
  const build = () => createActionOutbox({
    storage, records: () => proposals, audit: { append: ({ event }) => { events.push(event) } }, destination, isRestricted, maxAttempts,
    now: () => new Date(clock.time).toISOString(), failed: failedNow, onAlert: (alert) => alerts.push(alert),
  })
  return { outbox: build(), build, store, events, alerts, advance: (ms) => { clock.time += ms }, proposals }
}

const destination = (answers) => {
  const sent = []
  return { sent, configured: () => true, send: async (delivery) => { sent.push(delivery); const answer = answers.shift() ?? { ok: true, acknowledged: true }; if (answer instanceof Error) throw answer; return answer } }
}

test('an approved proposal makes one package per outbox step, with ids and numbers but no free text', () => {
  const { outbox, events } = rig({ destination: destination([]) })
  const made = outbox.enqueue(approved())
  assert.equal(made.length, 1)
  const [pkg] = made
  assert.equal(pkg.id, outboxPackageId('prop-1', 0))
  assert.deepEqual([pkg.recipient, pkg.system, pkg.subjectId, pkg.status, pkg.attempts], ['the registrar', 'the student information system', 'student-1', 'pending', 0])
  assert.deepEqual(pkg.fields, { courseId: 'CS101', sectionCode: '02', action: 'swap', balanceCents: 1200, flags: ['a', 'b'] })
  assert.deepEqual(pkg.approvedBy, [{ actorId: 'registrar-1', role: 'registrar', at: START }])
  assert.deepEqual(pkg.policyVersions, [{ policyId: 't.registrar', version: 3 }])
  assert.equal(JSON.stringify(pkg).includes('rationale'), false)
  assert.equal(JSON.stringify(pkg).includes('health'), false)
  assert.deepEqual(events.map((event) => event.type), ['platform.outbox_package_created'])
  assert.equal(events[0].actor.kind, 'system')
})

test('only an approved proposal gets a package, a record unit gets none, and making it again finds the one that exists', () => {
  const { outbox } = rig({ destination: destination([]) })
  for (const status of ['awaiting_approval', 'rejected', 'expired', 'draft']) assert.deepEqual(outbox.enqueue(approved({ status })), [], status)
  assert.deepEqual(outbox.enqueue(approved({ approvals: [] })), [])
  assert.deepEqual(outbox.enqueue(approved({ steps: [{ workUnitId: 'highered.registration.schedule-plan', payload: {} }] })), [])
  assert.equal(outbox.enqueue(approved()).length, 1)
  assert.equal(outbox.enqueue(approved()).length, 0)
  assert.equal(outbox.list().length, 1)
})

test('a protected workspace sends identifiers only, never the fields', () => {
  const { outbox } = rig({ destination: destination([]), isRestricted: () => true })
  assert.deepEqual(outbox.enqueue(approved())[0].fields, {})
  assert.deepEqual(packageFields({ a: 1 }, { restricted: true }), {})
  assert.deepEqual(packageFields({ ssn: '123', note: 'x', 'bad key': 1, ok: 'A-1', big: Number.POSITIVE_INFINITY, free: 'two words' }), { ok: 'A-1' })
})

test('delivery is acknowledged by the destination, with the package id as the idempotency key', async () => {
  const sink = destination([{ ok: true, acknowledged: true }])
  const { outbox, events } = rig({ destination: sink })
  const [pkg] = outbox.enqueue(approved())
  const result = await outbox.dispatch(pkg.id)
  assert.equal(result.status, 'acknowledged')
  assert.equal(result.attempts, 1)
  assert.equal(sink.sent[0].idempotencyKey, pkg.id)
  assert.deepEqual(events.map((event) => event.type), ['platform.outbox_package_created', 'platform.outbox_package_acknowledged'])
  assert.equal((await outbox.dispatch(pkg.id)).attempts, 1, 'an acknowledged package is never sent again')
  assert.equal(sink.sent.length, 1)
})

test('a failed attempt is retried on a schedule, and the package is reported failed once its attempts are used', async () => {
  const sink = destination(Array.from({ length: OUTBOX_MAX_ATTEMPTS }, () => ({ ok: false, code: 'provider_refused' })))
  const { outbox, events, alerts, advance } = rig({ destination: sink })
  const [pkg] = outbox.enqueue(approved())
  assert.equal((await outbox.dispatch(pkg.id)).status, 'pending')
  assert.equal((await outbox.runDue()).attempted, 0, 'not due yet')
  advance(61_000)
  assert.equal((await outbox.runDue()).attempted, 1)
  for (let attempt = 3; attempt <= OUTBOX_MAX_ATTEMPTS; attempt++) { advance(3_600_001); await outbox.runDue() }
  const last = outbox.get(pkg.id)
  assert.equal(last.status, 'failed')
  assert.equal(last.attempts, OUTBOX_MAX_ATTEMPTS)
  assert.equal(last.lastCode, 'provider_refused')
  assert.equal(sink.sent.length, OUTBOX_MAX_ATTEMPTS)
  assert.deepEqual(outbox.alerts().map((alert) => [alert.kind, alert.packageId]), [['failed', pkg.id]])
  assert.equal(alerts.length, 1)
  assert.equal(events.filter((event) => event.type === 'platform.outbox_package_failed').length, 1)
  advance(10 * 3_600_000)
  assert.equal((await outbox.runDue()).attempted, 0, 'a failed package waits for a person')
})

test('a thrown error or a code that is not a safe word becomes a retry, and the destination text is never stored', async () => {
  const sink = destination([new Error('connect ECONNREFUSED 10.0.0.1 password=hunter2'), { ok: false, code: 'Contains Free Text!' }])
  const { outbox, store, advance } = rig({ destination: sink })
  const [pkg] = outbox.enqueue(approved())
  assert.equal((await outbox.dispatch(pkg.id)).lastCode, 'connection_failed')
  advance(61_000)
  assert.equal((await outbox.dispatch(pkg.id)).lastCode, 'delivery_not_accepted')
  assert.equal([...store.values()].join('').includes('hunter2'), false)
})

test('an accepted but unconfirmed package is sent again after the window with the same key, and fails if it is never confirmed', async () => {
  const sink = destination(Array.from({ length: OUTBOX_MAX_ATTEMPTS }, () => ({ ok: true, acknowledged: false })))
  const { outbox, advance } = rig({ destination: sink })
  const [pkg] = outbox.enqueue(approved())
  assert.equal((await outbox.dispatch(pkg.id)).status, 'delivered')
  assert.equal((await outbox.runDue()).attempted, 0)
  for (let attempt = 2; attempt <= OUTBOX_MAX_ATTEMPTS; attempt++) { advance(16 * 60_000); await outbox.runDue() }
  assert.equal(outbox.get(pkg.id).status, 'failed')
  assert.equal(outbox.get(pkg.id).lastCode, 'unconfirmed')
  assert.ok(sink.sent.every((delivery) => delivery.idempotencyKey === pkg.id))
})

test('a person can put a failed package back, and nothing else can be retried', async () => {
  const sink = destination([{ ok: false, code: 'provider_refused' }, { ok: true, acknowledged: true }])
  const { outbox, events } = rig({ destination: sink, maxAttempts: 1 })
  const [pkg] = outbox.enqueue(approved())
  assert.equal((await outbox.dispatch(pkg.id)).status, 'failed')
  assert.equal(outbox.retry('nope', { id: 'admin-1' }), null)
  const requeued = outbox.retry(pkg.id, { id: 'admin-1' })
  assert.deepEqual([requeued.status, requeued.attempts], ['pending', 0])
  assert.equal((await outbox.dispatch(pkg.id)).status, 'acknowledged')
  assert.deepEqual(outbox.retry(pkg.id, { id: 'admin-1' }), { error: 'NOT_FAILED' })
  assert.ok(events.some((event) => event.type === 'platform.outbox_package_retry_requested' && event.payload.requestedBy === 'admin-1'))
})

test('with no destination the package waits, an alert is raised once, and nobody is contacted', async () => {
  const { outbox, events } = rig({ destination: null })
  const [pkg] = outbox.enqueue(approved())
  for (let index = 0; index < 3; index++) assert.equal((await outbox.dispatch(pkg.id)).attempts, 0)
  assert.deepEqual(outbox.alerts().map((alert) => alert.kind), ['not_configured'])
  assert.equal(events.filter((event) => event.type === 'platform.outbox_package_waiting').length, 1)
  assert.equal(outbox.configured(), false)
})

test('a restart keeps packages and attempts, and finds approved proposals whose package was lost', async () => {
  const sink = destination([{ ok: false, code: 'provider_refused' }])
  const { outbox, build, events } = rig({ destination: sink, proposals: [approved(), approved({ id: 'prop-2' })] })
  assert.equal(outbox.reconcile().length, 2)
  await outbox.dispatch('prop-1.0')
  const again = build()
  assert.equal(again.reconcile().length, 0)
  assert.deepEqual(again.list().map((pkg) => [pkg.id, pkg.attempts, pkg.status]), [['prop-1.0', 1, 'pending'], ['prop-2.0', 0, 'pending']])
  assert.equal(events.filter((event) => event.type === 'platform.outbox_package_created').length, 2)
})

test('an unreadable store stops the start instead of making every package again', () => {
  const { store, build } = rig({ destination: null })
  store.set('action-outbox-v1', '{not json')
  assert.throws(build, /unreadable/)
  store.set('action-outbox-v1', '[]')
  assert.throws(build, /unreadable/)
})

test('when the record store cannot take the package, none is made and none is sent', async () => {
  const sink = destination([])
  let broken = false
  const { outbox } = rig({ destination: sink, failedNow: () => broken })
  broken = true
  assert.deepEqual(outbox.enqueue(approved()), [])
  assert.equal(outbox.list().length, 0)
  broken = false
  const [pkg] = outbox.enqueue(approved())
  broken = true
  assert.equal((await outbox.dispatch(pkg.id)).lastCode, 'storage_unavailable')
  assert.equal(sink.sent.length, 0)
})

test('two calls at once send one request', async () => {
  const sink = destination([])
  const { outbox } = rig({ destination: sink })
  const [pkg] = outbox.enqueue(approved())
  await Promise.all([outbox.dispatch(pkg.id), outbox.dispatch(pkg.id)])
  assert.equal(sink.sent.length, 1)
})

// ---- through the API ---------------------------------------------------------------------------------------------

const FACTS = () => ({ server: { account: { balanceCents: 90000, installmentsValid: true }, eligibility: { newlyAtRiskPct: 1 } } })
const money = (answers = [], destinationOption) => {
  const sink = destination(answers)
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...MONEY_POLICIES], apiOptions: { factsProvider: FACTS, outboxDestination: destinationOption === undefined ? sink : destinationOption } })
  return { h, sink }
}
const plan = async (h) => (await h.call('student-1', 'POST', '/v1/finances/payment-plan', { body: { summary: 'Please set up four monthly payments.', payload: { installments: 4 } } })).body.proposal.id
const approve = (h, id) => h.call('accounts-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Within terms.' } })

test('approving an outbox proposal delivers one package and shows its state, and a proposal that is not approved sends nothing', async () => {
  const { h, sink } = money([{ ok: true, acknowledged: true }])
  const id = await plan(h)
  assert.equal(sink.sent.length, 0)
  assert.equal((await h.call('student-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.equal(sink.sent.length, 0)
  const approved = await approve(h, id)
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  assert.deepEqual(approved.body.proposal.packages, [{ id: `${id}.0`, status: 'acknowledged' }])
  assert.equal(sink.sent.length, 1)
  const delivery = sink.sent[0]
  assert.deepEqual(delivery.package.fields, { installments: 4 })
  assert.equal(delivery.package.approvedBy[0].actorId, 'accounts-1')
  assert.ok(delivery.package.policyVersions.length > 0)
  assert.equal((await approve(h, id)).status >= 400, true, 'a second approval is refused and sends nothing more')
  assert.equal(sink.sent.length, 1)
  const detail = (await h.call('student-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal
  assert.deepEqual(detail.packages, [{ id: `${id}.0`, status: 'acknowledged' }])
})

test('the outbox is read by the auditor and the administrator, and only the administrator can run or retry it', async () => {
  const { h } = money([{ ok: false, code: 'provider_refused' }])
  const id = await plan(h)
  await approve(h, id)
  for (const who of ['student-1', 'accounts-1', 'advisor-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/outbox')).status, 403, who)
  for (const who of ['auditor-1', 'admin-1']) {
    const listed = await h.call(who, 'GET', '/v1/platform/outbox')
    assert.equal(listed.status, 200, who)
    assert.equal(listed.body.destinationConfigured, true)
    assert.deepEqual(listed.body.packages.map((pkg) => [pkg.id, pkg.status, pkg.lastCode]), [[`${id}.0`, 'pending', 'provider_refused']])
    assert.equal((await h.call(who, 'GET', `/v1/platform/outbox/${id}.0`)).body.package.proposalId, id)
  }
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/outbox/nope.0')).status, 404)
  assert.equal((await h.call('auditor-1', 'POST', '/v1/platform/outbox/run', { body: {} })).status, 403)
  assert.equal((await h.call('auditor-1', 'POST', `/v1/platform/outbox/${id}.0/retry`, { body: {} })).status, 403)
  assert.equal((await h.call('admin-1', 'POST', `/v1/platform/outbox/${id}.0/retry`, { body: {} })).status, 409)
  h.advance(61_000)
  const run = await h.call('admin-1', 'POST', '/v1/platform/outbox/run', { body: {} })
  assert.deepEqual([run.status, run.body.outbox.attempted, run.body.outbox.acknowledged], [200, 1, 1])
})

test('with no destination the proposal is still approved and the package waits with an alert', async () => {
  const { h } = money([], null)
  const id = await plan(h)
  const approved = await approve(h, id)
  assert.equal(approved.body.proposal.status, 'approved')
  assert.deepEqual(approved.body.proposal.packages, [{ id: `${id}.0`, status: 'pending' }])
  const listed = (await h.call('admin-1', 'GET', '/v1/platform/outbox')).body
  assert.equal(listed.destinationConfigured, false)
  assert.deepEqual(listed.alerts.map((alert) => alert.kind), ['not_configured'])
})

test('a restart keeps the package and does not send it again once acknowledged', async () => {
  const { h, sink } = money([{ ok: true, acknowledged: true }])
  const id = await plan(h)
  await approve(h, id)
  h.restart()
  assert.deepEqual((await h.call('admin-1', 'POST', '/v1/platform/outbox/run', { body: {} })).body.outbox, { created: 0, attempted: 0, acknowledged: 0, failed: 0 })
  assert.equal(sink.sent.length, 1)
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/outbox')).body.packages.length, 1)
})

test('the ledger records the package, its delivery and its acknowledgement as the system, in order', async () => {
  const { h } = money([{ ok: true, acknowledged: true }])
  const id = await plan(h)
  await approve(h, id)
  const types = h.api.audit.entries().map((entry) => entry.event.type).filter((type) => type.startsWith('platform.outbox_'))
  assert.deepEqual(types, ['platform.outbox_package_created', 'platform.outbox_package_acknowledged'])
})
