import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'

const KEY = 'sk-platform-test-key-2222'
const ENV = {
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1',
  HIGHERED_AI_PRIMARY_API_KEY: KEY,
  HIGHERED_AI_PRIMARY_MODEL: 'text-a',
  HIGHERED_AI_PRIMARY_SPEECH_MODEL: 'ears-a',
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A gateway whose provider is a function; `seen` collects what was sent out. */
const gatewayWith = (handler, seen = []) => createModelGateway({
  config: resolveModelConfig(ENV),
  fetch: async (url, init) => { seen.push({ url, init }); return handler(new URL(url).pathname, init) },
})
const chooses = (id) => json({ choices: [{ message: { content: JSON.stringify({ workUnitId: id, confidence: 0.9, clarify: null }) } }] })
const grant = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })


/** Stand-ins for the owning modules' read handlers: this file tests the platform's input rules, not their data. */
const STUBS = {
  'highered.programs.program-details': ({ query }) => ({ found: Boolean(query.major), majorName: query.major ?? null }),
  'highered.admissions.application-status': ({ subject }) => ({ found: true, subject }),
  'highered.admissions.queue': () => ({ total: 0 }),
}
const rig = (seen = [], pick = 'highered.programs.program-details') => createHarness({
  seedPolicies: [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES],
  apiOptions: {
    modelGateway: gatewayWith(() => chooses(pick), seen),
    readHandlers: STUBS,
  },
})
const READ = '/v1/programs/program-details'

// Step 8.1.9: typed, governed inputs for contextual reads.

test('the routed service names the typed inputs of a contextual read, and a plain read names none', async () => {
  const h = rig()
  await grant(h, 'student-1', ['ai-context:guidance'])
  const done = await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'What does the theatre major require?' } })
  assert.equal(done.status, 200)
  assert.equal(done.body.service.path, READ)
  assert.deepEqual(done.body.service.parameters.map((item) => item.name), ['major', 'subject', 'accessReason'])
  assert.match(done.body.service.parameterContract, /contextual-read/)
  const plain = rig([], 'highered.academics.academic-plan')
  await grant(plain, 'student-1', ['ai-context:guidance'])
  const other = await plain.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: 'change my plan' } })
  assert.equal(other.body.service?.parameters, undefined)
})

test('a confirmed named-program read returns the registered unit\'s data and writes no proposal', async () => {
  const h = rig()
  const before = (await h.call('student-1', 'GET', '/v1/platform/proposals')).body
  const read = await h.call('student-1', 'GET', READ, { query: { major: 'Theatre Arts, BA' } })
  assert.equal(read.status, 200)
  assert.equal(read.body.data.found, true)
  assert.equal(read.body.workUnitId, 'highered.programs.program-details')
  const after = (await h.call('student-1', 'GET', '/v1/platform/proposals')).body
  assert.deepEqual(after, before, 'the read made no proposal')
})

test('forged, malformed and unsupported inputs are refused by field without echoing the value', async () => {
  const h = rig()
  for (const query of [{ major: '<img src=x onerror=1>' }, { major: 'https://evil.example/x' }, { major: 'x'.repeat(200) }, { path: '/v1/platform/consent', major: 'Theatre Arts, BA' }, { accessReason: 'ab' }]) {
    const refused = await h.call('student-1', 'GET', READ, { query })
    assert.equal(refused.status, 400, JSON.stringify(query).slice(0, 60))
    assert.equal(refused.body.error.code, 'READ_PARAMETER_INVALID')
    assert.ok(refused.body.error.details.fields.every((item) => item.field && item.code))
    assert.doesNotMatch(JSON.stringify(refused.body), /evil\.example|onerror|x{50}/)
  }
})

test('a student cannot read about a peer, and staff need a stated reason; both are refused before anything is returned', async () => {
  const h = rig([], 'highered.admissions.application-status')
  assert.equal((await h.call('student-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'student-2' } })).status, 403)
  const noReason = await h.call('reader-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'P-0001' } })
  assert.equal(noReason.status, 400)
  assert.equal((await h.call('reader-1', 'GET', '/v1/admissions/application-status', { query: { subject: 'P-0001', accessReason: 'Reviewing the application file' } })).status, 200)
})

test('a read unit that declares no inputs keeps accepting the inputs it always did', async () => {
  const h = rig([], 'highered.admissions.queue')
  const ok = await h.call('reader-1', 'GET', '/v1/admissions/queue', { query: { stage: 'decision-ready' } })
  assert.equal(ok.status, 200)
})
