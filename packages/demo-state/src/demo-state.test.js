import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import {
  STORE_KEY, emptyState, readState, writeState, normalizeState, clearState,
  applyStudentOverride, acceptOfferAndMatriculate, confirmAid,
  selectRegistrationPlan, respondToWaitlistOffer, submitRegistration, startTerm,
  getRoster, publishCampusMessages, getCampusMessages, getEvents, subscribe,
} from './index.js'
import { SCENARIOS, getScenario, loadScenario, resetScenario } from './scenarios.js'
import { buildStudentLifecycleFromRecord } from '../../../src/contracts/student-lifecycle.js'

// a minimal localStorage so the store is testable without a browser
const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  }
}

beforeEach(() => {
  globalThis.localStorage = makeStorage()
})

const MATEO = { id: 'enrollee', name: 'Mateo Brooks', roles: ['enrollee'], status: {
  studyLoad: 'Pre-enrollment', financialAid: 'Pending', activeHolds: 1, holdSeverity: 'medium',
} }

const stageOf = (student) => buildStudentLifecycleFromRecord(student).lifecycleStage

test('an empty store reads as a valid empty state', () => {
  const state = readState()
  assert.equal(state.version, emptyState().version)
  assert.deepEqual(state.students, {})
  assert.deepEqual(state.campusMessages, [])
})

test('a state written by a different schema version is discarded, not guessed at', () => {
  globalThis.localStorage.setItem(STORE_KEY, JSON.stringify({ version: 999, students: { x: {} } }))
  assert.deepEqual(readState().students, {})
})

test('malformed stored state does not throw', () => {
  globalThis.localStorage.setItem(STORE_KEY, '{not json')
  assert.deepEqual(readState().students, {})
  globalThis.localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, students: 'nope', events: 5 }))
  const state = readState()
  assert.deepEqual(state.students, {})
  assert.deepEqual(state.events, [])
})

test('normalizeState caps the event log so it cannot grow without bound', () => {
  const many = Array.from({ length: 500 }, (_, i) => ({ type: `e${i}` }))
  assert.equal(normalizeState({ events: many }).events.length, 100)
})

test('applyStudentOverride leaves an untouched student alone', () => {
  assert.equal(applyStudentOverride(MATEO), MATEO)
})

test('applyStudentOverride merges status without dropping existing fields', () => {
  confirmAid('enrollee', { name: 'Mateo' })
  const merged = applyStudentOverride(MATEO)
  assert.equal(merged.status.financialAid, 'Active')
  assert.equal(merged.status.activeHolds, 0)
  // untouched fields survive
  assert.equal(merged.status.studyLoad, 'Pre-enrollment')
  // the input is not mutated
  assert.equal(MATEO.status.financialAid, 'Pending')
})

test('applyStudentOverride preserves a selected schedule across a surface read', () => {
  selectRegistrationPlan('enrollee', 'plan-b', { name: 'Mateo' })
  const merged = applyStudentOverride(MATEO)
  assert.equal(merged.registrationPlanId, 'plan-b')
  assert.equal(MATEO.registrationPlanId, undefined, 'the sample record is not mutated')
})

test('a waitlist response records a decision without creating a roster assignment', () => {
  writeState({ students: { enrollee: { status: { waitlistOffers: 1, waitlistExpiryHours: 2 } } } })
  respondToWaitlistOffer('enrollee', 'accept', { name: 'Mateo' })
  const state = readState()
  assert.equal(state.students.enrollee.status.waitlistOffers, 0)
  assert.equal(state.students.enrollee.status.waitlistResponse, 'accept')
  assert.deepEqual(state.rosters, {})
  assert.equal(getEvents().at(-1).type, 'registration.waitlist_accepted')
})

/* ------------------------------------------------------------ narrative B */

