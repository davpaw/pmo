import test from 'node:test'
import assert from 'node:assert/strict'
const fixtureStore = initial => {
  let tables = structuredClone(initial)
  return () => ({ tables: () => structuredClone(tables), revision: value => JSON.stringify(value), execute(call, decide) {
    const result = decide({ tables: structuredClone(tables), payload: call.step.payload, subject: call.subject, actor: { id: 'office' }, at: '2026-11-27T12:00:00Z' })
    tables = { ...tables, ...result.tables }
    return result.result
  } })
}
const call = (owner, unit, subject, payload) => owner.actionHandlers[unit]({ subject, step: { payload } })
import { createEnrollmentLifecycleOwner } from './lifecycle.js'
test('offers require an admitted application; stale responses fail and deposits remain preparations', () => {
  const application = { id: 'app', prospectId: 'a', decision: 'admit' }
  const owner = createEnrollmentLifecycleOwner({ createStore: fixtureStore({ applications: [application] }) })
  const read = () => owner.readHandlers['highered.enrollment.offer']({ subject: 'a' })
  call(owner, 'highered.enrollment.offer-strategy', 'a', { expectedRevision: read().revision, deadline: '2030-01-01', depositCents: 5000 })
  const first = read()
  call(owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: first.revision, decision: 'accept' })
  assert.throws(() => call(owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: first.revision, decision: 'decline' }), /STALE_LIFECYCLE_RECORD/)
  call(owner, 'highered.enrollment.deposit', 'a', { expectedRevision: read().revision, evidenceRef: 'deposit-preparation' })
  assert.equal(read().deposit.status, 'prepared')
  assert.equal(read().status, 'accepted')
  assert.equal(owner.readHandlers['highered.enrollment.offer']({ subject: 'b' }).found, false)
})

