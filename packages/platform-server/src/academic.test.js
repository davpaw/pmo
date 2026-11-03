import test from 'node:test'
import assert from 'node:assert/strict'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createRegistrationReadHandlers } from '../../student-registration/src/index.js'
import { createAcademicsReadHandlers } from '../../student-academics/src/index.js'
import { createCatalogReadHandlers } from '../../catalog/src/index.js'
import { createScheduleReadHandlers } from '../../schedule-optimizer/src/index.js'
import { createRecordsReadHandlers } from '../../student-records/src/index.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const academic = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES],
  apiOptions: { factsProvider: () => ({ server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 }, schedule: { hardViolations: 0, unassignedPct: 0 } } }), readHandlers: { ...createRegistrationReadHandlers(), ...createAcademicsReadHandlers(), ...createCatalogReadHandlers(), ...createScheduleReadHandlers(), ...createRecordsReadHandlers() } },
})

const REASON = 'Helping with a registration question'
const STUDENT = 'S1000001'

test('a student reads only their own record; a registrar needs a stated reason and is logged', async () => {
  const h = academic()
  assert.equal((await h.call('student-1', 'GET', '/v1/records/transcript')).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/records/transcript', { query: { subject: STUDENT } })).status, 403)
  assert.equal((await h.call('registrar-1', 'GET', '/v1/records/transcript', { query: { subject: STUDENT } })).status, 400)
  const opened = await h.call('registrar-1', 'GET', '/v1/records/transcript', { query: { subject: STUDENT, accessReason: REASON } })
  assert.equal(opened.status, 200)
  assert.equal(opened.body.data.found, true)
  assert.equal(opened.body.data.official, false)
  assert.ok(h.api.audit.entries().some((entry) => /^access\./.test(entry.event.type)))
})

test('degree progress and course fit come back for the person asked about', async () => {
  const h = academic()
  const progress = await h.call('advisor-1', 'GET', '/v1/academics/degree-progress', { query: { subject: STUDENT, accessReason: REASON } })
  assert.equal(progress.status, 200)
  assert.equal(progress.body.data.projection.basis, 'modeled')
  const fit = await h.call('advisor-1', 'GET', '/v1/academics/course-fit', { query: { subject: STUDENT, accessReason: REASON, courseId: 'GSWS0100' } })
  assert.deepEqual(fit.body.data.prerequisites, { met: true, required: [], source: 'derived-catalog-rule' })
})

test('the catalog and section search are open to a student and carry no people', async () => {
  const h = academic()
  const catalog = await h.call('student-1', 'GET', '/v1/catalog/course-search', { query: { q: 'introduction' } })
  assert.equal(catalog.status, 200)
  assert.equal(catalog.body.data.release, 'v2026.08.30')
  const sections = await h.call('student-1', 'GET', '/v1/registration/course-search', { query: { status: 'open' } })
  assert.equal(sections.status, 200)
  assert.doesNotMatch(JSON.stringify(sections.body.data), /"(instructorId|roomId|studentId)"/)
})

test('schedule scenarios are for scheduling staff, not students', async () => {
  const h = academic()
  assert.equal((await h.call('student-1', 'GET', '/v1/schedule-optimizer/scenario')).status, 403)
  const scenario = await h.call('scheduler-1', 'GET', '/v1/schedule-optimizer/scenario')
  assert.equal(scenario.status, 200)
  assert.equal(scenario.body.data.basis, 'observed')
  const sim = await h.call('registrar-1', 'GET', '/v1/schedule-optimizer/simulation', { query: { demandPct: '130' } })
  assert.equal(sim.body.data.basis, 'modeled')
})

test('a catalog release waits for the registrar, and the catalog manager who proposed it cannot approve it', async () => {
  const h = academic()
  const made = await h.call('catalog-1', 'POST', '/v1/catalog/release-publication', { body: { summary: 'Publish the reviewed draft.' } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  assert.equal((await h.call('catalog-1', 'POST', `${url}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.ok([403, 404].includes((await h.call('advisor-1', 'POST', `${url}/approve`, { body: { rationale: 'Not mine to approve.' } })).status))
  assert.equal((await h.call('registrar-1', 'POST', `${url}/approve`, { body: { rationale: 'Conflicts resolved.' } })).body.proposal.status, 'approved')
})

test('optimizer inputs go to the registrar once, and the handoff goes to the scheduling office', async () => {
  const h = academic()
  const input = await h.call('scheduler-1', 'POST', '/v1/schedule-optimizer/planning-input', { body: { summary: 'Add room constraints for nursing.' } })
  assert.equal(input.status, 202)
  assert.equal(input.body.proposal.status, 'awaiting_approval')
  const url = `/v1/platform/proposals/${input.body.proposal.id}`
  assert.equal((await h.call('registrar-1', 'POST', `${url}/approve`, { body: { rationale: 'Inputs are within policy.' } })).body.proposal.status, 'approved')
  const handoff = await h.call('admin-1', 'POST', '/v1/schedule-optimizer/scheduler-handoff', { body: { summary: 'Prepare the handoff.' } })
  assert.equal(handoff.status, 202)
  assert.equal((await h.call('admin-1', 'POST', `/v1/platform/proposals/${handoff.body.proposal.id}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.equal((await h.call('scheduler-1', 'POST', `/v1/platform/proposals/${handoff.body.proposal.id}/approve`, { body: { rationale: 'Ready for review.' } })).body.proposal.status, 'awaiting_approval')
  assert.equal((await h.call('registrar-1', 'POST', `/v1/platform/proposals/${handoff.body.proposal.id}/approve`, { body: { rationale: 'Registrar also reviewed.' } })).body.proposal.status, 'approved')
})

test('a plan change needs the student’s advisor, and a registration override needs an advisor too', async () => {
  const h = academic()
  for (const path of ['/v1/academics/academic-plan', '/v1/registration/override-request']) {
    const made = await h.call('student-1', 'POST', path, { body: { summary: 'Please review.' } })
    assert.equal(made.status, 202, path)
    const url = `/v1/platform/proposals/${made.body.proposal.id}`
    assert.equal((await h.call('student-1', 'POST', `${url}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
    assert.equal((await h.call('advisor-1', 'POST', `${url}/approve`, { body: { rationale: 'Reasonable.' } })).body.proposal.status, 'approved')
  }
})

test('academic read units are listed as implemented', async () => {
  const h = academic()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  for (const id of ['highered.registration.schedule', 'highered.registration.course-search', 'highered.academics.degree-progress', 'highered.academics.course-fit',
    'highered.catalog.course-search', 'highered.catalog.course-detail', 'highered.catalog.program-catalog', 'highered.schedule-optimizer.scenario',
    'highered.schedule-optimizer.simulation', 'highered.records.transcript', 'highered.records.attendance']) {
    assert.equal(listing.find((unit) => unit.id === id).implemented, true, id)
  }
  const attendance = await h.call('student-1', 'GET', '/v1/records/attendance')
  assert.equal(attendance.status, 200, JSON.stringify(attendance.body))
  assert.equal(attendance.body.workUnitId, 'highered.records.attendance')
  assert.equal(attendance.body.data.found, false, 'the demonstration data has no attendance, and the answer says so')
  assert.equal((await h.call('student-2', 'GET', '/v1/records/attendance', { query: { subject: 'student-1' } })).status, 403)
})