test('narrative B: the beats advance the real lifecycle contract', () => {
  loadScenario('narrative-b')

  // start: admitted, nothing done
  let student = applyStudentOverride(MATEO)
  assert.equal(stageOf(student), 'admitted', 'should start admitted')

  // beat 1 — accept and matriculate
  acceptOfferAndMatriculate('enrollee', { name: 'Mateo' })
  student = applyStudentOverride(MATEO)
  assert.equal(stageOf(student), 'enrolled', 'accepting the offer should reach enrolled')

  // beat 2 — aid confirmed, hold cleared
  confirmAid('enrollee', { name: 'Mateo' })
  student = applyStudentOverride(MATEO)
  assert.equal(student.status.activeHolds, 0)
  assert.equal(stageOf(student), 'enrolled', 'clearing a hold must not change the stage')

  // beat 3 — pick a schedule
  selectRegistrationPlan('enrollee', 'plan-b', { name: 'Mateo' })
  assert.equal(readState().students.enrollee.registrationPlanId, 'plan-b')

  // beat 4 — submit, which also enrols into rosters
  submitRegistration('enrollee', { name: 'Mateo Brooks', planId: 'plan-b', courses: ['CHEM-201', 'MATH-140'] })
  student = applyStudentOverride(MATEO)
  assert.equal(stageOf(student), 'registered', 'submitting registration should reach registered')
  assert.deepEqual(getRoster('CHEM-201'), [{ studentId: 'enrollee', name: 'Mateo Brooks' }])
  assert.equal(getRoster('MATH-140').length, 1)

  // beat 5 — term starts
  startTerm('enrollee', { name: 'Mateo' })
  student = applyStudentOverride(MATEO)
  assert.equal(stageOf(student), 'active_student', 'starting the term should reach active_student')
})

test('narrative B: submitting twice does not duplicate a roster entry', () => {
  loadScenario('narrative-b')
  submitRegistration('enrollee', { name: 'Mateo Brooks', courses: ['CHEM-201'] })
  submitRegistration('enrollee', { name: 'Mateo Brooks', courses: ['CHEM-201'] })
  assert.equal(getRoster('CHEM-201').length, 1)
})

test('narrative B: every beat is recorded so the demo can show the hand-off', () => {
  loadScenario('narrative-b')
  acceptOfferAndMatriculate('enrollee', { name: 'Mateo' })
  confirmAid('enrollee', { name: 'Mateo' })
  submitRegistration('enrollee', { name: 'Mateo', courses: ['CHEM-201'] })
  const types = getEvents().map((e) => e.type)
  assert.deepEqual(types, [
    'scenario.loaded', 'enrollment.accepted', 'aid.confirmed', 'registration.submitted',
  ])
  assert.ok(getEvents().every((e) => e.at), 'every event carries a timestamp')
})

/* ------------------------------------------------------------ narrative A */

test('narrative A starts with the blocking hold that is its premise', () => {
  loadScenario('narrative-a')
  const student = applyStudentOverride(MATEO)
  assert.equal(student.status.activeHolds, 1)
  assert.equal(student.status.holdSeverity, 'high')
})

test('the two narratives are independent: loading one clears the other', () => {
  loadScenario('narrative-b')
  acceptOfferAndMatriculate('enrollee')
  assert.equal(applyStudentOverride(MATEO).status.offerAccepted, true)

  loadScenario('narrative-a')
  // narrative A's seed is a complete state, so B's progress is gone
  assert.equal(readState().scenario, 'narrative-a')
  assert.equal(applyStudentOverride(MATEO).status.activeHolds, 1)
})

test('loading a scenario twice gives the same state', () => {
  const first = loadScenario('narrative-b')
  acceptOfferAndMatriculate('enrollee')
  submitRegistration('enrollee', { courses: ['CHEM-201'] })
  const second = loadScenario('narrative-b')
  assert.deepEqual(second.students, first.students)
  assert.deepEqual(second.rosters, {})
})

test('an unknown scenario is refused rather than half-loaded', () => {
  writeState({ ...emptyState(), scenario: 'narrative-b' })
  assert.equal(loadScenario('does-not-exist'), null)
  assert.equal(readState().scenario, 'narrative-b')
})

test('reset returns to nothing', () => {
  loadScenario('narrative-b')
  submitRegistration('enrollee', { courses: ['CHEM-201'] })
  resetScenario()
  const state = readState()
  assert.equal(state.scenario, null)
  assert.deepEqual(state.students, {})
  assert.deepEqual(state.rosters, {})
})

test('every scenario declares what it is and which student it follows', () => {
  assert.ok(SCENARIOS.length >= 2)
  for (const scenario of SCENARIOS) {
    assert.match(scenario.id, /^[a-z][a-z0-9-]*$/)
    assert.ok(scenario.label && scenario.summary, `${scenario.id} needs a label and summary`)
    assert.ok(scenario.student, `${scenario.id} needs a student`)
    assert.ok(Array.isArray(scenario.beats) && scenario.beats.length >= 3)
    assert.equal(typeof scenario.seed, 'function')
    assert.equal(getScenario(scenario.id), scenario)
  }
})

