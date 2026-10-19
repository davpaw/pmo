import test from 'node:test'
import assert from 'node:assert/strict'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { createAdmissionsReadHandlers } from '../../admissions/src/index.js'
import { createRecruitingReadHandlers } from '../../recruiting/src/index.js'
import { createEnrollmentReadHandlers } from '../../enrollment/src/index.js'
import { createProgramsReadHandlers } from '../../programs/src/index.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const frontDoor = () => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES],
  apiOptions: { readHandlers: { ...createAdmissionsReadHandlers(), ...createRecruitingReadHandlers(), ...createEnrollmentReadHandlers(), ...createProgramsReadHandlers() } },
})

const REASON = 'Reviewing the application file'

test('the admissions queue is for admissions staff; a student is refused before anything is read', async () => {
  const h = frontDoor()
  const refused = await h.call('student-1', 'GET', '/v1/admissions/queue')
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'ROLE_REQUIRED')
  assert.equal((await h.call('recruiter-1', 'GET', '/v1/admissions/queue')).status, 403)
  const ok = await h.call('reader-1', 'GET', '/v1/admissions/queue')
  assert.equal(ok.status, 200)
  assert.ok(ok.body.data.total >= 0)
  assert.doesNotMatch(JSON.stringify(ok.body.data), /"(name|email|firstName|lastName)"/)
})

test('an applicant sees only their own file; an admissions reader may open one with a stated reason', async () => {
  const h = frontDoor()
  assert.equal((await h.call('student-1', 'GET', '/v1/admissions/application-status')).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'student-2' } })).status, 403)
  assert.equal((await h.call('reader-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'P-0001' } })).status, 400)
  const opened = await h.call('reader-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'P-0001', accessReason: REASON } })
  assert.equal(opened.status, 200)
  assert.equal(opened.body.data.found, true)
  assert.equal('readerId' in opened.body.data, false)
  assert.ok(h.api.audit.entries().some((entry) => /^access\./.test(entry.event.type)), 'the cross-person read is audited')
})

test('recruiting reads are staff-only and carry counts, not people', async () => {
  const h = frontDoor()
  assert.equal((await h.call('student-1', 'GET', '/v1/recruiting/cohort')).status, 403)
  assert.equal((await h.call('reader-1', 'GET', '/v1/recruiting/cohort')).status, 403)
  const cohort = await h.call('recruiter-1', 'GET', '/v1/recruiting/cohort', { query: { campaignId: 'CMP-2' } })
  assert.equal(cohort.status, 200)
  assert.equal('prospectIds' in cohort.body.data, false)
  assert.equal(cohort.body.data.size, cohort.body.data.matched - cohort.body.data.excludedDuplicates - cohort.body.data.excludedNoConsent)
  const profile = await h.call('recruiter-1', 'GET', '/v1/recruiting/prospect-profile', { query: { prospectId: 'P-0001' } })
  assert.equal(profile.status, 200)
  assert.doesNotMatch(JSON.stringify(profile.body.data), /"(name|school|highSchool|phone)"|@/)
})

test('yield scenarios belong to the enrollment manager; an admitted student reads only their own offer', async () => {
  const h = frontDoor()
  assert.equal((await h.call('student-1', 'GET', '/v1/enrollment/yield-scenario')).status, 403)
  assert.equal((await h.call('yield-1', 'GET', '/v1/enrollment/yield-scenario')).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/enrollment/offer')).status, 200)
  assert.equal((await h.call('student-1', 'GET', '/v1/enrollment/offer', { query: { subject: 'student-2' } })).status, 403)
})

test('front-door read units are listed as implemented and the rest stay planned', async () => {
  const h = frontDoor()
  const listing = (await h.call('admin-1', 'GET', '/v1/platform/work-units')).body.workUnits
  for (const id of ['highered.admissions.queue', 'highered.admissions.application-status', 'highered.recruiting.cohort', 'highered.enrollment.yield-scenario']) {
    assert.equal(listing.find((unit) => unit.id === id).implemented, true, id)
  }
  assert.equal(listing.find((unit) => unit.id === 'highered.admissions.decision').implemented, true)
})

test('an admissions decision waits for a director, and the reader who proposed it cannot approve it', async () => {
  const h = frontDoor()
  const made = await h.call('reader-1', 'POST', '/v1/admissions/decision', { body: { subject: 'P-0001', accessReason: REASON, outcome: 'admit', summary: 'Strong file; complete documents.' } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  assert.equal(made.body.proposal.status, 'awaiting_approval')
  assert.equal((await h.call('reader-1', 'POST', `${url}/approve`, { body: { rationale: 'Mine.' } })).status, 403)
  assert.equal((await h.call('director-1', 'POST', `${url}/approve`, { body: { rationale: 'File supports it.' } })).body.proposal.status, 'approved')
})

test('an offer strategy needs both the enrollment manager and a financial aid reviewer', async () => {
  const h = frontDoor()
  const made = await h.call('director-1', 'POST', '/v1/enrollment/offer-strategy', { body: { summary: 'Targeted aid for the open cohort.' } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  const first = await h.call('yield-1', 'POST', `${url}/approve`, { body: { rationale: 'Within the yield plan.' } })
  assert.equal(first.status, 200)
  assert.equal(first.body.proposal.status, 'awaiting_approval')
  const second = await h.call('aid-1', 'POST', `${url}/approve`, { body: { rationale: 'Aid budget allows it.' } })
  assert.equal(second.body.proposal.status, 'approved')
})

test('program reads are open to a student, and carry counts only', async () => {
  const h = frontDoor()
  const details = await h.call('student-1', 'GET', '/v1/programs/program-details', { query: { major: 'Theatre Arts, BA' } })
  assert.equal(details.status, 200)
  assert.equal(details.body.data.found, true)
  const impact = await h.call('curriculum-1', 'GET', '/v1/programs/curriculum-map', { query: { revisionId: 'CR-102' } })
  assert.equal(impact.status, 200)
  assert.equal(impact.body.data.basis, 'modeled')
  assert.equal(impact.body.data.catalogReleaseId, 'v2026.08.30')
  assert.doesNotMatch(JSON.stringify(impact.body.data), /"(studentId|name|email)"/)
  assert.equal((await h.call('dean-1', 'GET', '/v1/programs/curriculum-map')).status, 200)
  assert.equal((await h.call('recruiter-1', 'GET', '/v1/programs/curriculum-map')).status, 403)
})
