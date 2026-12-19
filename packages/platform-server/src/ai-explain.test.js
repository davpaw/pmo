import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelGateway, resolveModelConfig } from '@highered/model-gateway'
import { createHarness } from './test-harness.js'

const ENV = { HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-platform-test-key-2222', HIGHERED_AI_PRIMARY_MODEL: 'text-a', HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary', HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2099-06-30' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const citing = (seen) => async (url, init) => {
  const sent = JSON.parse(init.body); seen.push(sent)
  const ids = JSON.parse(sent.messages[1].content).sources.map((item) => item.id)
  return json({ choices: [{ message: { content: JSON.stringify({ explanation: 'This is your week of classes.', used: ids.slice(0, 2) }) } }] })
}
const harness = (fetch) => createHarness({ apiOptions: { modelGateway: createModelGateway({ config: resolveModelConfig(ENV), fetch }) } })
const grant = (h, who) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
const ask = (h, who, body = { route: 'schedule', screen: 'Schedule', language: 'en-US' }) => h.call(who, 'POST', '/v1/platform/ai/explain', { body })

test('an allowed person gets an explanation that names the services it used; only labels leave, and the text is not audited', async () => {
  const seen = [], h = harness(citing(seen))
  await grant(h, 'student-1')
  const done = await ask(h, 'student-1')
  assert.equal(done.status, 200); assert.equal(done.body.explanation, 'This is your week of classes.')
  assert.ok(done.body.sources.length > 0 && done.body.sources.every((item) => item.id && item.label))
  const sent = JSON.parse(seen[0].messages[1].content)
  assert.deepEqual(Object.keys(sent).sort(), ['screen', 'sources'])
  const logged = h.api.audit.query({ type: 'platform.ai_explained' })
  assert.equal(logged.length, 1); assert.equal(logged[0].event.payload.screen, 'schedule')
  assert.deepEqual(logged[0].event.payload.sources, done.body.sources.map((item) => item.id))
  assert.doesNotMatch(JSON.stringify(logged), /week of classes|sk-platform/)
})

test('without guidance consent nothing is sent and the person is told what consent is missing', async () => {
  const seen = [], h = harness(citing(seen))
  const done = await ask(h, 'student-1')
  assert.equal(done.status, 409); assert.equal(done.body.error.code, 'CONSENT_REQUIRED'); assert.equal(seen.length, 0)
})

test('a different role is explained from only the services its own role may read', async () => {
  const seen = [], h = harness(citing(seen))
  await grant(h, 'student-1'); await grant(h, 'author-1')
  const student = await ask(h, 'student-1'), author = await ask(h, 'author-1')
  assert.equal(student.status, 200)
  const idsOf = (sent) => JSON.parse(sent.messages[1].content).sources.map((item) => item.id)
  const [studentSources, authorSources] = seen.map(idsOf)
  assert.notDeepEqual(studentSources, authorSources)
  assert.ok(studentSources.every((id) => !/recruiting\.campaign/.test(id)))
  assert.ok(author.status === 200 || author.status === 409)
})

test('an outage, a bad reply or a bad request is a plain failure, and nothing is written', async () => {
  const h = harness(async () => json({}, 503))
  await grant(h, 'student-1')
  const before = h.api.audit.query({}).length
  const down = await ask(h, 'student-1')
  assert.equal(down.status, 503); assert.equal(down.body.error.code, 'AI_UNAVAILABLE')
  assert.equal((await ask(h, 'student-1', { route: 'Bad Route', screen: 'x' })).status, 400)
  assert.equal(h.api.audit.query({}).length, before)
  assert.equal(h.api.audit.query({ type: 'platform.ai_explained' }).length, 0)
})

