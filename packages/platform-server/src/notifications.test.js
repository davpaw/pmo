import test from 'node:test'
import assert from 'node:assert/strict'
import { MONEY_POLICIES } from '../../../src/contracts/money-policies.js'
import { createNotificationProvider } from './notification-provider.js'
import { NOTIFY_MAX_ATTEMPTS, quietWindow } from './notifications.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const PHONE = '+15555550100'
const MAIL = 'student@college.example'
const FACTS = () => ({ server: { account: { balanceCents: 90000, installmentsValid: true }, eligibility: { newlyAtRiskPct: 1 } } })

const rig = ({ answers = [], notificationProvider, outboxAnswers = [] } = {}) => {
  const sent = []
  const sink = { configured: () => true, send: async (delivery) => { sent.push(delivery); return answers.shift() ?? { ok: true } } }
  const outboxSent = []
  const outboxDestination = { configured: () => true, send: async (delivery) => { outboxSent.push(delivery); return outboxAnswers.shift() ?? { ok: true, acknowledged: true } } }
  const h = createHarness({
    seedPolicies: [TEST_POLICIES[0], ...MONEY_POLICIES],
    apiOptions: { factsProvider: FACTS, outboxDestination, notificationProvider: notificationProvider === undefined ? sink : notificationProvider },
  })
  return { h, sent, outboxSent }
}

const consentTo = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })
const choose = async (h, who, body, scopes = []) => {
  const chosen = await h.call(who, 'PUT', '/v1/platform/notifications/preferences', { body })
  assert.equal(chosen.status, 200, JSON.stringify(chosen.body))
  if (scopes.length) assert.equal((await consentTo(h, who, scopes)).status, 200)
  return chosen
}
const plan = async (h) => {
  const made = await h.call('student-1', 'POST', '/v1/finances/payment-plan', { body: { summary: 'Please set up four monthly payments.', payload: { installments: 4 } } })
  await h.api.notifications.idle()
  return made.body.proposal.id
}
const approve = async (h, id) => {
  const done = await h.call('accounts-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Within terms, secret rationale.' } })
  await h.api.notifications.idle()
  return done
}
const runNow = async (h) => { h.renewTokens(); const run = await h.call('admin-1', 'POST', '/v1/platform/notifications/run', { body: {} }); assert.equal(run.status, 200); await h.api.notifications.idle(); return run }
const approverChoice = { channel: 'sms', destination: PHONE, quietHours: null }
const studentChoice = { channel: 'email', destination: MAIL, quietHours: null }
const ready = async (h) => {
  await choose(h, 'accounts-1', approverChoice, ['notifications:sms'])
  await choose(h, 'student-1', studentChoice, ['notifications:email'])
  h.advance(1000)
}