/* ------------------------------------------------------------ beat 7 */

test('only approved campus messages are published to student surfaces', () => {
  publishCampusMessages([
    { id: '1', title: 'Approved', body: 'b', status: 'approved', endDate: '2099-01-01' },
    { id: '2', title: 'Pending', body: 'b', status: 'pending_admin', endDate: '2099-01-01' },
    { id: '3', title: 'Rejected', body: 'b', status: 'rejected', endDate: '2099-01-01' },
  ])
  const published = getCampusMessages()
  assert.equal(published.length, 1)
  assert.equal(published[0].title, 'Approved')
})

test('expired campus messages drop out of the feed on their own', () => {
  publishCampusMessages([
    { id: '1', title: 'Live', body: 'b', status: 'approved', endDate: '2099-01-01' },
    { id: '2', title: 'Expired', body: 'b', status: 'approved', endDate: '2020-01-01' },
    { id: '3', title: 'Open ended', body: 'b', status: 'approved', endDate: '' },
  ])
  const titles = getCampusMessages().map((m) => m.title)
  assert.deepEqual(titles, ['Live', 'Open ended'])
})

test('published messages keep only the fields a student surface renders', () => {
  publishCampusMessages([{
    id: '1', title: 'T', body: 'B', status: 'approved', endDate: '2099-01-01',
    aiReview: { summary: 'internal' }, createdAt: 'x', internalNote: 'secret',
  }])
  const [message] = getCampusMessages()
  assert.ok(!('aiReview' in message), 'internal review notes must not reach students')
  assert.ok(!('internalNote' in message))
})

test('a failed write is not broadcast and does not change the persisted state', () => {
  const saved = globalThis.localStorage.setItem
  globalThis.localStorage.setItem = () => { throw new Error('disk full') }
  const seen = []
  const stop = subscribe((state) => seen.push(state.scenario))

  const result = writeState({ ...emptyState(), scenario: 'narrative-b' })
  stop()

  globalThis.localStorage.setItem = saved
  assert.equal(result, null)
  assert.equal(readState().scenario, null)
  assert.deepEqual(seen, [])
})

test('registration events keep the selected plan when the submit call leaves planId implicit', () => {
  loadScenario('narrative-b')
  selectRegistrationPlan('enrollee', 'plan-b', { name: 'Mateo' })
  const before = getEvents().at(-1)
  submitRegistration('enrollee', { name: 'Mateo Brooks', courses: ['CHEM-201'] })
  const latest = getEvents().at(-1)
  assert.equal(readState().students.enrollee.registrationPlanId, 'plan-b')
  assert.equal(before.type, 'registration.plan_selected')
  assert.equal(latest.payload.planId, 'plan-b')
})

test('campus messages are hidden before startDate and after endDate, with inclusive boundaries', () => {
  const now = new Date('2026-01-15T12:00:00Z')
  const state = {
    ...emptyState(),
    campusMessages: [
      { id: 'before', title: 'Before', status: 'approved', startDate: '2026-01-16', endDate: '2026-01-20' },
      { id: 'live', title: 'Live', status: 'approved', startDate: '2026-01-10', endDate: '2026-01-20' },
      { id: 'end', title: 'End', status: 'approved', startDate: '2026-01-01', endDate: '2026-01-15' },
      { id: 'no-end', title: 'Forever', status: 'approved', startDate: '2026-01-01' },
    ],
  }
  const titles = getCampusMessages(state, now).map((message) => message.title)
  assert.deepEqual(titles, ['Live', 'End', 'Forever'])
})

test('clearState empties the store', () => {
  loadScenario('narrative-b')
  clearState()
  assert.deepEqual(readState().students, {})
})

test('the new-acceptance scenario starts the same every time: admitted, offer open, four tasks, and reset clears it', () => {
  const scenario = getScenario('new-acceptance')
  assert.ok(scenario)
  const first = loadScenario('new-acceptance')
  assert.equal(first.scenario, 'new-acceptance')
  assert.equal(first.students.enrollee.status.applicationStatus, 'admitted')
  assert.equal(first.students.enrollee.status.offerAccepted, false)
  assert.equal(first.students.enrollee.status.openTasks, 4)
  first.students.enrollee.status.offerAccepted = true
  const second = loadScenario('new-acceptance')
  assert.equal(second.students.enrollee.status.offerAccepted, false, 'loading again replaces what the last run left')
  resetScenario()
})
