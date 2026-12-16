import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness, TEST_POLICIES } from './test-harness.js'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { DEMO_ACCESS_ACTORS, DEMO_ACCESS_POLICY_TITLE, demoAccessPolicyProblems, seedDemonstrationAccessPolicy } from './demo-access-policy.js'
import { demoServerEnvironment, demoApiEnvironment, DEMO_PORTS } from './demo-suite.js'
import { demonstrationMode } from './demonstration-mode.js'

// Step 7.10.61: the buyer demo publishes a labelled demonstration access policy, only in local demonstration mode.

const LOCAL = { ...demoServerEnvironment({ ports: DEMO_PORTS, dataDir: '/tmp/demo-data' }) }
const demo = (env) => demonstrationMode({ env })
const OFFER = '/v1/enrollment/offer'
const OFFERS = { 'student-1': { found: true, offerId: 'offer-1', status: 'open' } }
const empty = () => createHarness({
  accessPolicy: false,
  seedPolicies: [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES],
  apiOptions: { readHandlers: { 'highered.enrollment.offer': ({ subject }) => OFFERS[subject] ?? { found: false } } },
})
const scopes = async (h, actor) => (await h.call(actor, 'GET', '/v1/platform/auth/session')).body.scopes

test('without a policy every persona has no scopes, which is the problem this step fixes', async () => {
  const h = empty()
  assert.deepEqual(await scopes(h, 'student-1'), [])
  assert.deepEqual(await scopes(h, 'advisor-1'), [])
})

test('local demonstration mode publishes one labelled policy through draft, second review and publish', async () => {
  const h = empty()
  const logged = []
  const result = seedDemonstrationAccessPolicy({ api: h.api, env: LOCAL, demonstration: demo(LOCAL), log: (line) => logged.push(line) })
  assert.equal(result.published, true)
  assert.equal(logged.length, 1)
  const list = (await h.call('admin-1', 'GET', '/v1/platform/access-policy')).body
  assert.equal(list.published.length, 1)
  const [row] = list.published
  assert.equal(row.policy.title, DEMO_ACCESS_POLICY_TITLE)
  assert.match(row.policy.title, /Demonstration/)
  assert.match(row.changeNote, /Demonstration data/)
  assert.equal(row.authorId, DEMO_ACCESS_ACTORS.author.id)
  assert.equal(row.reviews.length, 1)
  assert.equal(row.reviews[0].actorId, DEMO_ACCESS_ACTORS.reviewer.id)
  assert.equal(row.publishedBy, DEMO_ACCESS_ACTORS.publisher.id)
  assert.notEqual(row.reviews[0].actorId, row.authorId, 'the reviewer is a second person')
  const types = h.api.audit.entries().map((entry) => entry.event.type).filter((type) => type.startsWith('access_policy.'))
  assert.deepEqual(types, ['access_policy.drafted', 'access_policy.reviewed', 'access_policy.published'])
  const actors = h.api.audit.entries().filter((entry) => entry.event.type.startsWith('access_policy.')).map((entry) => entry.event.actor?.id ?? entry.event.actorId)
  assert.deepEqual(actors.filter(Boolean), [DEMO_ACCESS_ACTORS.author.id, DEMO_ACCESS_ACTORS.reviewer.id, DEMO_ACCESS_ACTORS.publisher.id])
})

test('the student, advisor, registrar, admissions and administrator personas each have scopes once it is published', async () => {
  const h = empty()
  seedDemonstrationAccessPolicy({ api: h.api, env: LOCAL, demonstration: demo(LOCAL) })
  for (const actor of ['student-1', 'advisor-1', 'registrar-1', 'director-1', 'reader-1', 'admin-1']) assert.ok((await scopes(h, actor)).length > 0, `${actor} has scopes`)
})

test('Review an enrollment offer opens for the advisor and is refused for the student asking about another student', async () => {
  const h = empty()
  seedDemonstrationAccessPolicy({ api: h.api, env: LOCAL, demonstration: demo(LOCAL) })
  const advisor = await h.call('advisor-1', 'GET', OFFER, { query: { subject: 'student-1', accessReason: 'Advising meeting' } })
  assert.equal(advisor.status, 200)
  assert.equal(advisor.body.data.status, 'open')
  const student = await h.call('student-2', 'GET', OFFER, { query: { subject: 'student-1', accessReason: 'Curiosity' } })
  assert.equal(student.status, 403)
  assert.doesNotMatch(JSON.stringify(student.body), /offer-1/)
})

test('seeding twice, or on data that already has a published policy, leaves the first policy alone', async () => {
  const h = empty()
  assert.equal(seedDemonstrationAccessPolicy({ api: h.api, env: LOCAL, demonstration: demo(LOCAL) }).published, true)
  const again = seedDemonstrationAccessPolicy({ api: h.api, env: LOCAL, demonstration: demo(LOCAL) })
  assert.equal(again.published, false)
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/access-policy')).body.published.length, 1)
})

test('a database, a real identity provider, production, a non-loopback host or missing demonstration data publishes nothing', async () => {
  const cases = {
    database: { ...LOCAL, HIGHERED_DATABASE_URL: 'postgres://example/db' },
    'real identity provider': { ...LOCAL, PLATFORM_OIDC_ISSUER: 'https://idp.example', PLATFORM_OIDC_AUDIENCE: 'x', PLATFORM_OIDC_STUB: '' },
    'real identity provider beside the stub': { ...LOCAL, PLATFORM_OIDC_JWKS_URI: 'https://idp.example/jwks' },
    production: { ...LOCAL, NODE_ENV: 'production' },
    'public host': { ...LOCAL, PLATFORM_HOST: '0.0.0.0' },
    'no simulated provider': { ...LOCAL, PLATFORM_OIDC_STUB: 'false' },
    'demonstration data off': { ...LOCAL, PLATFORM_DEMONSTRATION_DATA: 'false' },
    'launcher did not ask': { ...LOCAL, PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: '' },
  }
  for (const [name, env] of Object.entries(cases)) {
    const h = empty()
    const result = seedDemonstrationAccessPolicy({ api: h.api, env, demonstration: demo(env) })
    assert.equal(result.published, false, name)
    assert.ok(demoAccessPolicyProblems({ env, demonstration: demo(env) }).length > 0, name)
    const list = (await h.call('admin-1', 'GET', '/v1/platform/access-policy')).body
    assert.deepEqual([list.drafts.length, list.published.length], [0, 0], `${name} leaves no draft and no policy`)
    assert.deepEqual(await scopes(h, 'student-1'), [], name)
  }
  assert.deepEqual(demoAccessPolicyProblems({ env: LOCAL, demonstration: demo(LOCAL) }), [])
})

test('the launcher turns the seed on and the .env.local blanking keeps real settings out of it', () => {
  const given = demoApiEnvironment({ base: { PATH: '/usr/bin' }, ports: DEMO_PORTS, dataDir: '/tmp/demo-data' })
  assert.equal(given.PLATFORM_DEMO_PUBLISH_ACCESS_POLICY, 'true')
  assert.deepEqual(demoAccessPolicyProblems({ env: given, demonstration: demo(given) }), [])
  assert.deepEqual(demoAccessPolicyProblems({ env: { ...given, HIGHERED_DATABASE_URL: 'postgres://example/db' }, demonstration: demo({ ...given, HIGHERED_DATABASE_URL: 'postgres://example/db' }) }).length > 0, true)
})
