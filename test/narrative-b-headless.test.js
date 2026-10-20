/**
 * Narrative B without a browser: "Enroll -> register -> go to class".
 *
 * test/smoke.test.js walks the same story in Chrome and is skipped when no
 * Chrome is installed. This drives the presenter's own beat controls against
 * the shared store and reads what each surface reads (the lifecycle status the
 * portal renders, the roster the educator sees, the campus feed the student
 * sees), so the hand-offs are checked on every `npm test`.
 */

import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import {
  applyStudentOverride, getCampusMessages, getEventLog, getRoster, loadScenario, publishCampusMessages, readState, resetScenario,
} from '../packages/demo-state/src/index.js'
import { buildPortalLifecycleStatus } from '../packages/student-portal/src/lifecycle-status.js'
import { GUIDED_TOURS, NARRATIVE_B_BEATS } from '../src/demo-controls.js'

const makeStorage = () => {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  }
}

beforeEach(() => {
  globalThis.localStorage = makeStorage()
})

const MATEO = {
  id: 'enrollee', name: 'Mateo Brooks', roles: ['enrollee'],
  status: { studyLoad: 'Pre-enrollment', financialAid: 'Pending', activeHolds: 1, holdSeverity: 'medium' },
}

/** What the student portal shows for Mateo right now. */
const portal = () => {
  const status = buildPortalLifecycleStatus(applyStudentOverride(MATEO))
  return { stage: status.lifecycle.lifecycleStage, cards: status.actionCards }
}
const beat = (id) => NARRATIVE_B_BEATS.find((item) => item.id === id).action('enrollee', 'Mateo')
const traceTypes = () => getEventLog().map((event) => event.type)

test('narrative B: the presenter controls carry Mateo from admitted to an active student, one surface agreeing with the next', () => {
  loadScenario('narrative-b')
  assert.equal(portal().stage, 'admitted')
  assert.deepEqual(getRoster('CHEM-201'), [])

  beat('accept')
  assert.equal(portal().stage, 'enrolled')

  beat('aid')
  assert.equal(portal().stage, 'enrolled', 'clearing a hold must not move the stage')
  assert.equal(applyStudentOverride(MATEO).status.activeHolds, 0)

  beat('plan')
  assert.equal(readState().students.enrollee.registrationPlanId, 'plan-b')
  assert.equal(portal().stage, 'enrolled', 'picking a schedule is not registering')
  assert.deepEqual(getRoster('CHEM-201'), [], 'nobody is on a roster before registration is submitted')

  beat('submit')
  assert.equal(portal().stage, 'registered')
  assert.deepEqual(getRoster('CHEM-201'), [{ studentId: 'enrollee', name: 'Mateo' }], 'the educator roster gains the student')
  assert.equal(getRoster('MATH-140').length, 1)

  beat('term')
  assert.equal(portal().stage, 'active_student')
  assert.equal(getRoster('CHEM-201').length, 1, 'the roster survives the term starting')
})

test('narrative B: every beat leaves one ordered trace entry and the log outlives a scenario reload', () => {
  loadScenario('narrative-b')
  for (const item of NARRATIVE_B_BEATS) beat(item.id)
  assert.deepEqual(traceTypes(), [
    'scenario.loaded', 'enrollment.accepted', 'aid.confirmed', 'registration.plan_selected', 'registration.submitted', 'term.started',
  ])
  const before = traceTypes().length
  resetScenario()
  assert.ok(traceTypes().length > before, 'a reset is recorded rather than erasing history')
  assert.deepEqual(getRoster('CHEM-201'), [], 'the roster state is reset with the scenario')
})

test('narrative B: re-running the story from the seed gives the same result', () => {
  const run = () => {
    loadScenario('narrative-b')
    for (const item of NARRATIVE_B_BEATS) beat(item.id)
    return { stage: portal().stage, roster: getRoster('CHEM-201'), plan: readState().students.enrollee.registrationPlanId }
  }
  assert.deepEqual(run(), run())
})

test('narrative B: only an approved, in-window campus message reaches the student feed', () => {
  loadScenario('narrative-b')
  for (const item of NARRATIVE_B_BEATS) beat(item.id)
  publishCampusMessages([
    { id: 'm1', title: 'Welcome Mixer', body: 'Friday 6pm', status: 'approved', endDate: '2099-01-01' },
    { id: 'm2', title: 'Unapproved draft', body: 'never', status: 'pending_admin', endDate: '2099-01-01' },
    { id: 'm3', title: 'Last year', body: 'gone', status: 'approved', endDate: '2001-01-01' },
  ])
  assert.deepEqual(getCampusMessages().map((message) => message.id), ['m1'])
  assert.equal(traceTypes().at(-1), 'campus.published')
  assert.deepEqual(getEventLog().at(-1).payload.messageIds, ['m1', 'm3'])
})

test('narrative B: the beat sheet names seven beats and each control it points at really exists', () => {
  const beats = GUIDED_TOURS['narrative-b'].beats
  assert.equal(beats.length, 7)
  const controls = new Set(NARRATIVE_B_BEATS.map((item) => item.id))
  const claimed = beats.filter((item) => item.demoAction).map((item) => item.demoAction)
  assert.deepEqual(claimed, ['accept', 'aid', 'plan', 'submit', 'term'])
  for (const id of claimed) assert.ok(controls.has(id))
  assert.match(beats[5].persona, /Educator/, 'beat 6 is the educator roster')
  assert.match(beats[6].href, /^\/campus\//, 'beat 7 is the campus message')
})
