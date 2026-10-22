import test from 'node:test'
import assert from 'node:assert/strict'
import { createStepUp } from './step-up.js'
import { createScreensMetric, SCREEN_BASELINES } from './metrics.js'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'

const clock = (start = '2026-10-17T12:00:00.000Z') => {
  let at = Date.parse(start)
  return { now: () => new Date(at).toISOString(), advance: (ms) => { at += ms } }
}
const harness = (options = {}) => {
  const time = clock()
  const sent = []
  const stepUp = createStepUp({ now: time.now, deliver: (message) => sent.push(message), randomCode: () => '123456', ...options })
  return { time, sent, stepUp }
}
const issue = (stepUp) => stepUp.issue({ actorId: 'a', proposalId: 'p1', action: 'approve', channel: 'sms', pending: { rationale: 'ok' } })

test('the code goes out of band and is never returned to the asker', async () => {
  const { sent, stepUp } = harness()
  const challenge = await issue(stepUp)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].code, '123456')
  assert.equal(JSON.stringify(challenge).includes('123456'), false)
  assert.equal(JSON.stringify(stepUp.active({ actorId: 'a' })).includes('123456'), false)
})

test('a verified code yields a token that works once, for that actor, proposal, and action only', async () => {
  const { stepUp } = harness()
  const { challengeId } = await issue(stepUp)
  const check = stepUp.verify({ challengeId, code: '123456' })
  assert.equal(check.verified, true)
  assert.deepEqual(check.pending, { rationale: 'ok' })
  assert.equal(stepUp.consume({ token: check.token, actorId: 'a', proposalId: 'p2', action: 'approve' }), false, 'another proposal')
  assert.equal(stepUp.consume({ token: check.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), false, 'a misuse spends the token')

  const second = stepUp.verify({ challengeId: (await issue(stepUp)).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: second.token, actorId: 'b', proposalId: 'p1', action: 'approve' }), false, 'another actor')
  const third = stepUp.verify({ challengeId: (await issue(stepUp)).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: third.token, actorId: 'a', proposalId: 'p1', action: 'reject' }), false, 'another action')
  const fourth = stepUp.verify({ challengeId: (await issue(stepUp)).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: fourth.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), true)
  assert.equal(stepUp.consume({ token: fourth.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), false, 'replay')
})

test('wrong codes count down and lock the challenge', async () => {
  const { stepUp } = harness({ maxAttempts: 2 })
  const { challengeId } = await issue(stepUp)
  assert.deepEqual(stepUp.verify({ challengeId, code: '000000' }), { verified: false, reason: 'mismatch', attemptsLeft: 1 })
  assert.equal(stepUp.verify({ challengeId, code: '000001' }).reason, 'locked')
  assert.equal(stepUp.verify({ challengeId, code: '123456' }).verified, false, 'locked stays locked')
  assert.equal(stepUp.active({ actorId: 'a' }), null)
})

test('a code expires', async () => {
  const { stepUp, time } = harness({ ttlMs: 60_000 })
  const { challengeId } = await issue(stepUp)
  time.advance(61_000)
  assert.equal(stepUp.verify({ challengeId, code: '123456' }).reason, 'expired')
  assert.equal(stepUp.verify({ challengeId: 'nope', code: '1' }).reason, 'unknown')
})

test('the real code generator yields digits of the requested length', async () => {
  const stepUp = createStepUp({ codeLength: 8, deliver: ({ code }) => assert.match(code, /^\d{8}$/) })
  await issue(stepUp)
})

const types = (audit) => audit.entries().map((entry) => entry.event.type)

test('a provider that cannot send, answers no, or throws leaves no usable challenge', async () => {
  const failures = [
    () => ({ ok: false, reason: 'provider_unavailable' }),
    () => { throw new Error('connect ECONNREFUSED 10.0.0.1 key=secret-value') },
    async () => ({ ok: false }),
  ]
  for (const deliver of failures) {
    const audit = createAuditLog({ storage: createMemoryStorage() })
    const { stepUp } = harness({ deliver, audit })
    const result = await issue(stepUp)
    assert.deepEqual(result, { ok: false, reason: 'delivery_failed' })
    assert.equal(stepUp.active({ actorId: 'a' }), null, 'nothing is waiting')
    assert.deepEqual(types(audit), ['step_up.delivery_failed'])
    assert.equal(JSON.stringify(audit.entries()).includes('secret-value'), false, 'a provider error text is not copied')
  }
})

test('an asynchronous delivery is awaited before the challenge is reported as sent', async () => {
  const order = []
  const { stepUp } = harness({ deliver: async () => { await new Promise((resolve) => setTimeout(resolve, 5)); order.push('delivered'); return { ok: true } } })
  const result = await issue(stepUp)
  order.push('returned')
  assert.equal(result.ok, true)
  assert.deepEqual(order, ['delivered', 'returned'])
})