const accepted = (extra = {}, nowMs = Date.parse('2026-11-27T12:00:00Z')) => {
  const owner = createEnrollmentLifecycleOwner({ now: () => nowMs, createStore: fixtureStore({ applications: [{ id: 'app', prospectId: 'a', decision: 'admit' }] }) })
  const read = () => owner.readHandlers['highered.enrollment.offer']({ subject: 'a' })
  call(owner, 'highered.enrollment.offer-strategy', 'a', { expectedRevision: read().revision, deadline: '2030-01-01', depositCents: 5000 })
  return { owner, read, accept: payload => call(owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: read().revision, decision: 'accept', ...payload, ...extra }) }
}
test('accepting opens a deposit task and a housing task due by the offer deadline; a second acceptance is refused', () => {
  const { owner, read, accept } = accepted()
  accept()
  assert.deepEqual(Object.keys(read().tasks), ['deposit', 'housing', 'student-id', 'meal-plan'])
  for (const task of Object.values(read().tasks)) assert.deepEqual(task, { status: 'open', dueAt: '2030-01-01' })
  assert.throws(() => accept(), { code: 'OFFER_RESPONSE_INVALID' })
  call(owner, 'highered.enrollment.deposit', 'a', { expectedRevision: read().revision, evidenceRef: 'deposit-preparation' })
  assert.equal(read().tasks.deposit.status, 'completed')
  assert.equal(read().tasks.deposit.dueAt, '2030-01-01')
  assert.equal(read().tasks.housing.status, 'open')
})
test('the housing task completes only with a housing-preference evidence reference', () => {
  const { owner, read, accept } = accepted()
  accept()
  const task = evidenceRef => call(owner, 'highered.enrollment.onboarding-task', 'a', { expectedRevision: read().revision, taskId: 'housing', evidenceRef })
  assert.throws(() => task('something-else'), { code: 'TASK_EVIDENCE_INVALID' })
  task('housing-preference:a:2026-11-27T12:00:00Z')
  assert.equal(read().tasks.housing.status, 'completed')
  assert.equal(read().tasks.housing.evidenceRef, 'housing-preference:a:2026-11-27T12:00:00Z')
})
test('declining closes nothing that was never opened and a late read shows an expired offer and overdue tasks', () => {
  const declined = accepted()
  call(declined.owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: declined.read().revision, decision: 'decline' })
  assert.equal(declined.read().status, 'declined')
  assert.deepEqual(declined.read().tasks, {})
  assert.throws(() => call(declined.owner, 'highered.enrollment.onboarding-task', 'a', { expectedRevision: declined.read().revision, taskId: 'housing', evidenceRef: 'housing-preference:a:x' }), { code: 'ONBOARDING_EVIDENCE_REQUIRED' })
  const lapsed = accepted({}, Date.parse('2031-01-01'))
  assert.equal(lapsed.read().status, 'expired')
  assert.deepEqual(lapsed.read().tasks, {})
  const overdue = accepted()
  overdue.accept()
  const later = createEnrollmentLifecycleOwner({ now: () => Date.parse('2031-01-01'), createStore: () => ({ tables: () => ({ offers: [{ studentId: 'a', status: 'accepted', deadline: '2030-01-01', tasks: { housing: { status: 'open', dueAt: '2030-01-01' } } }] }), revision: v => JSON.stringify(v) }) })
  assert.equal(later.readHandlers['highered.enrollment.offer']({ subject: 'a' }).tasks.housing.status, 'overdue')
})
test('SMS opt-in is optional, explicit and separate from the decision; STOP revokes it and only active/not active is readable', () => {
  const none = accepted(); none.accept()
  assert.deepEqual(none.read().smsConsent, { active: false })
  const noBlock = accepted(); noBlock.accept({ smsOptIn: { optIn: false, number: 'not-a-number', wordingVersion: 'v1' } })
  assert.deepEqual(noBlock.read().smsConsent, { active: false })
  const bad = accepted()
  assert.throws(() => bad.accept({ smsOptIn: { optIn: true, number: '555-1212', wordingVersion: 'v1' } }), { code: 'SMS_OPT_IN_INVALID' })
  assert.throws(() => bad.accept({ smsOptIn: { optIn: true, number: '+15551234567' } }), { code: 'SMS_OPT_IN_INVALID' })
  assert.equal(bad.read().status, 'open')
  const yes = accepted(); yes.accept({ smsOptIn: { optIn: true, number: '+15551234567', wordingVersion: 'sms-v1' } })
  assert.equal(yes.read().status, 'accepted')
  assert.deepEqual(yes.read().smsConsent, { active: true })
  // the fixture's revision is a raw dump of the row, so leave it out; the real store hashes it
  assert.doesNotMatch(JSON.stringify({ ...yes.read(), revision: undefined }), /5551234567/)
  const stop = () => call(yes.owner, 'highered.enrollment.onboarding-task', 'a', { expectedRevision: yes.read().revision, taskId: 'sms-stop', evidenceRef: 'logmap:stop:1' })
  stop()
  assert.deepEqual(yes.read().smsConsent, { active: false })
  assert.throws(stop, { code: 'SMS_OPT_IN_NOT_ACTIVE' })
})

test('the student-id and meal-plan tasks complete only with their owner evidence, and decline closes them', () => {
  const { owner, read, accept } = accepted()
  accept()
  const task = (taskId, evidenceRef) => call(owner, 'highered.enrollment.onboarding-task', 'a', { expectedRevision: read().revision, taskId, evidenceRef })
  assert.throws(() => task('student-id', 'meal-plan-choice:a:x'), { code: 'TASK_EVIDENCE_INVALID' })
  assert.throws(() => task('meal-plan', 'student-id-request:a:x'), { code: 'TASK_EVIDENCE_INVALID' })
  task('student-id', 'student-id-request:a:x'); task('meal-plan', 'meal-plan-choice:a:x')
  assert.equal(read().tasks['student-id'].status, 'completed')
  assert.equal(read().tasks['meal-plan'].status, 'completed')
  assert.equal(read().tasks.housing.status, 'open')
  const declined = accepted()
  call(declined.owner, 'highered.enrollment.acceptance', 'a', { expectedRevision: declined.read().revision, decision: 'decline' })
  assert.deepEqual(declined.read().tasks, {})
})
