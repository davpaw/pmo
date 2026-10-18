import test from 'node:test'
import assert from 'node:assert/strict'
import { createStepUp } from './step-up.js'
import { createScreensMetric, SCREEN_BASELINES } from './metrics.js'
import { createMemoryStorage } from '@highered/demo-state'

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

test('the code goes out of band and is never returned to the asker', () => {
  const { sent, stepUp } = harness()
  const challenge = issue(stepUp)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].code, '123456')
  assert.equal(JSON.stringify(challenge).includes('123456'), false)
  assert.equal(JSON.stringify(stepUp.active({ actorId: 'a' })).includes('123456'), false)
})

test('a verified code yields a token that works once, for that actor, proposal, and action only', () => {
  const { stepUp } = harness()
  const { challengeId } = issue(stepUp)
  const check = stepUp.verify({ challengeId, code: '123456' })
  assert.equal(check.verified, true)
  assert.deepEqual(check.pending, { rationale: 'ok' })
  assert.equal(stepUp.consume({ token: check.token, actorId: 'a', proposalId: 'p2', action: 'approve' }), false, 'another proposal')
  assert.equal(stepUp.consume({ token: check.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), false, 'a misuse spends the token')

  const second = stepUp.verify({ challengeId: issue(stepUp).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: second.token, actorId: 'b', proposalId: 'p1', action: 'approve' }), false, 'another actor')
  const third = stepUp.verify({ challengeId: issue(stepUp).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: third.token, actorId: 'a', proposalId: 'p1', action: 'reject' }), false, 'another action')
  const fourth = stepUp.verify({ challengeId: issue(stepUp).challengeId, code: '123456' })
  assert.equal(stepUp.consume({ token: fourth.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), true)
  assert.equal(stepUp.consume({ token: fourth.token, actorId: 'a', proposalId: 'p1', action: 'approve' }), false, 'replay')
})

test('wrong codes count down and lock the challenge', () => {
  const { stepUp } = harness({ maxAttempts: 2 })
  const { challengeId } = issue(stepUp)
  assert.deepEqual(stepUp.verify({ challengeId, code: '000000' }), { verified: false, reason: 'mismatch', attemptsLeft: 1 })
  assert.equal(stepUp.verify({ challengeId, code: '000001' }).reason, 'locked')
  assert.equal(stepUp.verify({ challengeId, code: '123456' }).verified, false, 'locked stays locked')
  assert.equal(stepUp.active({ actorId: 'a' }), null)
})

test('a code expires', () => {
  const { stepUp, time } = harness({ ttlMs: 60_000 })
  const { challengeId } = issue(stepUp)
  time.advance(61_000)
  assert.equal(stepUp.verify({ challengeId, code: '123456' }).reason, 'expired')
  assert.equal(stepUp.verify({ challengeId: 'nope', code: '1' }).reason, 'unknown')
})

test('the real code generator yields digits of the requested length', () => {
  const stepUp = createStepUp({ codeLength: 8, deliver: ({ code }) => assert.match(code, /^\d{8}$/) })
  issue(stepUp)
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
