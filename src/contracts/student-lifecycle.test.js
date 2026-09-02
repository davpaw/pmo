import test from 'node:test'
import assert from 'node:assert/strict'

import {
  STUDENT_LIFECYCLE_STATE_MODEL,
  buildStudentLifecycleState,
} from './student-lifecycle.js'

const stage = (input) => buildStudentLifecycleState(input).lifecycleStage

test('every declared state is on the forward path or declared terminal', () => {
  const { states, orderedStages, terminalStages } = STUDENT_LIFECYCLE_STATE_MODEL
  const declared = new Set(states.map((s) => s.id))
  for (const id of orderedStages) {
    assert.ok(declared.has(id), `orderedStages lists "${id}" with no matching state`)
  }
  for (const id of terminalStages) {
    assert.ok(declared.has(id), `terminalStages lists "${id}" with no matching state`)
  }
  for (const id of declared) {
    assert.ok(orderedStages.includes(id) || terminalStages.includes(id),
      `state "${id}" is neither on the forward path nor declared terminal`)
  }
  // the two sets must not overlap, or "off-path" loses its meaning
  for (const id of terminalStages) {
    assert.ok(!orderedStages.includes(id), `"${id}" cannot be both ordered and terminal`)
  }
})

test('nextAllowed only names real stages', () => {
  const declared = new Set(STUDENT_LIFECYCLE_STATE_MODEL.states.map((s) => s.id))
  for (const state of STUDENT_LIFECYCLE_STATE_MODEL.states) {
    for (const next of state.nextAllowed || []) {
      assert.ok(declared.has(next), `${state.id}.nextAllowed names unknown stage "${next}"`)
    }
  }
})

test('an empty student is a prospect', () => {
  assert.equal(stage({}), 'prospect')
})

test('the documented forward path resolves stage by stage', () => {
  assert.equal(stage({ applicationStatus: 'submitted' }), 'applicant')
  assert.equal(stage({ applicationStatus: 'under_review' }), 'applicant')
  assert.equal(stage({ applicationStatus: 'more_info_needed' }), 'more_info_needed')
  assert.equal(stage({ applicationStatus: 'admitted' }), 'admitted')
  assert.equal(stage({ hasAcceptedOffer: true }), 'admitted')
  assert.equal(stage({ applicationStatus: 'admitted', hasCompletedMatriculation: true }), 'enrolled')
  assert.equal(stage({ enrollmentStatus: 'enrolled' }), 'enrolled')
  assert.equal(stage({ registrationStatus: 'registered' }), 'registered')
})

test('classes starting promotes a registered student to active', () => {
  // The documented transition: "Registered -> Active student after classes
  // start and the student becomes part of the live academic record."
  assert.equal(stage({ registrationStatus: 'registered', hasActiveTerm: true }), 'active_student')
  assert.equal(stage({ enrollmentStatus: 'enrolled', hasActiveTerm: true }), 'active_student')
})

test('an active-term flag cannot promote a student who has not progressed', () => {
  // The guard used to be `hasActiveTerm && stage !== 'registered'`, so a
  // prospect carrying a stray flag was reported as an active student while a
  // genuinely registered one was blocked.
  assert.equal(stage({ hasActiveTerm: true }), 'prospect')
  assert.equal(stage({ applicationStatus: 'submitted', hasActiveTerm: true }), 'applicant')
  assert.equal(stage({ applicationStatus: 'admitted', hasActiveTerm: true }), 'admitted')
})

test('a registration in progress reads as enrolled, not registered', () => {
  assert.equal(stage({ registrationStatus: 'ready_to_submit' }), 'enrolled')
  assert.equal(stage({ registrationStatus: 'pending_submission' }), 'enrolled')
})

test('a blocking hold does not change the stage', () => {
  // Holds gate the next action; they are deliberately not part of the stage.
  const holds = [{ id: 'h1', isBlocking: true, status: 'active', severity: 'high' }]
  assert.equal(stage({ registrationStatus: 'registered', holds }), 'registered')
  const built = buildStudentLifecycleState({ registrationStatus: 'registered', holds })
  assert.ok(built.holds.some((hold) => hold.isBlocking), 'the hold is still reported')
})

test('every readiness check the model documents is a known key', () => {
  const built = buildStudentLifecycleState({ applicationStatus: 'admitted' })
  assert.equal(typeof built.readiness, 'object')
  for (const key of Object.keys(built.readiness)) {
    assert.equal(typeof built.readiness[key], 'boolean', `readiness.${key} should be boolean`)
  }
})

test('a denied applicant is reachable and reapplies from the start', () => {
  const denied = STUDENT_LIFECYCLE_STATE_MODEL.states.find((s) => s.id === 'denied')
  assert.ok(denied, 'applicant.nextAllowed names "denied", so it must be a declared state')
  assert.deepEqual(denied.nextAllowed, ['prospect'])
  const applicant = STUDENT_LIFECYCLE_STATE_MODEL.states.find((s) => s.id === 'applicant')
  assert.ok(applicant.nextAllowed.includes('denied'))
})

test('every transition rule names states that exist', () => {
  const declared = new Set(STUDENT_LIFECYCLE_STATE_MODEL.states.map((s) => s.label))
  for (const rule of STUDENT_LIFECYCLE_STATE_MODEL.transitionRules) {
    const [, from, to] = rule.match(/^(.+?) -> (.+?) (?:when|after)/) || []
    if (!from || !to) continue
    assert.ok(declared.has(from), `transition rule names unknown state "${from}"`)
    assert.ok(declared.has(to), `transition rule names unknown state "${to}"`)
  }
})

test('the forward path is monotonic through orderedStages', () => {
  // Applying the narrative-B beats in order must never move a student backwards.
  const order = STUDENT_LIFECYCLE_STATE_MODEL.orderedStages
  const beats = [
    { applicationStatus: 'admitted' },
    { applicationStatus: 'admitted', hasAcceptedOffer: true },
    { applicationStatus: 'admitted', hasAcceptedOffer: true, hasCompletedMatriculation: true },
    { applicationStatus: 'admitted', hasCompletedMatriculation: true, registrationStatus: 'registered' },
    { applicationStatus: 'admitted', hasCompletedMatriculation: true, registrationStatus: 'registered', hasActiveTerm: true },
  ]
  let lastIndex = -1
  for (const beat of beats) {
    const index = order.indexOf(stage(beat))
    assert.ok(index >= lastIndex, `stage went backwards to ${stage(beat)}`)
    lastIndex = index
  }
  assert.equal(stage(beats.at(-1)), 'active_student')
})