// Step 8.2.68: the person's own values, from governed reads, a closed list of facts, and only with the person's own consent.
const SCHEDULE = 'highered.registration.schedule', BALANCE = 'highered.finances.account-balance'
const readHandlers = {
  [SCHEDULE]: ({ subject }) => subject !== 'student-1' ? { found: false } : ({ found: true, credits: 12, canRegister: true, holds: [{ id: 'h1', reason: 'Immunization record for Jo Smith' }], waitlist: [], meetings: [{ courseId: 'BIO 101' }, { courseId: 'CS 101' }], studentId: 'S-998877' }),
  [BALANCE]: ({ subject }) => subject !== 'student-1' ? { found: false } : ({ found: true, balanceCents: 374950, accountNumber: '4411-2200', student: 'Jo Smith' }),
}
const harnessWithReads = (fetch) => createHarness({ apiOptions: { readHandlers, modelGateway: createModelGateway({ config: resolveModelConfig(ENV), fetch }) } })
const consents = (h, who, scopes) => h.call(who, 'PUT', '/v1/platform/consent', { body: { scopes } })
const sentTo = (seen) => JSON.parse(seen.at(-1).messages[1].content)

test('with the person\'s consent, their own values from governed reads reach the model as facts, and nothing else of the records does', async () => {
  const seen = [], h = harnessWithReads(citing(seen))
  await consents(h, 'student-1', ['ai-context:guidance', 'ai-context:registration', 'ai-context:financial'])
  const done = await ask(h, 'student-1')
  assert.equal(done.status, 200)
  const sent = sentTo(seen)
  assert.deepEqual(sent.facts.filter((fact) => fact.source === SCHEDULE).map((fact) => [fact.label, fact.value]), [['Credits registered', 12], ['Class meetings', 2], ['Holds', 1], ['Waitlisted classes', 0], ['Can register', true]])
  assert.deepEqual(sent.facts.filter((fact) => fact.source === BALANCE).map((fact) => fact.value), [3749.5])
  assert.doesNotMatch(JSON.stringify(seen), /Jo Smith|S-998877|4411-2200|Immunization|BIO 101|374950/, 'no name, identifier, account number, hold reason or course name is sent')
  const logged = h.api.audit.query({ type: 'platform.ai_explained' })[0].event.payload
  assert.ok(logged.facts.includes(`${SCHEDULE}#credits`) && logged.facts.includes(`${BALANCE}#balance`))
  assert.deepEqual(logged.egress.sent, ['screen-name', 'service-labels', 'record-facts'])
  assert.doesNotMatch(JSON.stringify(logged), /12|3749|Jo Smith/, 'the audit names the facts, not their values')
})

test('a class of facts without its own consent is withheld: the source is still named and no value is sent', async () => {
  const seen = [], h = harnessWithReads(citing(seen))
  await consents(h, 'student-1', ['ai-context:guidance', 'ai-context:registration'])
  assert.equal((await ask(h, 'student-1')).status, 200)
  const sent = sentTo(seen)
  assert.ok(sent.facts.every((fact) => fact.source === SCHEDULE), 'the balance is withheld without financial consent')
  assert.ok(sent.sources.some((item) => item.id === BALANCE), 'but its label is still offered')
  const bare = []
  const none = harnessWithReads(citing(bare))
  await consents(none, 'student-1', ['ai-context:guidance'])
  await ask(none, 'student-1')
  assert.equal(sentTo(bare).facts, undefined, 'with guidance consent only, no values are sent')
  assert.deepEqual(none.api.audit.query({ type: 'platform.ai_explained' })[0].event.payload.withheldFacts.sort(), [BALANCE, SCHEDULE].sort())
})

test('a different role is given only what its own governed reads return, and a refused or empty read adds nothing', async () => {
  const seen = [], h = harnessWithReads(citing(seen))
  await consents(h, 'advisor-1', ['ai-context:guidance', 'ai-context:registration', 'ai-context:financial'])
  assert.equal((await ask(h, 'advisor-1')).status, 200)
  const sent = sentTo(seen)
  assert.equal((sent.facts ?? []).some((fact) => fact.source === SCHEDULE || fact.source === BALANCE), false, 'a person with no such record of their own receives no values')
  const quiet = []
  const empty = createHarness({ apiOptions: { readHandlers: { [SCHEDULE]: () => ({ found: false }) }, modelGateway: createModelGateway({ config: resolveModelConfig(ENV), fetch: citing(quiet) }) } })
  await consents(empty, 'student-1', ['ai-context:guidance', 'ai-context:registration'])
  assert.equal((await ask(empty, 'student-1')).status, 200)
  assert.equal(sentTo(quiet).facts, undefined)
})
