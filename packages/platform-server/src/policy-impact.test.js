import test from 'node:test'
import assert from 'node:assert/strict'
import { policyImpact, validatePolicyChange } from './policy-impact.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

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

// Step 8.16.10: the governed hand-off. The Provost files a request; the server recomputes the projection; only the registrar opens the list.
const rows = {
  sections: [section('BIO 301', '01'), section('BIO 301', '02')],
  enrollments: [row('BIO 301', 's1', 'enrolled'), row('BIO 301', 's2', 'enrolled'), row('BIO 301', 's3', 'registered'), row('BIO 201', 's1', 'completed', 'F25')],
}
const seeded = () => {
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES] })
  h.api.imports.datasetRows = (name) => rows[name] ?? []
  return h
}
const ask = { payload: { kind: 'add_prerequisite', course: 'BIO 301', prerequisite: 'BIO 201' }, rationale: 'Students reach BIO 301 without the preparation.' }

test('only the Provost can file the request, and it carries the recomputed count and a registrar-only list path', async () => {
  const h = seeded()
  for (const actor of ['student-1', 'advisor-1', 'registrar-1']) assert.equal((await h.call(actor, 'POST', '/v1/academics/policy-change', { body: ask })).status, 403, actor)
  const filed = await h.call('exec-1', 'POST', '/v1/academics/policy-change', { body: { ...ask, payload: { ...ask.payload, affected: 0, projection: { enrolledNow: 99 } } } })
  assert.equal(filed.status, 202, JSON.stringify(filed.body))
  const stored = (await h.call('exec-1', 'GET', `/v1/platform/proposals/${filed.body.proposal.id}`)).body.proposal
  const step = stored.steps[0]
  assert.equal(step.payload.affectedStudents.count, 2, 'two enrolled students lack a recorded completion; the client figures are ignored')
  assert.equal(step.payload.projection.enrolledNow, 3)
  assert.equal(step.payload.label, 'projection')
  assert.doesNotMatch(JSON.stringify(stored), /"s[123]"/, 'no student is named in the request')
  assert.match(step.payload.affectedStudents.listPath, /^\/v1\/platform\/registrar\/policy-impact\/students\?/)
})

test('a request for an unknown course or an invalid change is refused, and nothing is filed', async () => {
  const h = seeded()
  const bad = await h.call('exec-1', 'POST', '/v1/academics/policy-change', { body: { ...ask, payload: { kind: 'add_prerequisite', course: 'ZZZ 999', prerequisite: 'BIO 201' } } })
  assert.equal(bad.status, 409); assert.equal(bad.body.error.code, 'COURSE_UNKNOWN')
  const self = await h.call('exec-1', 'POST', '/v1/academics/policy-change', { body: { ...ask, payload: { kind: 'add_prerequisite', course: 'BIO 301', prerequisite: 'BIO301' } } })
  assert.equal(self.body.error.code, 'PREREQUISITE_SELF')
})

test('the list of affected students opens for the registrar only', async () => {
  const h = seeded()
  const query = { kind: 'add_prerequisite', course: 'BIO301', prerequisite: 'BIO201', term: 'F26' }
  for (const actor of ['student-1', 'advisor-1', 'exec-1']) assert.equal((await h.call(actor, 'GET', '/v1/platform/registrar/policy-impact/students', { query })).status, 403, actor)
  const opened = await h.call('registrar-1', 'GET', '/v1/platform/registrar/policy-impact/students', { query })
  assert.equal(opened.status, 200)
  assert.deepEqual(opened.body.students, ['s2', 's3'])
  assert.equal(opened.body.label, 'projection')
})

test('nothing changes until the registrar decides, and the audit shows who proposed and who approved', async () => {
  const h = seeded()
  const filed = await h.call('exec-1', 'POST', '/v1/academics/policy-change', { body: ask })
  const id = filed.body.proposal.id
  assert.equal(filed.body.proposal.status, 'awaiting_approval')
  assert.deepEqual(filed.body.proposal.decision.requiredApprovals.map((item) => item.role), ['registrar'])
  const inbox = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  assert.ok(inbox.body.queue.some((item) => item.id === id), 'the registrar sees it waiting')
  const effect = (await h.call('registrar-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal.effects[0]
  assert.match(effect.notice, /sends it to the registrar to carry out/)
  assert.equal((await h.call('exec-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: {} })).status, 403, 'the Provost cannot approve their own request')
  assert.ok([403, 404].includes((await h.call('student-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: {} })).status), 'a student can neither see nor decide it')
  const approved = await h.call('registrar-1', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'The change is reasonable and the registrar will implement it.' } })
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  const detail = (await h.call('registrar-1', 'GET', `/v1/platform/proposals/${id}`)).body.proposal
  assert.deepEqual(detail.approvals.map((item) => [item.actorId, item.role]), [['registrar-1', 'registrar']])
  const trail = h.api.audit.entries().map((entry) => entry.event).filter((event) => JSON.stringify(event).includes(id))
  const actors = (type) => trail.filter((event) => event.type === type).map((event) => event.actor?.id ?? event.actorId)
  assert.deepEqual(actors('proposal.requested'), ['exec-1'], 'the Provost proposed')
  assert.ok(trail.some((event) => /approv/.test(event.type) && (event.actor?.id ?? event.actorId) === 'registrar-1'), `the registrar approved: ${trail.map((event) => event.type)}`)
})
