import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { suiteModules } from './suite.js'
import { rolloutFixture } from './rollout-fixture.test-support.mjs'

// Step 8.1.10: the eight connected journeys (admissions status for a student and a registrar, an enrollment offer for an advisor and an
// admissions director, a named program for four roles) run against the real launcher with real signed identities and the suite's own
// modules, not a role-switch fixture. The page is rendered the way the browser renders it, and what the server refused never appears in it.

const page = (store) => renderAppHtml(store.getState(), store.meta)
const REASON = 'Checking the application file'
const moduleFor = (roleId) => suiteModules.find((module) => module.role.id === roleId)

/** A signed-in host for one suite role, as one of that role's real identities. */
const as = async (fixture, roleId, identity) => {
  const module = moduleFor(roleId)
  const store = createHost({ modules: suiteModules, platform: { url: fixture.url, development: true, devToken: fixture.tokens[identity], fetchImpl: fixture.transport(identity) } })
  await store.ready
  if (store.getState().role !== roleId) assert.equal(store.setRole(roleId).ok, true, roleId)
  assert.ok(module.platform.roles.includes(identity), `${identity} is one of ${roleId}'s platform roles`)
  return store
}
/** Ask in words, then confirm the read with the typed inputs: nothing is read until the second step. */
const read = async (store, utterance, values) => {
  await store.ask(utterance)
  const suggestion = store.getState().suggestion
  assert.ok(suggestion, `no service was suggested for ${store.getState().role}: ${utterance}; ${JSON.stringify(store.getState().answer)}`)
  await store.submitSuggestion(values)
  return { suggestion, html: page(store), state: store.getState() }
}
const refusal = (result, ...absent) => {
  assert.ok(!/data-read-status/.test(result.html), 'a refusal shows no status card')
  for (const text of absent) assert.ok(!result.html.includes(text), `${text} reached the page`)
  assert.ok(result.state.submission?.status && !['loaded', 'partial'].includes(result.state.submission.status), `submission ${result.state.submission?.status}`)
}

test('the eight connected journeys, against the real launcher with real identities', async (t) => {
  const fixture = await rolloutFixture(t, { demonstration: true, requestSpacingMs: 510 })
  await fixture.seed()
  const studentId = fixture.identities.student.id, otherId = fixture.identities['student-other'].id

  // admissions | student: their own status (this student has no application), and never a peer's.
  let store = await as(fixture, 'student', 'student')
  let result = await read(store, 'What is the status of my application?', {})
  assert.equal(result.suggestion.workUnitId, 'highered.admissions.application-status')
  assert.ok(!/data-read-status/.test(result.html) && result.state.submission.status === 'no-result', `an empty answer is reported as empty, not as a status: ${result.state.submission.status}`)
  store = await as(fixture, 'student', 'student')
  result = await read(store, 'What is the status of my application?', { subject: otherId, accessReason: REASON })
  refusal(result, otherId)

  // admissions | registrar: a named applicant with a stated reason, and the reason is required.
  store = await as(fixture, 'registrar', 'registrar')
  await store.ask('What is the status of the application for this student?')
  assert.deepEqual((await store.submitSuggestion({ subject: 'S1000003' })).fields, [{ field: 'accessReason', code: 'READ_PARAMETER_REQUIRED' }], 'a reason is needed before any request')
  await store.ask('What is the status of the application for this student?')
  await store.submitSuggestion({ subject: 'S1000003', accessReason: REASON })
  let html = page(store)
  assert.match(html, /data-read-status="application"/)
  assert.match(html, /ds-pill ds-pill--info[^>]*>In review</)
  assert.ok(!/demonstration:|application-demo|transcript-3|interview/.test(html), 'no reference or identifier reached the page')

  // enrollment | advisor: an assigned student (no offer on file) is answered; an unassigned applicant is refused.
  store = await as(fixture, 'advisor', 'advisor')
  result = await read(store, 'Review an enrollment offer', { subject: studentId, accessReason: REASON })
  assert.ok(!/data-read-status/.test(result.html) && result.state.submission.status === 'no-result', 'an assigned student with no offer is told so')
  store = await as(fixture, 'advisor', 'advisor')
  result = await read(store, 'Review an enrollment offer', { subject: 'S1000002', accessReason: REASON })
  refusal(result, 'offer-demo', '500')

  // enrollment | admissions: the director reads a permitted offer; the reader, in the same shell, is refused.
  store = await as(fixture, 'admissions', 'admissions-director')
  result = await read(store, 'Review an enrollment offer', { subject: 'S1000002', accessReason: REASON })
  assert.match(result.html, /data-read-status="offer"/)
  assert.match(result.html, /ds-pill ds-pill--info[^>]*>Open</)
  assert.ok(!/offer-demo/.test(result.html))
  store = await as(fixture, 'admissions', 'admissions-reader')
  await store.ask('Review an enrollment offer')
  if (store.getState().suggestion) {
    await store.submitSuggestion({ subject: 'S1000002', accessReason: REASON })
    refusal({ html: page(store), state: store.getState() }, 'offer-demo')
  }
  assert.ok(!/data-read-status="offer"/.test(page(store)), 'the reader is shown no offer')

  // programs | student, advisor, registrar, catalog-manager: one real named program, an unknown one is not found.
  for (const [roleId, identity] of [['student', 'student'], ['advisor', 'advisor'], ['registrar', 'registrar'], ['catalog-manager', 'catalog-manager']]) {
    store = await as(fixture, roleId, identity)
    result = await read(store, 'What does the Theatre major require?', { major: 'Theatre Arts, BA' })
    assert.equal(result.suggestion.workUnitId, 'highered.programs.program-details', roleId)
    assert.match(result.html, /data-read-status="program"/, roleId)
    assert.match(result.html, /<h2>Theatre Arts, BA<\/h2>/, roleId)
    assert.match(result.html, /THEA0505/, roleId)
    assert.ok(!/<table|data-form="lifecycle-proposal"/.test(result.html.split('data-read-status="program"')[1].split('</section>')[0]), roleId)
    store = await as(fixture, roleId, identity)
    result = await read(store, 'What does the Theatre major require?', { major: 'Underwater Basket Weaving' })
    assert.ok(!/data-read-status="program"/.test(result.html), `${roleId}: an unknown program is not turned into a result`)
    assert.ok(!/Required courses/.test(result.html), roleId)
  }

  // Nothing a journey did wrote anything (the fixture's own seeding, done as administrators, stewards and the registrar's advisor assignments, is not a journey): every call after sign-in was a read, or the Ask's routing.
  const seeding = new Set(['institution-admin', 'policy-reviewer', 'data-steward'])
  const writes = fixture.trace.filter((call) => !seeding.has(call.identity) && call.method !== 'GET' && call.path !== '/v1/platform/ai/route' && call.path !== '/v1/platform/assignments')
  assert.deepEqual(writes.map((call) => `${call.identity} ${call.method} ${call.path}`), [], 'no write, proposal or grant came from a journey')
})
