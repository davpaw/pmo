import test from 'node:test'
import assert from 'node:assert/strict'
import { policyImpact, validatePolicyChange } from './policy-impact.js'
import { createHarness } from './test-harness.js'

// Step 8.16.9: a Provost-only projection of an academic-rule change. Counts only; a figure with no source is null with a reason.
const section = (course, number, term = 'F26') => ({ term_code: term, course_code: course, section_code: number, capacity: 30 })
const row = (course, student, status, term = 'F26') => ({ term_code: term, course_code: course, section_code: '01', student_id: student, status })
const CHANGE = { kind: 'add_prerequisite', courseId: 'BIO301', prerequisiteId: 'BIO201' }

test('it counts enrolled students with no recorded completion of the prerequisite, and names no one', () => {
  const out = policyImpact({
    change: CHANGE, sectionRows: [section('BIO 301', '01'), section('BIO 301', '02')],
    enrollmentRows: [row('BIO 301', 's1', 'enrolled'), row('BIO 301', 's2', 'registered'), row('BIO 301', 's3', 'enrolled'), row('BIO 301', 's4', 'waitlisted'), row('BIO 201', 's1', 'completed', 'F25')],
  })
  assert.equal(out.label, 'projection')
  assert.deepEqual([out.sectionsInvolved, out.enrolledNow, out.affected.value], [2, 3, 2])
  assert.doesNotMatch(JSON.stringify(out), /s1|s2|s3|s4/)
})

test('without completion records the affected count is null with a reason, never zero', () => {
  const out = policyImpact({ change: CHANGE, sectionRows: [section('BIO 301', '01')], enrollmentRows: [row('BIO 301', 's1', 'enrolled')] })
  assert.deepEqual(out.affected, { value: null, reason: 'no_completion_records' })
  for (const name of ['graduationDelay', 'capacity', 'cost']) assert.equal(out[name].value, null, name)
  assert.equal(out.graduationDelay.reason, 'no_degree_requirement_source')
})

test('an unknown course is refused, and invalid changes are refused with a code', () => {
  assert.equal(policyImpact({ change: CHANGE, sectionRows: [section('ENG 202', '01')] }).error.code, 'COURSE_UNKNOWN')
  assert.equal(validatePolicyChange({ kind: 'drop_everything', course: 'BIO 301' }).error.code, 'CHANGE_KIND_UNKNOWN')
  assert.equal(validatePolicyChange({ kind: 'add_prerequisite', course: '' }).error.code, 'COURSE_REQUIRED')
  assert.equal(validatePolicyChange({ kind: 'add_prerequisite', course: 'BIO 301' }).error.code, 'PREREQUISITE_REQUIRED')
  assert.equal(validatePolicyChange({ kind: 'add_prerequisite', course: 'BIO 301', prerequisite: 'bio301' }).error.code, 'PREREQUISITE_SELF')
  assert.deepEqual(validatePolicyChange({ kind: 'add_prerequisite', course: 'BIO 301', prerequisite: 'BIO 201' }).change, CHANGE)
})

test('only the Provost can read it, and the route refuses bad input', async () => {
  const h = createHarness()
  const path = '/v1/platform/provost/policy-impact', query = { kind: 'add_prerequisite', course: 'BIO301', prerequisite: 'BIO201' }
  for (const actor of ['student-1', 'advisor-1', 'registrar-1']) assert.equal((await h.call(actor, 'GET', path, { query })).status, 403, actor)
  assert.equal((await h.call('exec-1', 'GET', path, { query: { kind: 'nope', course: 'BIO301' } })).status, 400)
  const unknown = await h.call('exec-1', 'GET', path, { query })
  assert.equal(unknown.status, 404)
})
