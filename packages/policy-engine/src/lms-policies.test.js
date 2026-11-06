import test from 'node:test'
import assert from 'node:assert/strict'
import { LMS_ACTIONS, LMS_COURSE_SCOPED_ACTIONS, LMS_CONSENT_SCOPE, LMS_POLICIES, evaluateLmsAccess } from './index.js'
import { createPolicy } from '../../../src/contracts/policy.js'

const NOW = '2026-11-06T12:00:00.000Z'
const course = { hasCourse: true, sameCourse: true, inCourse: true }
const ask = (action, lms = {}, consent = []) => evaluateLmsAccess({ action, facts: { lms: { ...course, ...lms }, consent: { scopes: consent } }, now: NOW })

test('the policies are valid data, each versioned, effective-dated and explained', () => {
  const ids = new Set()
  for (const item of LMS_POLICIES) {
    assert.ok(!ids.has(item.id), item.id)
    ids.add(item.id)
    assert.ok(item.version >= 1 && item.effectiveFrom && item.explanation && item.objective, item.id)
  }
})

test('with no policy that allows an action, the answer is deny, and so is an action the engine does not know', () => {
  assert.equal(ask('read-course').decision, 'deny', 'no instructor fact')
  assert.equal(ask('deep-link').decision, 'deny')
  assert.equal(ask('send-score', { instructor: true }).decision, 'deny', 'no approved proposal')
  assert.equal(ask('export-everything').decision, 'deny')
  assert.equal(ask(undefined).decision, 'deny')
  assert.equal(evaluateLmsAccess({ action: 'self', facts: {}, policies: [], now: NOW }).decision, 'deny', 'no policies at all')
  assert.equal(evaluateLmsAccess({ action: 'self', facts: {}, policies: [{ id: 'broken' }], now: NOW }).decision, 'deny', 'an invalid policy')
  assert.equal(evaluateLmsAccess({ action: 'self', facts: {}, now: '2025-01-01T00:00:00Z' }).decision, 'deny', 'before the policies take effect')
})

test('a course action for another course, or with no course, is denied whoever asks', () => {
  for (const action of LMS_COURSE_SCOPED_ACTIONS) {
    assert.equal(ask(action, { sameCourse: false, instructor: true, contentRole: true, learner: true, ownRecord: true, proposalApproved: true }, [LMS_CONSENT_SCOPE]).decision, 'deny', action)
    assert.equal(ask(action, { hasCourse: false, sameCourse: false, instructor: true, contentRole: true }).decision, 'deny', action)
  }
  assert.equal(ask('self', { sameCourse: false, hasCourse: false }).decision, 'allow', 'your own session is not course-scoped')
})

test('a learner needs consent for their own data, and the consent must be the LMS scope', () => {
  const learner = { learner: true, ownRecord: true }
  assert.equal(ask('read-own', learner).decision, 'require_consent')
  assert.deepEqual(ask('read-own', learner).requiredConsents, [LMS_CONSENT_SCOPE])
  assert.equal(ask('read-own', learner, ['ai-context:guidance']).decision, 'require_consent', 'another consent does not count')
  assert.equal(ask('read-own', learner, [LMS_CONSENT_SCOPE]).decision, 'allow')
  assert.equal(ask('read-own', { learner: true, ownRecord: false }, [LMS_CONSENT_SCOPE]).decision, 'deny', 'only their own record')
  assert.equal(ask('read-own', { instructor: true, ownRecord: true }, [LMS_CONSENT_SCOPE]).decision, 'deny', 'not a learner')
})

test('instructors and content developers get exactly what their role names', () => {
  assert.equal(ask('read-course', { instructor: true }).decision, 'allow')
  assert.equal(ask('read-course', { contentRole: true }).decision, 'deny', 'a content developer reads no course data')
  assert.equal(ask('deep-link', { contentRole: true }).decision, 'allow')
  assert.equal(ask('deep-link', { learner: true }).decision, 'deny')
  assert.equal(ask('send-score', { instructor: true, proposalApproved: true }).decision, 'allow')
  assert.equal(ask('send-score', { instructor: true, proposalApproved: false }).decision, 'deny')
  assert.equal(ask('send-score', { learner: true, proposalApproved: true }).decision, 'deny')
})

test('claims: restricted are never kept, identity only as the LMS user id, and only claims that identify no one reach a model', () => {
  const store = (claim) => ask('store-claim', { claim }).decision
  assert.equal(store({ name: 'x', classification: 'none', use: 'store' }), 'allow')
  assert.equal(store({ name: 'x', classification: 'none', use: 'discard' }), 'deny')
  assert.equal(store({ name: 'x', classification: 'restricted', use: 'store' }), 'deny')
  assert.equal(store({ name: 'email', classification: 'identity', use: 'store' }), 'deny')
  assert.equal(store({ name: 'sub', classification: 'identity', use: 'store' }), 'allow')
  assert.equal(store({ name: 'sub', classification: 'restricted', use: 'store' }), 'deny', 'a restricted claim named sub is still restricted')
  const model = (classification) => ask('send-to-model', { claim: { name: 'x', classification, use: 'store' } }).decision
  assert.equal(model('none'), 'allow')
  assert.equal(model('identity'), 'deny')
  assert.equal(model('restricted'), 'deny')
  assert.equal(model('something-else'), 'deny')
  assert.equal(ask('send-to-model').decision, 'deny', 'a field with no classification')
})

test('a fact cannot name a different action, and a deny beats an allow', () => {
  const sneaky = evaluateLmsAccess({ action: 'read-course', facts: { lms: { ...course, action: 'self', instructor: false } }, now: NOW })
  assert.equal(sneaky.decision, 'deny')
  const broad = createPolicy({ id: 'lms.test.allow-everything', kind: 'eligibility', effect: 'allow', effectiveFrom: '2026-01-01', conditions: [{ source: { path: 'lms.action' }, operator: 'in', value: [...LMS_ACTIONS] }], explanation: 'A test policy that allows every action.' })
  assert.equal(evaluateLmsAccess({ action: 'read-course', facts: { lms: { ...course, sameCourse: false } }, policies: [...LMS_POLICIES, broad], now: NOW }).decision, 'deny', 'the course rule still wins')
})

test('every decision carries a trace naming the policies that applied, with their versions', () => {
  const verdict = ask('read-course', { instructor: true })
  assert.equal(verdict.decision, 'allow')
  assert.ok(verdict.trace.some((item) => item.policyId === 'lms.instructor.read-course' && item.applied))
  assert.equal(verdict.policyVersions['lms.instructor.read-course'], 1)
})
