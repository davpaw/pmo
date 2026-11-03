import test from 'node:test'
import assert from 'node:assert/strict'
import { SERVICES_POLICIES } from '../../../src/contracts/services-policies.js'
import { createSupportReadHandlers } from '../../student-support/src/index.js'
import { createStudentHealthReadHandlers } from '../../student-health/src/index.js'
import { createIdReadHandlers } from '../../student-id/src/index.js'
import { createPeopleReadHandlers } from '../../people/src/index.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const readHandlers = { ...createSupportReadHandlers(), ...createStudentHealthReadHandlers(), ...createIdReadHandlers(), ...createPeopleReadHandlers() }
const services = () => {
  const h = createHarness({
    seedPolicies: [TEST_POLICIES[0], ...SERVICES_POLICIES],
    apiOptions: { readHandlers },
  })
  for (const subject of ['student-1', 'S1000001']) h.api.consent.set(subject, ['student-health:agent'])
  return h
}

const REASON = 'Following up on a student request'
const STUDENT = 'S1000001'
const approve = (h, who, id, rationale = 'Reviewed.') => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale } })

test('a student reads only their own support, health and ID answers', async () => {
  const h = services()
  for (const path of ['/v1/support/case-status', '/v1/student-health/immunization', '/v1/identity/credential-status']) {
    assert.equal((await h.call('student-1', 'GET', path)).status, 200, path)
    assert.equal((await h.call('student-2', 'GET', path, { query: { subject: 'student-1' } })).status, 403, path)
  }
})

test('staff reach only the answers their job needs, and need a stated reason', async () => {
  const h = services()
  const read = (who, path, reason = REASON) => h.call(who, 'GET', path, { query: { subject: STUDENT, accessReason: reason } })
  assert.ok([400, 403].includes((await h.call('coach-1', 'GET', '/v1/support/case-status', { query: { subject: STUDENT } })).status))
  assert.equal((await read('coach-1', '/v1/support/case-status')).status, 200)
  assert.equal((await read('id-office-1', '/v1/identity/credential-status')).status, 200)
  assert.equal((await read('health-1', '/v1/student-health/immunization')).status, 200)
  assert.ok([403, 404].includes((await read('coach-1', '/v1/student-health/immunization')).status))
  assert.ok([403, 404].includes((await read('id-office-1', '/v1/support/case-status')).status))
  assert.ok([403, 404].includes((await read('dept-admin-1', '/v1/identity/credential-status')).status))
  assert.ok([403, 404].includes((await read('admin-1', '/v1/student-health/immunization')).status), 'the administrator does not reach health by default')
})

test('a referral needs the student’s consent, then a support coach, and not the student or the ID office', async () => {
  const h = services()
  const body = { summary: 'Please connect me with counseling.' }
  const needs = await h.call('student-1', 'POST', '/v1/support/referral', { body })
  assert.equal(needs.status, 409)
  assert.equal(needs.body.error.code, 'CONSENT_REQUIRED')
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['support-referral'] } })).status, 200)
  const made = await h.call('student-1', 'POST', '/v1/support/referral', { body })
  assert.equal(made.status, 202)
  const id = made.body.proposal.id
  assert.equal((await approve(h, 'student-1', id)).status, 403)
  assert.ok([403, 404].includes((await approve(h, 'id-office-1', id)).status))
  assert.equal((await approve(h, 'coach-1', id)).body.proposal.status, 'approved')
})

test('a replacement card and an access fix go to the ID office', async () => {
  const h = services()
  for (const path of ['/v1/identity/replacement', '/v1/identity/access-issue']) {
    const made = await h.call('student-1', 'POST', path, { body: { summary: 'My card is damaged.' } })
    assert.equal(made.status, 202, path)
    assert.ok([403, 404].includes((await approve(h, 'coach-1', made.body.proposal.id)).status), path)
    assert.equal((await approve(h, 'id-office-1', made.body.proposal.id)).body.proposal.status, 'approved', path)
  }
})