test('an approver is told of a request and the person who asked of its outcome, each by the channel they chose', async () => {
  const { h, sent } = rig()
  await ready(h)
  const id = await plan(h)
  assert.equal(sent.length, 1)
  const request = sent[0].message
  assert.deepEqual([request.kind, request.channel, request.to], ['approval_requested', 'sms', PHONE])
  assert.equal(sent[0].idempotencyKey, request.id)
  assert.match(request.text, /sends it to student accounts to carry out in the billing system/)
  assert.match(request.text, /does not change the student's payment plan by itself/)
  await approve(h, id)
  assert.equal(sent.length, 2)
  const outcome = sent[1].message
  assert.deepEqual([outcome.kind, outcome.channel, outcome.to], ['decision_outcome', 'email', MAIL])
  assert.match(outcome.text, /was approved/)
  assert.match(outcome.text, /sent to student accounts to carry out/)
  assert.match(outcome.subject, /HigherEd: request/)
  for (const delivery of sent) {
    assert.equal(/secret rationale|four monthly payments|installments/.test(JSON.stringify(delivery)), false, 'no typed text or payload travels')
    assert.ok(delivery.message.id.length <= 240)
  }
})

test('a declined request tells the person who asked, and the approver who declined is not told of their own decision', async () => {
  const { h, sent } = rig()
  await ready(h)
  const id = await plan(h)
  await h.call('accounts-1', 'POST', `/v1/platform/proposals/${id}/reject`, { body: { rationale: 'Outside terms.' } })
  await h.api.notifications.idle()
  assert.deepEqual(sent.map(({ message }) => [message.kind, message.channel]), [['approval_requested', 'sms'], ['decision_outcome', 'email']])
  assert.match(sent[1].message.text, /was declined/)
})

test('no message is sent without consent for the channel, and consent given later does not send what was skipped', async () => {
  const { h, sent } = rig()
  await choose(h, 'accounts-1', approverChoice)
  h.advance(1000)
  const id = await plan(h)
  assert.equal(sent.length, 0)
  assert.deepEqual(h.api.notifications.list().map((message) => [message.status, message.reason]), [['skipped', 'no_consent']])
  await consentTo(h, 'accounts-1', ['notifications:sms'])
  await runNow(h)
  assert.equal(sent.length, 0)
  const types = h.api.audit.entries().map((entry) => entry.event.type)
  assert.ok(types.includes('platform.notification_skipped'))
  await approve(h, id)
  assert.equal(sent.length, 0, 'the student never chose a channel')
})

test('consent for the other channel does not count', async () => {
  const { h, sent } = rig()
  await choose(h, 'accounts-1', approverChoice, ['notifications:email'])
  h.advance(1000)
  await plan(h)
  assert.equal(sent.length, 0)
})

test('nothing is sent in quiet hours: the message waits, and is sent when they end', async () => {
  const { h, sent } = rig()
  await choose(h, 'accounts-1', { ...approverChoice, quietHours: { start: '11:00', end: '14:00' } }, ['notifications:sms'])
  h.advance(1000)
  const id = await plan(h)
  assert.equal(sent.length, 0)
  const [waiting] = h.api.notifications.list()
  assert.deepEqual([waiting.status, waiting.reason, waiting.nextAttemptAt], ['deferred', 'quiet_hours', '2026-10-18T14:00:00.000Z'])
  h.advance(60 * 60_000)
  await runNow(h)
  assert.equal(sent.length, 0, 'still quiet an hour later')
  h.advance(61 * 60_000)
  await runNow(h)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.kind, 'approval_requested')
  assert.ok(id)
})

test('a request that was decided while its message waited is not sent, and withdrawn consent stops a waiting message', async () => {
  const { h, sent } = rig()
  await choose(h, 'accounts-1', { ...approverChoice, quietHours: { start: '11:00', end: '14:00' } }, ['notifications:sms'])
  await choose(h, 'student-1', { ...studentChoice, quietHours: { start: '11:00', end: '14:00' } }, ['notifications:email'])
  h.advance(1000)
  const id = await plan(h)
  await approve(h, id)
  assert.equal(sent.length, 0)
  await consentTo(h, 'student-1', [])
  h.advance(3 * 60 * 60_000)
  await runNow(h)
  assert.equal(sent.length, 0)
  const reasons = Object.fromEntries(h.api.notifications.list().map((message) => [message.kind, message.reason]))
  assert.deepEqual(reasons, { approval_requested: 'no_longer_open', decision_outcome: 'no_consent' })
})

test('quiet hours follow the person\'s own time zone and may span midnight', () => {
  const night = { quietHours: { start: '21:00', end: '08:00' }, utcOffsetMinutes: -300 }
  assert.equal(quietWindow(night, Date.parse('2026-10-18T12:00:00.000Z')).quiet, true)
  assert.equal(quietWindow(night, Date.parse('2026-10-18T12:00:00.000Z')).until, '2026-10-18T13:00:00.000Z')
  assert.equal(quietWindow(night, Date.parse('2026-10-18T14:00:00.000Z')).quiet, false)
  assert.equal(quietWindow(night, Date.parse('2026-10-19T03:00:00.000Z')).quiet, true)
  assert.equal(quietWindow({ quietHours: null }, Date.parse('2026-10-18T03:00:00.000Z')).quiet, false)
  assert.equal(quietWindow({ quietHours: { start: '09:00', end: '09:00' }, utcOffsetMinutes: 0 }, Date.parse('2026-10-18T09:00:00.000Z')).quiet, false)
})

