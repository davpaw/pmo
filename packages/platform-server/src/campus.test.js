import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMPUS_POLICIES } from '../../../src/contracts/campus-policies.js'
import { createHousingReadHandlers } from '../../dorms/src/index.js'
import { createDiningReadHandlers } from '../../food-plans/src/index.js'
import { createParkingReadHandlers } from '../../parking/src/index.js'
import { createSafetyReadHandlers } from '../../safety/src/index.js'
import { createCampusLifeReadHandlers } from '../../campus-life/src/index.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const campus = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...CAMPUS_POLICIES],
  apiOptions: { readHandlers: { ...createHousingReadHandlers(), ...createDiningReadHandlers(), ...createParkingReadHandlers(), ...createSafetyReadHandlers(), ...createCampusLifeReadHandlers() } },
})

const approve = (h, who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed.' } })
const refused = (response) => [403, 404].includes(response.status)

test('a student reads their own housing, dining and parking answers and not another student’s', async () => {
  const h = campus()
  for (const path of ['/v1/housing/assignment', '/v1/dining/meal-plan-balance', '/v1/parking/permit']) {
    assert.equal((await h.call('student-1', 'GET', path)).status, 200, path)
    assert.equal((await h.call('student-2', 'GET', path, { query: { subject: 'student-1' } })).status, 403, path)
  }
})

test('open beds, lot availability, event search and emergency guidance are open to a signed-in student', async () => {
  const h = campus()
  for (const path of ['/v1/housing/available-rooms', '/v1/dining/menu', '/v1/campus-life/club-directory', '/v1/parking/availability', '/v1/campus-life/event-search', '/v1/safety/emergency-guidance']) {
    assert.equal((await h.call('student-1', 'GET', path)).status, 200, path)
  }
})

test('draft events never reach a student', async () => {
  const h = campus()
  const events = (await h.call('student-1', 'GET', '/v1/campus-life/event-search')).body.data.events
  assert.ok(events.length > 0)
  assert.ok(events.every((event) => !('status' in event)))
})

test('the safety brief is counts for a responder, and a student is told it is not available', async () => {
  const h = campus()
  const brief = (await h.call('safety-1', 'GET', '/v1/safety/incident-status')).body.data
  assert.equal(brief.found, true)
  assert.doesNotMatch(JSON.stringify(brief), /SIM-|E\d{5}|S1\d{6}/)
  const student = (await h.call('student-1', 'GET', '/v1/safety/incident-status')).body.data
  assert.equal(student.found, false)
  assert.equal(student.open, undefined)
})

test('maintenance and visitor requests go to the housing coordinator', async () => {
  const h = campus()
  for (const path of ['/v1/housing/maintenance-request', '/v1/housing/visitor-registration']) {
    const made = await h.call('student-1', 'POST', path, { body: { summary: 'The bathroom light is out.' } })
    assert.equal(made.status, 202, path)
    assert.ok(refused(await approve(h, 'dining-1', made.body.proposal.id)), path)
    assert.equal((await approve(h, 'housing-1', made.body.proposal.id)).body.proposal.status, 'approved', path)
  }
})

test('a plan change goes to the dining manager and a permit to the parking manager', async () => {
  const h = campus()
  const plan = await h.call('student-1', 'POST', '/v1/dining/plan-change', { body: { summary: 'Move to a smaller plan.' } })
  assert.ok(refused(await approve(h, 'parking-1', plan.body.proposal.id)))
  assert.equal((await approve(h, 'dining-1', plan.body.proposal.id)).body.proposal.status, 'approved')
  const permit = await h.call('student-1', 'POST', '/v1/parking/permit-request', { body: { summary: 'I need a commuter permit.' } })
  assert.ok(refused(await approve(h, 'dining-1', permit.body.proposal.id)))
  assert.equal((await approve(h, 'parking-1', permit.body.proposal.id)).body.proposal.status, 'approved')
})

test('a citation appeal is decided by student affairs, never by the parking office that issued it', async () => {
  const h = campus()
  const made = await h.call('student-1', 'POST', '/v1/parking/citation', { body: { summary: 'I appeal this ticket.' } })
  assert.equal(made.status, 202)
  assert.ok(refused(await approve(h, 'parking-1', made.body.proposal.id)))
  assert.equal((await approve(h, 'affairs-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('an escort request is taken by a safety responder', async () => {
  const h = campus()
  const made = await h.call('student-1', 'POST', '/v1/safety/escort-request', { body: { summary: 'Escort me from the library.' } })
  assert.equal(made.status, 202)
  assert.ok(refused(await approve(h, 'housing-1', made.body.proposal.id)))
  assert.equal((await approve(h, 'safety-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('a campus announcement is approved by student affairs, not by the moderator who drafts it', async () => {
  const h = campus()
  const made = await h.call('moderator-1', 'POST', '/v1/campus-life/campus-message', { body: { summary: 'Fall cookout announcement to residents.' } })
  assert.equal(made.status, 202)
  assert.ok(refused(await approve(h, 'moderator-1', made.body.proposal.id)))
  assert.equal((await approve(h, 'affairs-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('units with a handler are listed as implemented', async () => {
  const h = campus()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  for (const id of ['highered.housing.assignment', 'highered.housing.resident-assistant', 'highered.housing.package-status', 'highered.dining.meal-plan-balance', 'highered.dining.menu', 'highered.parking.permit', 'highered.safety.incident-status', 'highered.campus-life.event-search', 'highered.campus-life.club-directory']) {
    assert.equal(listing.find((unit) => unit.id === id).implemented, true, id)
  }
})

test('the resident assistant and package reads answer for the student, and not for another student', async () => {
  const h = campus()
  for (const path of ['/v1/housing/resident-assistant', '/v1/housing/package-status']) {
    const own = await h.call('student-1', 'GET', path)
    assert.equal(own.status, 200, `${path} ${JSON.stringify(own.body)}`)
    assert.equal(own.body.data.found, false, 'no data or no assignment for this demonstration person, and the answer says so')
    assert.equal((await h.call('student-2', 'GET', path, { query: { subject: 'student-1' } })).status, 403, path)
    assert.ok(refused(await h.call('dining-1', 'GET', path, { query: { subject: 'student-1', accessReason: 'Checking on a student request' } })), `${path}: a dining manager does not reach housing`)
  }
})

test('the dining menu is open to a signed-in person, answers instead of 501, and is not open to someone who is not signed in', async () => {
  const h = campus()
  const answer = await h.call('student-1', 'GET', '/v1/dining/menu', { query: { meal: 'dinner' } })
  assert.equal(answer.status, 200, JSON.stringify(answer.body))
  assert.equal(answer.body.workUnitId, 'highered.dining.menu')
  assert.equal(answer.body.data.found, false, 'the demonstration data has no menus, and the answer says so')
  assert.equal((await h.call('dining-1', 'GET', '/v1/dining/menu')).status, 200)
  assert.equal((await h.call('nobody-signed-in', 'GET', '/v1/dining/menu')).status, 401)
})

test('the club directory is open to a signed-in person, answers instead of 501, and is not open to someone who is not signed in', async () => {
  const h = campus()
  const answer = await h.call('student-1', 'GET', '/v1/campus-life/club-directory', { query: { q: 'robotics' } })
  assert.equal(answer.status, 200, JSON.stringify(answer.body))
  assert.equal(answer.body.workUnitId, 'highered.campus-life.club-directory')
  assert.equal(answer.body.data.found, false, 'the demonstration data has no club directory, and the answer says so')
  assert.equal((await h.call('moderator-1', 'GET', '/v1/campus-life/club-directory')).status, 200)
  assert.equal((await h.call('nobody-signed-in', 'GET', '/v1/campus-life/club-directory')).status, 401)
})
