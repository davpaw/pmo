import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createPolicyRegistry } from './policy-lifecycle.js'
import { createPolicyCatalog } from './policy-catalog.js'
import { createPolicyHistory, resolveAsOfDate, EXPORT_COLUMNS } from './policy-history.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

// 8.20.22: an auditor exports a policy's version history; the assistant answers "what did this policy say on a date" by citing version
// ids and effective dates, states no compliance, and refuses with a code when the date cannot be resolved or nothing was in force.
const AUTHOR = { id: 'author-1', roles: ['policy-author'] }
const R1 = { id: 'reviewer-1', roles: ['policy-reviewer'] }
const PLAN = 'highered.academics.academic-plan'
const TODAY = '2026-12-22'

const edit = (overrides = {}) => ({
  id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
  effectiveFrom: '2026-10-19T00:00:00.000Z', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Plan changes need an advisor.', ...overrides,
})
const build = ({ nameOf, can = () => true } = {}) => {
  const clock = { time: Date.parse('2026-10-18T12:00:00.000Z') }
  const now = () => new Date(clock.time).toISOString()
  const audit = createAuditLog({ storage: createMemoryStorage(), key: 'audit-v1' })
  const registry = createPolicyRegistry({ storage: createMemoryStorage(), audit, now })
  registry.seed([createPolicy({ id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor', effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN] }, explanation: 'Plan changes need an advisor.' })])
  const publish = (overrides, note, extra = {}) => {
    const draft = extra.rollback ? registry.rollback('t.advisor', { actor: AUTHOR, ...extra.rollback }) : registry.draft({ actor: AUTHOR, policy: edit(overrides), changeNote: note })
    registry.simulate(draft.id, { actor: AUTHOR, proposals: [] }); registry.submit(draft.id, { actor: AUTHOR })
    registry.review(draft.id, { actor: R1, decision: 'approve', rationale: 'Checked the replay.' })
    return registry.publish(draft.id, { actor: AUTHOR })
  }
  publish({ effectiveFrom: '2026-10-19T00:00:00.000Z', explanation: '=HYPERLINK("x")' }, '=SUM(A1) reworded, "quoted"')
  clock.time = Date.parse(`${TODAY}T09:00:00.000Z`)
  const events = []
  const history = createPolicyHistory({ policies: registry, catalog: { can }, now, audit: (type, actor, payload) => events.push({ type, actor: actor.id, payload }), nameOf })
  return { registry, history, events, publish }
}

test('a closed list of wordings resolves to a day or a month, and anything else is refused', () => {
  const r = (q) => resolveAsOfDate(q, TODAY)
  assert.deepEqual(r('what did it say last March'), { ok: true, from: '2026-03-01', to: '2026-03-31', kind: 'month' })
  assert.deepEqual(r('qué decía en marzo pasado'), { ok: true, from: '2026-03-01', to: '2026-03-31', kind: 'month' })
  assert.deepEqual(r('what did it say in March 2025'), { ok: true, from: '2025-03-01', to: '2025-03-31', kind: 'month' })
  assert.deepEqual(r('en septiembre de 2025'), { ok: true, from: '2025-09-01', to: '2025-09-30', kind: 'month' })
  assert.deepEqual(r('on 2026-02-03'), { ok: true, from: '2026-02-03', to: '2026-02-03', kind: 'day' })
  assert.deepEqual(r('el 3 de marzo de 2026'), { ok: true, from: '2026-03-03', to: '2026-03-03', kind: 'day' })
  assert.deepEqual(r('on March 3, 2026'), { ok: true, from: '2026-03-03', to: '2026-03-03', kind: 'day' })
  assert.deepEqual(r('last year in November'), { ok: true, from: '2025-11-01', to: '2025-11-30', kind: 'month' })
  assert.deepEqual(r('in December'), { ok: true, from: '2025-12-01', to: '2025-12-31', kind: 'month' }, 'the current month has not ended, so "last" is the one before')
  assert.equal(r('what does it say').code, 'NO_DATE')
  assert.equal(r('in may or june').code, 'AMBIGUOUS_DATE')
  assert.equal(r('2026-02-03 and 2026-02-04').code, 'AMBIGUOUS_DATE')
  assert.equal(r('on 2026-02-30').code, 'DATE_INVALID')
  assert.equal(r('on 2027-01-05').code, 'DATE_IN_FUTURE')
  assert.equal(r('may I know what it says').code, 'NO_DATE', '"may" alone is not a month')
})

test('the export lists versions with dates, author, reviewers and reason; names only where the caller may read them; CSV is formula-safe', () => {
  const { history, events } = build({ nameOf: (actor, id) => (actor.roles.includes('institution-admin') && id === 'reviewer-1' ? 'Riley Reviewer' : null) })
  const json = history.export({ id: 'auditor-1', roles: ['auditor'] }, 't.advisor')
  assert.equal(json.count, 2)
  const [v1, v2] = json.rows
  assert.deepEqual([v1.versionId, v1.effectiveUntil, v1.authorId], ['t.advisor@v1', '2026-10-19T00:00:00.000Z', null])
  assert.deepEqual([v2.versionId, v2.authorId, v2.reason, v2.rollbackOf], ['t.advisor@v2', 'author-1', '=SUM(A1) reworded, "quoted"', null])
  assert.deepEqual(v2.reviewers.map((r) => [r.actorId, r.name]), [['reviewer-1', undefined]], 'an auditor sees ids')
  const named = history.export({ id: 'admin-1', roles: ['institution-admin'] }, 't.advisor', { format: 'csv' })
  assert.equal(named.rows[1].reviewers[0].name, 'Riley Reviewer')
  const lines = named.csv.split('\r\n')
  assert.equal(lines[0], EXPORT_COLUMNS.join(','))
  assert.match(lines[2], /"'=SUM\(A1\) reworded, ""quoted"""/, 'a leading = is kept as text and quotes are doubled')
  assert.match(lines[2], /Riley Reviewer \(reviewer-1\)/)
  assert.match(named.filename, /^t\.advisor-history-2026-12-22\.csv$/)
  assert.deepEqual(events.map((e) => [e.type, e.payload]), [['policy.history_exported', { policyId: 't.advisor', versions: 2, format: 'json' }], ['policy.history_exported', { policyId: 't.advisor', versions: 2, format: 'csv' }]])
  assert.equal(JSON.stringify(events).includes('SUM'), false, 'the ledger gets ids and counts, never content')
  assert.throws(() => history.export({ id: 'auditor-1', roles: ['auditor'] }, 't.advisor', { format: 'xml' }), { code: 'POLICY_INVALID' })
  assert.throws(() => history.export({ id: 'auditor-1', roles: ['auditor'] }, 'nope'), { code: 'POLICY_NOT_FOUND' })
})

test('a caller with no read on the policy gets nothing, and the export is bounded', () => {
  const { history } = build({ can: () => false })
  assert.throws(() => history.export({ id: 'x', roles: ['auditor'] }, 't.advisor'), { code: 'POLICY_NOT_FOUND' })
  assert.equal(history.asOf({ id: 'x', roles: ['auditor'] }, { question: 'what did t.advisor say in March' }).code, 'NO_POLICY')
})

test('the as-of answer cites version ids and effective dates, and refuses with a reason', () => {
  const { history, events } = build()
  const who = { id: 'auditor-1', roles: ['auditor'] }
  const march = history.asOf(who, { question: 'What did the advisor approves plan changes policy say last March?' })
  assert.equal(march.answered, true)
  assert.deepEqual([march.policyId, march.from, march.to, march.versions.map((v) => v.versionId)], ['t.advisor', '2026-03-01', '2026-03-31', ['t.advisor@v1']])
  assert.equal(march.basis, 'effective-dates')
  assert.equal('compliant' in march, false)
  const both = history.asOf(who, { question: 't.advisor in October 2026' })
  assert.deepEqual(both.versions.map((v) => v.versionId), ['t.advisor@v1', 't.advisor@v2'], 'a change inside the month cites both versions')
  const day = history.asOf(who, { question: 'qué decía t.advisor el 2026-10-20' })
  assert.deepEqual(day.versions.map((v) => v.versionId), ['t.advisor@v2'])
  assert.equal(history.asOf(who, { question: 't.advisor in March 2025' }).code, 'NO_VERSION')
  assert.equal(history.asOf(who, { question: 'what did t.advisor say' }).code, 'NO_DATE')
  assert.equal(history.asOf(who, { question: 'what did it say last March' }).code, 'NO_POLICY')
  assert.equal(history.asOf(who, { question: '' }).code, 'EMPTY')
  assert.equal(history.asOf(who, { question: 'x', policyId: 't.advisor' }).code, 'NO_DATE')
  const answered = events.filter((e) => e.type === 'policy.history_answered')
  assert.equal(answered.length, 3)
  assert.equal(JSON.stringify(events).includes('What did'), false, 'the words of the question are never recorded')
})

test('over the API: policy roles and auditors export; others cannot; each export is in the audit trail', async (t) => {
  const h = createHarness({ seedPolicies: TEST_POLICIES }); t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  const path = '/v1/platform/policy-catalog/t.advisor/history-export'
  for (const who of ['auditor-1', 'admin-1', 'author-1', 'reviewer-1']) {
    const out = await h.call(who, 'GET', path)
    assert.equal(out.status, 200, `${who}: ${JSON.stringify(out.body)}`)
    assert.equal(out.body.rows[0].versionId, 't.advisor@v1')
  }
  const csv = await h.call('auditor-1', 'GET', path, { query: { format: 'csv' } })
  assert.equal(csv.status, 200); assert.match(csv.body.csv, /^Policy ID,Version,/)
  assert.equal((await h.call('student-1', 'GET', path)).status, 403)
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/policy-catalog/none/history-export')).status, 404)
  assert.equal((await h.call('auditor-1', 'GET', path, { query: { format: 'pdf' } })).status, 400)
  const exported = h.api.audit.entries().filter((row) => row.event.type === 'policy.history_exported')
  assert.equal(exported.length, 5); assert.deepEqual(Object.keys(exported[0].event.payload).sort(), ['format', 'policyId', 'versions'])
  const ask = await h.call('auditor-1', 'POST', '/v1/platform/policy-assistant/as-of', { body: { question: 'what did t.advisor say on 2026-10-01' } })
  assert.equal(ask.status, 200, JSON.stringify(ask.body))
  assert.equal(ask.body.asOf.answered, true); assert.deepEqual(ask.body.asOf.versions.map((v) => v.versionId), ['t.advisor@v1'])
  assert.equal((await h.call('auditor-1', 'POST', '/v1/platform/policy-assistant/as-of', { body: { question: 'what did t.advisor say on 2027-10-01' } })).body.asOf.code, 'DATE_IN_FUTURE')
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/policy-assistant/as-of', { body: { question: 'x' } })).status, 403)
})

test('the catalog read names the author and reviewers only where the caller may read names', () => {
  const { registry } = build()
  const names = (actor, id) => (actor.roles.includes('institution-admin') && ['author-1', 'reviewer-1'].includes(id) ? `Name of ${id}` : null)
  const catalog = createPolicyCatalog({ storage: createMemoryStorage(), policies: registry, nameOf: names, now: () => '2026-12-22T09:00:00.000Z' })
  const v2 = (actor) => catalog.list({ actor, filters: { history: 'true' } }).rows.find((row) => row.version === 2)
  const admin = v2({ id: 'admin-1', kind: 'person', roles: ['institution-admin'] })
  assert.deepEqual([admin.provenance.authorName, admin.publication.reviewers[0].name], ['Name of author-1', 'Name of reviewer-1'])
  const auditor = v2({ id: 'auditor-1', kind: 'person', roles: ['auditor'] })
  assert.deepEqual([auditor.provenance.authorId, auditor.provenance.authorName, auditor.publication.reviewers[0].actorId, auditor.publication.reviewers[0].name], ['author-1', undefined, 'reviewer-1', undefined])
})