test('a person who chose after something happened is not told about it', async () => {
  const { h, sent } = rig()
  const id = await plan(h)
  h.advance(1000)
  await ready(h)
  h.advance(1000)
  await runNow(h)
  assert.equal(sent.length, 0)
  await approve(h, id)
  assert.equal(sent.length, 1, 'but what happens after they chose reaches them')
  assert.equal(sent[0].message.kind, 'decision_outcome')
})

test('a second sweep, a retry call and a restart send nothing again', async () => {
  const { h, sent } = rig()
  await ready(h)
  const id = await plan(h)
  await approve(h, id)
  assert.equal(sent.length, 2)
  await runNow(h)
  h.restart()
  await runNow(h)
  assert.equal(sent.length, 2)
  assert.deepEqual(h.api.notifications.counts(), { sent: 2 })
  assert.equal(new Set(sent.map(({ idempotencyKey }) => idempotencyKey)).size, 2)
})

test('a refused send is retried later with the same id, and gives up with an alert after the last attempt', async () => {
  const { h, sent } = rig({ answers: [{ ok: false, code: 'provider_refused' }] })
  await ready(h)
  await plan(h)
  assert.equal(sent.length, 1)
  assert.deepEqual(h.api.notifications.list().map((message) => [message.status, message.attempts, message.lastCode]), [['pending', 1, 'provider_refused']])
  await runNow(h)
  assert.equal(sent.length, 1, 'not before the backoff')
  h.advance(61_000)
  await runNow(h)
  assert.equal(sent.length, 2)
  assert.equal(sent[0].idempotencyKey, sent[1].idempotencyKey)
  assert.equal(h.api.notifications.list()[0].status, 'sent')

  const failing = rig({ answers: Array.from({ length: NOTIFY_MAX_ATTEMPTS }, () => ({ ok: false, code: 'connection_failed' })) })
  await ready(failing.h)
  await plan(failing.h)
  for (let attempt = 1; attempt < NOTIFY_MAX_ATTEMPTS; attempt += 1) { failing.h.advance(16 * 60_000); await runNow(failing.h) }
  const [message] = failing.h.api.notifications.list()
  assert.deepEqual([message.status, message.attempts, message.lastCode], ['failed', NOTIFY_MAX_ATTEMPTS, 'connection_failed'])
  const entry = failing.h.api.audit.entries().find((item) => item.event.type === 'platform.notification_failed')
  assert.equal(entry.event.payload.alert, true)
})

test('with no provider set up nobody is contacted and the message waits', async () => {
  const { h, sent } = rig({ notificationProvider: createNotificationProvider({ env: {} }) })
  await ready(h)
  await plan(h)
  assert.equal(sent.length, 0)
  assert.deepEqual(h.api.notifications.list().map((message) => [message.status, message.attempts]), [['pending', 0]])
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/notifications')).body.providerConfigured, false)
})

test('the administrators are told when an approved action package fails, once per failure', async () => {
  const { h, sent } = rig({ outboxAnswers: Array.from({ length: 5 }, () => ({ ok: false, code: 'provider_refused' })) })
  await choose(h, 'admin-1', { channel: 'email', destination: 'admin@college.example', quietHours: null }, ['notifications:email'])
  h.advance(1000)
  const id = await plan(h)
  await approve(h, id)
  assert.equal(sent.length, 0)
  for (let round = 0; round < 4; round += 1) {
    h.advance(61 * 60_000)
    h.renewTokens()
    assert.equal((await h.call('admin-1', 'POST', '/v1/platform/outbox/run', { body: {} })).status, 200)
    await h.api.notifications.idle()
  }
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.kind, 'package_failed')
  assert.equal(sent[0].message.to, 'admin@college.example')
  assert.match(sent[0].message.text, new RegExp(`${id}\\.0 could not be delivered to student accounts`))
  await runNow(h)
  assert.equal(sent.length, 1)
})

