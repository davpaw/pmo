import test from 'node:test'
import assert from 'node:assert/strict'
import { ACTORS, createHarness } from './test-harness.js'
import { DECIDING_ROLES, createAccessReportStore } from './access-reports.js'

// Step 8.27.33: a student reports one entry of their own access log; the privacy office (access administrator) decides it.
ACTORS.push({ id: 'access-1', roles: ['access-admin'] }, { id: 'access-2', roles: ['access-admin'] })
const PLAN = '/v1/academics/academic-plan'
const REPORTS = '/v1/platform/access-reports'

/** An advisor opens student-2's plan with a reason, then student-1's, so two students each have one log entry. */
const viewed = async () => {
  const h = createHarness()
  assert.equal((await h.call('advisor-1', 'POST', PLAN, { body: { subject: 'student-2', accessReason: 'Plan review requested by student' } })).status, 202)
  assert.equal((await h.call('advisor-1', 'POST', PLAN, { body: { subject: 'student-1', accessReason: 'Annual advising review for this student' } })).status, 202)
  return h
}
const entryOf = async (h, who) => (await h.call(who, 'GET', '/v1/platform/access-log')).body.accesses[0]

test('each access-log entry carries an id, and the log still shows who, what, why and when', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  assert.match(entry.id, /^acc-\d+$/)
  assert.deepEqual([entry.byActorId, entry.workUnitId, entry.reason, typeof entry.at], ['advisor-1', 'highered.academics.academic-plan', 'Annual advising review for this student', 'string'])
})

test('a student files a report on their own entry once; it is audited and the ledger holds no note text', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  const filed = await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id, note: 'I did not expect this' } })
  assert.equal(filed.status, 201)
  assert.deepEqual([filed.body.report.status, filed.body.report.entryId, filed.body.report.note], ['waiting', entry.id, 'I did not expect this'])
  const again = await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id } })
  assert.equal(again.status, 409); assert.equal(again.body.error.code, 'ACCESS_ALREADY_REPORTED')
  const events = h.api.audit.query({ type: 'access.report_filed' })
  assert.equal(events.length, 1)
  assert.equal(events[0].event.actor.id, 'student-1')
  assert.equal(JSON.stringify(events[0].event).includes('I did not expect'), false)
  assert.deepEqual((await h.call('student-1', 'GET', REPORTS)).body.reports.map((item) => item.status), ['waiting'])
})

test('a report cannot name another person\'s entry, a made-up entry or anything but an entry id', async () => {
  const h = await viewed()
  const theirs = await entryOf(h, 'student-2')
  const missing = await h.call('student-1', 'POST', REPORTS, { body: { entryId: 'acc-999999' } })
  const stranger = await h.call('student-1', 'POST', REPORTS, { body: { entryId: theirs.id } })
  assert.equal(stranger.status, 404)
  assert.deepEqual(stranger.body.error.code, missing.body.error.code, 'another person\'s entry answers like one that does not exist')
  assert.equal(JSON.stringify(stranger.body).includes('student-2'), false)
  for (const body of [{}, { entryId: 5 }, { entryId: '../x' }, { entryId: theirs.id, note: 5 }]) assert.equal((await h.call('student-1', 'POST', REPORTS, { body })).status, 400)
  assert.equal(h.api.audit.query({ type: 'access.report_filed' }).length, 0)
  assert.deepEqual((await h.call('student-2', 'GET', REPORTS)).body.reports, [])
})

test('only a student files; the report comes from the signed-in student, never a body field', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  for (const who of ['advisor-1', 'access-1', 'admin-1']) assert.equal((await h.call(who, 'POST', REPORTS, { body: { entryId: entry.id } })).status, 403, who)
  assert.equal((await h.call(null, 'POST', REPORTS, { body: { entryId: entry.id } })).status, 401)
  const spoof = await h.call('student-2', 'POST', REPORTS, { body: { entryId: entry.id, studentId: 'student-1', subject: 'student-1' } })
  assert.equal(spoof.status, 404)
})

test('the deciding role sees the one reported entry and the note, and nobody else sees the queue', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id, note: 'Why did my advisor open this?' } })
  assert.deepEqual(DECIDING_ROLES, ['access-admin'])
  const view = await h.call('access-1', 'GET', REPORTS)
  assert.equal(view.body.queue.length, 1)
  const item = view.body.queue[0]
  assert.deepEqual([item.studentId, item.note, item.entry.byActorId, item.entry.reason], ['student-1', 'Why did my advisor open this?', 'advisor-1', 'Annual advising review for this student'])
  assert.equal(JSON.stringify(view.body).match(/student-2|Plan review requested/), null, 'nothing about another person\'s access')
  const inbox = await h.call('access-1', 'GET', '/v1/platform/inbox')
  assert.deepEqual(inbox.body.accessReportQueue.map((row) => row.id), [item.id])
  for (const who of ['student-1', 'student-2', 'advisor-1', 'admin-1', 'auditor-1']) {
    assert.equal((await h.call(who, 'GET', REPORTS)).body.queue, undefined, who)
    assert.equal((await h.call(who, 'GET', '/v1/platform/inbox')).body.accessReportQueue, undefined, who)
  }
})