test('an absence note goes to health staff only', async () => {
  const h = services()
  const made = await h.call('student-1', 'POST', '/v1/student-health/accommodation-note', { body: { summary: 'I need an absence note.' } })
  assert.equal(made.status, 202)
  assert.ok([403, 404].includes((await approve(h, 'admin-1', made.body.proposal.id)).status))
  assert.equal((await approve(h, 'health-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('a role request goes to the administrator, never back to the department that asked', async () => {
  const h = services()
  const made = await h.call('dept-admin-1', 'POST', '/v1/people/role-request', { body: { summary: 'Add advisor access for a new hire.' } })
  assert.equal(made.status, 202)
  assert.ok([403, 404].includes((await approve(h, 'dept-admin-1', made.body.proposal.id)).status))
  assert.equal((await approve(h, 'admin-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('an access review is opened by the administrator and certified by the department', async () => {
  const h = services()
  const made = await h.call('admin-1', 'POST', '/v1/people/access-review', { body: { summary: 'Annual review of department access.' } })
  assert.equal(made.status, 202)
  assert.ok([403, 404].includes((await approve(h, 'admin-1', made.body.proposal.id)).status))
  assert.equal((await approve(h, 'dept-admin-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('the staff directory is for the administrator and department administrators', async () => {
  const h = services()
  assert.equal((await h.call('admin-1', 'GET', '/v1/people/directory', { query: { role: 'registrar' } })).status, 200)
  assert.equal((await h.call('dept-admin-1', 'GET', '/v1/people/directory')).status, 200)
  assert.ok([403, 404].includes((await h.call('student-1', 'GET', '/v1/people/directory')).status))
})

test('units with a handler are listed as implemented, and the ones with no handler are not', async () => {
  const h = services()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  const mine = listing.filter((unit) => unit.effect === 'read' && /^highered\.(support|student-health|identity|people)\./.test(unit.id))
  assert.ok(mine.length >= 4)
  // Derived from the handlers built above, so serving another unit never needs this test edited.
  for (const unit of mine) assert.equal(unit.implemented, unit.id in readHandlers, unit.id)
  for (const id of ['highered.support.case-status', 'highered.student-health.immunization', 'highered.identity.credential-status', 'highered.people.directory', 'highered.people.profile']) {
    assert.equal(listing.find((unit) => unit.id === id).implemented, true, id)
  }
})

test('the profile read answers for the signed-in person, and not for one with no employee record', async () => {
  const h = services()
  const none = await h.call('admin-1', 'GET', '/v1/people/profile')
  assert.equal(none.status, 200, JSON.stringify(none.body))
  assert.equal(none.body.data.found, false)
  assert.notEqual(none.status, 501)
})

test('the appointment read answers through the API for the person and for health staff, and for no one else', async () => {
  const h = services()
  const own = await h.call('student-1', 'GET', '/v1/student-health/appointment')
  assert.equal(own.status, 200, JSON.stringify(own.body))
  assert.equal(own.body.workUnitId, 'highered.student-health.appointment')
  assert.equal(own.body.data.found, false)
  assert.equal((await h.call('student-2', 'GET', '/v1/student-health/appointment', { query: { subject: 'student-1' } })).status, 403)
  assert.ok([400, 403].includes((await h.call('health-1', 'GET', '/v1/student-health/appointment', { query: { subject: STUDENT } })).status), 'health staff need a stated reason')
  const staff = await h.call('health-1', 'GET', '/v1/student-health/appointment', { query: { subject: STUDENT, accessReason: REASON } })
  assert.equal(staff.status, 200, JSON.stringify(staff.body))
  assert.ok([403, 404].includes((await h.call('coach-1', 'GET', '/v1/student-health/appointment', { query: { subject: STUDENT, accessReason: REASON } })).status))
  assert.ok([403, 404].includes((await h.call('admin-1', 'GET', '/v1/student-health/appointment', { query: { subject: STUDENT, accessReason: REASON } })).status), 'the administrator does not reach health by default')
})