test('a person reads and changes only their own choice, sees only a hint of the address, and gives consent separately', async () => {
  const { h } = rig()
  const chosen = await h.call('accounts-1', 'PUT', '/v1/platform/notifications/preferences', { body: { channel: 'sms', destination: PHONE, utcOffsetMinutes: -300 } })
  assert.equal(chosen.status, 200)
  assert.deepEqual(chosen.body.preferences, { channel: 'sms', destinationHint: '***00', quietHours: { start: '21:00', end: '08:00' }, utcOffsetMinutes: -300, consentScope: 'notifications:sms', updatedAt: chosen.body.preferences.updatedAt })
  assert.deepEqual(chosen.body.consentHeld, [])
  assert.equal(JSON.stringify(chosen.body).includes(PHONE), false)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/notifications/preferences')).body.preferences, null)
  await consentTo(h, 'accounts-1', ['notifications:sms'])
  assert.deepEqual((await h.call('accounts-1', 'GET', '/v1/platform/notifications/preferences')).body.consentHeld, ['notifications:sms'])
  for (const body of [{}, { channel: 'fax', destination: PHONE }, { channel: 'sms', destination: 'not a number' }, { channel: 'email', destination: PHONE }, { channel: 'sms', destination: PHONE, quietHours: { start: '25:00', end: '08:00' } }, { channel: 'sms', destination: PHONE, utcOffsetMinutes: 5000 }]) {
    assert.equal((await h.call('accounts-1', 'PUT', '/v1/platform/notifications/preferences', { body })).status, 400, JSON.stringify(body))
  }
  assert.equal((await h.call('accounts-1', 'PUT', '/v1/platform/notifications/preferences', { body: { channel: null } })).body.preferences, null)
})

test('only the administrator and the auditor read the notification list, only the administrator runs it, and it holds no address or text', async () => {
  const { h } = rig()
  await ready(h)
  await plan(h)
  for (const who of ['student-1', 'accounts-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/notifications')).status, 403, who)
  assert.equal((await h.call('auditor-1', 'POST', '/v1/platform/notifications/run', { body: {} })).status, 403)
  for (const who of ['admin-1', 'auditor-1']) {
    const listed = await h.call(who, 'GET', '/v1/platform/notifications')
    assert.equal(listed.status, 200)
    assert.deepEqual(listed.body.counts, { sent: 1 })
    assert.equal(/\+1555|@college\.example|text|subject/.test(JSON.stringify(listed.body)), false)
  }
})

test('the ledger records each message without its address or words', async () => {
  const { h } = rig()
  await ready(h)
  const id = await plan(h)
  await approve(h, id)
  const notices = h.api.audit.entries().filter((entry) => entry.event.type.startsWith('platform.notification_'))
  assert.deepEqual(notices.map((entry) => entry.event.type), ['platform.notification_sent', 'platform.notification_sent'])
  const written = JSON.stringify(notices)
  for (const secret of [PHONE, MAIL, 'secret rationale', 'carry out']) assert.equal(written.includes(secret), false, secret)
  assert.ok(notices.every((entry) => entry.event.actor.id === 'notifications'))
})

test('an unreadable notification store stops the start instead of forgetting what was sent', async () => {
  const { h } = rig()
  await ready(h)
  const fs = await import('node:fs')
  const path = await import('node:path')
  const file = path.join(h.dir, 'records', 'notifications-v1.json')
  assert.ok(fs.existsSync(file), file)
  fs.writeFileSync(file, '{not json')
  assert.throws(() => h.restart(), /unreadable/)
})