test('the access administrator decides once, with a reason; it is audited and the student sees the finding', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  const { body: { report } } = await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id } })
  const decide = (who, body) => h.call(who, 'POST', `${REPORTS}/${report.id}/decide`, { body })
  for (const who of ['student-1', 'advisor-1', 'admin-1']) assert.equal((await decide(who, { decision: 'uphold', rationale: 'Not justified by the request' })).status, 403, who)
  assert.equal((await decide('access-1', { decision: 'maybe', rationale: 'Not justified by the request' })).body.error.code, 'ACCESS_REPORT_DECISION_INVALID')
  assert.equal((await decide('access-1', { decision: 'uphold', rationale: 'short' })).body.error.code, 'ACCESS_REPORT_RATIONALE_REQUIRED')
  const done = await decide('access-1', { decision: 'dismiss', rationale: 'The advisor reviewed the plan you requested.' })
  assert.equal(done.status, 200); assert.equal(done.body.report.status, 'dismissed')
  assert.equal((await decide('access-2', { decision: 'uphold', rationale: 'Second decision should not stand' })).body.error.code, 'ACCESS_REPORT_DECIDED')
  const events = h.api.audit.query({ type: 'access.report_decided' })
  assert.equal(events.length, 1); assert.equal(events[0].event.actor.id, 'access-1'); assert.equal(events[0].event.payload.decision, 'dismiss')
  assert.equal(JSON.stringify(events[0].event).includes('reviewed the plan'), false)
  const mine = (await h.call('student-1', 'GET', REPORTS)).body.reports[0]
  assert.deepEqual([mine.status, mine.rationale], ['dismissed', 'The advisor reviewed the plan you requested.'])
  assert.deepEqual((await h.call('access-2', 'GET', REPORTS)).body.queue, [])
})

const memory = (initial) => { const data = new Map(initial === undefined ? [] : [['access-reports-v1', initial]]); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } }

test('the person who made the access cannot decide a report about it, and the student cannot decide their own', () => {
  const store = createAccessReportStore({ storage: memory(), now: () => '2026-12-15T12:00:00Z', entriesOf: () => [{ id: 'acc-1', byActorId: 'access-1', workUnitId: 'u', at: 'x', reason: 'r' }] })
  const report = store.file('student-1', { entryId: 'acc-1' })
  for (const who of ['access-1', 'student-1']) assert.throws(() => store.decide(who, report.id, { decision: 'dismiss', rationale: 'This was a proper access' }), { code: 'SEPARATION_OF_DUTIES' })
  assert.deepEqual(store.queue('access-1'), [], 'the person who made the access never sees it to decide')
  assert.equal(store.queue('access-2').length, 1)
})

test('an unreadable or misshapen report store stops the server instead of starting empty', () => {
  for (const bad of ['{not json', '{"a":1}']) assert.throws(() => createAccessReportStore({ storage: memory(bad) }), { code: 'ACCESS_REPORT_STORE_CORRUPT' })
})

test('reports survive a restart and a second report on the same entry is still refused', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id } })
  h.restart()
  assert.equal((await h.call('student-1', 'GET', REPORTS)).body.reports.length, 1)
  assert.equal((await h.call('student-1', 'POST', REPORTS, { body: { entryId: (await entryOf(h, 'student-1')).id } })).status, 409)
})

test('the consent read carries the person\'s own history, newest first, and nobody else\'s', async () => {
  const h = createHarness()
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:schedule', 'ai-context:financial'] } })
  h.advance(60000)
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:schedule'] } })
  await h.call('student-2', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })
  const mine = (await h.call('student-1', 'GET', '/v1/platform/consent')).body
  assert.deepEqual(mine.scopes, ['ai-context:schedule'])
  assert.deepEqual(mine.history.map((row) => [row.scope, row.enabled]), [['ai-context:financial', false], ['ai-context:schedule', true], ['ai-context:financial', true]])
  assert.ok(mine.history.every((row) => typeof row.at === 'string'))
  assert.equal(JSON.stringify(mine).includes('records-release'), false)
})

// Step 8.27.37: the registered read unit returns the same queue, to the deciding role only.
const READ = '/v1/people/access-report'

test('the registered access-report read answers the deciding role with the queue and every other role with a refusal', async () => {
  const h = await viewed()
  const entry = await entryOf(h, 'student-1')
  assert.equal((await h.call('student-1', 'POST', REPORTS, { body: { entryId: entry.id, note: 'I did not expect this' } })).status, 201)
  const read = await h.call('access-1', 'GET', READ)
  assert.equal(read.status, 200)
  assert.deepEqual(read.body.data.queue, (await h.call('access-1', 'GET', '/v1/platform/inbox')).body.accessReportQueue)
  const item = read.body.data.queue[0]
  assert.deepEqual(Object.keys(item).sort(), ['entry', 'id', 'note', 'reportedAt', 'studentId'])
  for (const who of ['student-1', 'student-2', 'advisor-1', 'registrar-1']) assert.ok([401, 403].includes((await h.call(who, 'GET', READ)).status), who)
  assert.equal(DECIDING_ROLES.includes('access-admin'), true)
})