test('wrong, expired, reused and unknown codes are rejected and audited, and the code is never recorded', async () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const { stepUp, time } = harness({ audit, ttlMs: 60_000, maxAttempts: 2, deliver: () => ({ ok: true, destination: '+15550101' }) })

  const wrong = (await issue(stepUp)).challengeId
  assert.equal(stepUp.verify({ challengeId: wrong, code: '000000' }).reason, 'mismatch')
  assert.equal(stepUp.verify({ challengeId: wrong, code: '000001' }).reason, 'locked')

  const reused = (await issue(stepUp)).challengeId
  assert.equal(stepUp.verify({ challengeId: reused, code: '123456' }).verified, true)
  assert.equal(stepUp.verify({ challengeId: reused, code: '123456' }).reason, 'used')

  const late = (await issue(stepUp)).challengeId
  time.advance(61_000)
  assert.equal(stepUp.verify({ challengeId: late, code: '123456' }).reason, 'expired')
  assert.equal(stepUp.verify({ challengeId: 'nope', code: '123456' }).reason, 'unknown')

  const rejected = audit.entries().filter((entry) => entry.event.type === 'step_up.code_rejected').map((entry) => entry.event.payload.reason)
  assert.deepEqual(rejected, ['mismatch', 'locked', 'used', 'expired', 'unknown'])
  assert.equal(audit.query({ proposalId: 'p1' }).length > 0, true, 'entries are found by proposal')
  const text = JSON.stringify(audit.entries().map((entry) => entry.event))
  assert.equal(text.includes('123456'), false)
  assert.equal(text.includes('000000'), false)
  assert.equal(text.includes('+1555'), false)
  assert.equal(audit.verify().valid, true)
})

test('a token that is missing, spent, or for something else is rejected and audited', async () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const { stepUp } = harness({ audit })
  const { challengeId } = await issue(stepUp)
  const { token } = stepUp.verify({ challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: null, actorId: 'a', proposalId: 'p1', action: 'approve' }), false)
  assert.equal(stepUp.consume({ token, actorId: 'a', proposalId: 'p1', action: 'reject' }), false)
  assert.equal(stepUp.consume({ token, actorId: 'a', proposalId: 'p1', action: 'approve' }), false, 'spent')
  assert.deepEqual(types(audit).filter((type) => type === 'step_up.token_rejected').length, 3)
  assert.deepEqual(types(audit).slice(0, 2), ['step_up.issued', 'step_up.verified'])
})

test('the destination and language reach the provider but are not kept', async () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const seen = []
  const { stepUp } = harness({ audit, deliver: (message) => { seen.push(message) } })
  await stepUp.issue({ actorId: 'a', proposalId: 'p1', action: 'approve', channel: 'voice', destination: '+34600000000', language: 'es' })
  assert.equal(seen[0].destination, '+34600000000')
  assert.equal(seen[0].language, 'es')
  assert.equal(JSON.stringify(stepUp.active({ actorId: 'a' })).includes('+3460'), false)
  assert.equal(JSON.stringify(audit.entries()).includes('+3460'), false)
})

test('the metric counts screens avoided against the module-screen baseline', () => {
  const time = clock()
  const metric = createScreensMetric({ now: time.now })
  assert.deepEqual(metric.summary().tasks, 0)
  metric.record({ task: 'proposal.approve', via: 'inbox' })
  metric.record({ task: 'program-change.request', via: 'intent', channel: 'sms' })
  metric.record({ task: 'status.check', via: 'module', screensUsed: 1 })
  const summary = metric.summary()
  assert.deepEqual(summary.byRoute, { intent: 1, inbox: 1, module: 1 })
  assert.equal(summary.baselineScreens, SCREEN_BASELINES['proposal.approve'] + SCREEN_BASELINES['program-change.request'] + SCREEN_BASELINES['status.check'])
  assert.equal(summary.screensUsed, 1 + 1 + SCREEN_BASELINES['status.check'])
  assert.equal(summary.screensAvoided, (SCREEN_BASELINES['proposal.approve'] - 1) + (SCREEN_BASELINES['program-change.request'] - 1))
  assert.equal(Math.round(summary.intentShare * 100), 67)
  assert.throws(() => metric.record({ task: 'x', via: 'telepathy' }))
})

test('the metric persists to storage and survives a reload', () => {
  const storage = createMemoryStorage()
  createScreensMetric({ storage }).record({ task: 'proposal.approve', via: 'inbox' })
  assert.equal(createScreensMetric({ storage }).summary().tasks, 1)
  const empty = createScreensMetric({ storage: createMemoryStorage() })
  assert.equal(empty.summary().avoidedShare, 0)
})
