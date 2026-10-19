import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createImportStore } from './data-import.js'

const TERMS = [{ 'Term Code': 'F26', Name: 'Fall 2026', 'Start Date': '2026-08-24', 'End Date': '2026-12-18' }]
const PROGRAMS = [{ program_code: 'CS', title: 'Computer Science' }]
const COURSES = [{ course_code: 'CS101', title: 'Intro', credits: '3', subject: 'CS' }]
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }

const stage = (h, who, entity, rows, extra = {}) => h.call(who, 'POST', '/v1/platform/imports', { body: { entity, rows, ...extra } })
const publish = (h, who, id, body = { rationale: 'Counts match the registrar file.' }) => h.call(who, 'POST', `/v1/platform/imports/${id}/publish`, { body })
const load = async (h, entity, rows) => {
  const staged = await stage(h, 'admin-1', entity, rows)
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await publish(h, 'steward-1', staged.body.import.id)
  assert.equal(done.status, 200, JSON.stringify(done.body))
  return done.body.import
}

test('only the administrator and the data steward may stage, publish or discard; everyone else is refused', async () => {
  const h = createHarness()
  for (const who of ['student-1', 'registrar-1', 'advisor-1', 'service-1']) {
    assert.equal((await stage(h, who, 'terms', TERMS)).status, 403, who)
    assert.equal((await h.call(who, 'GET', '/v1/platform/imports/entities')).status, 403, who)
  }
  assert.equal((await h.call(null, 'GET', '/v1/platform/imports')).status, 401)
  assert.equal((await stage(h, 'steward-1', 'terms', TERMS)).status, 201)
})

test('a file in the college’s own headers is converted by the server, and rejects name the problem, not the value', async () => {
  const h = createHarness()
  const rows = [...TERMS, { ...TERMS[0], 'Term Code': 'S27', 'Start Date': '2027-02-30' }, TERMS[0]]
  const response = await stage(h, 'admin-1', 'terms', rows, { source: 'registrar export 2026-10-19' })
  const batch = response.body.import
  assert.equal(batch.status, 'staged')
  assert.deepEqual(batch.summary, { total: 3, accepted: 1, rejected: 2, byError: { bad_date: 1, duplicate_key: 1 } })
  assert.deepEqual(batch.rejected.map((item) => item.row), [2, 3])
  assert.doesNotMatch(JSON.stringify(response.body), /2027-02-30|Fall 2026/)
  assert.equal('accepted' in batch, false, 'rows are never returned')
  assert.equal((await h.call('admin-1', 'GET', `/v1/platform/imports/${batch.id}`)).body.import.rejected.length, 2)
})

test('a file missing a required column is stopped before anything is kept', async () => {
  const h = createHarness()
  const response = await stage(h, 'admin-1', 'students', [{ student_id: 'S1', first_name: 'Ana' }])
  assert.equal(response.status, 422)
  assert.equal(response.body.error.code, 'IMPORT_STOPPED')
  assert.ok(response.body.error.details.stoppedFor.includes('required column email was not found'))
  assert.equal((await h.call('admin-1', 'GET', '/v1/platform/imports')).body.imports.length, 0)
})

test('a person approved mapping is applied by the server', async () => {
  const h = createHarness()
  const rows = [{ ...STUDENT, Contact: STUDENT.email, email: undefined }].map((row) => { delete row.email; return row })
  assert.equal((await stage(h, 'admin-1', 'students', rows)).status, 422)
  const mapped = await stage(h, 'admin-1', 'students', rows, { approvedMappings: { email: 'Contact' } })
  assert.equal(mapped.status, 201)
  assert.deepEqual(mapped.body.import.resolution.approved, [{ column: 'email', header: 'Contact' }])
})

test('the person who staged a file cannot publish it, and publishing needs a reason', async () => {
  const h = createHarness()
  const id = (await stage(h, 'admin-1', 'terms', TERMS)).body.import.id
  assert.equal((await publish(h, 'admin-1', id)).body.error.code, 'SEPARATION_OF_DUTIES')
  assert.equal((await publish(h, 'steward-1', id, {})).body.error.code, 'RATIONALE_REQUIRED')
  assert.equal((await publish(h, 'steward-1', id)).status, 200)
  assert.equal((await publish(h, 'steward-1', id)).body.error.code, 'NOT_STAGED')
})

test('rejected rows must be acknowledged before the rest is published', async () => {
  const h = createHarness()
  const id = (await stage(h, 'admin-1', 'terms', [...TERMS, { ...TERMS[0], 'Term Code': 'X', 'End Date': 'soon' }])).body.import.id
  const refused = await publish(h, 'steward-1', id)
  assert.equal(refused.status, 409)
  assert.equal(refused.body.error.code, 'REJECTS_NOT_ACKNOWLEDGED')
  const done = await publish(h, 'steward-1', id, { rationale: 'Left out the bad row on purpose.', acknowledgeRejected: true })
  assert.equal(done.body.import.decision.created, 1)
  assert.equal(done.body.import.decision.rejectedLeftOut, 1)
})

test('later waves wait for what they refer to, and rows that refer to nothing are not loaded', async () => {
  const h = createHarness()
  const early = (await stage(h, 'admin-1', 'students', [STUDENT])).body.import.id
  const blocked = await publish(h, 'steward-1', early)
  assert.equal(blocked.body.error.code, 'WAVE_ORDER')
  assert.deepEqual(blocked.body.error.details.publishFirst.sort(), ['programs', 'terms'])
  await load(h, 'terms', TERMS)
  await load(h, 'programs', PROGRAMS)
  const wrongProgram = (await stage(h, 'admin-1', 'students', [{ ...STUDENT, student_id: 'S2', program_code: 'XX' }])).body.import.id
  const unresolved = await publish(h, 'steward-1', wrongProgram)
  assert.equal(unresolved.body.error.code, 'REFERENCES_UNRESOLVED')
  assert.deepEqual(unresolved.body.error.details.unresolved, { program_code: 1 })
  assert.doesNotMatch(JSON.stringify(unresolved.body), /XX/)
  assert.equal((await publish(h, 'steward-1', early)).status, 200)
})

test('publishing again updates rows by key rather than doubling them', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  const again = await load(h, 'terms', [{ ...TERMS[0], Name: 'Fall 2026 (revised)' }, { ...TERMS[0], 'Term Code': 'S27', Name: 'Spring 2027', 'Start Date': '2027-01-11', 'End Date': '2027-05-07' }])
  assert.deepEqual([again.decision.created, again.decision.updated], [1, 1])
  assert.equal(h.api.imports.datasetRows('terms').length, 2)
  assert.equal(h.api.imports.datasetRows('terms').find((row) => row.term_code === 'F26').name, 'Fall 2026 (revised)')
})

test('reconciliation compares what arrived, what is staged and what is published', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  await load(h, 'programs', PROGRAMS)
  await load(h, 'courses', COURSES)
  await stage(h, 'admin-1', 'students', [STUDENT, { ...STUDENT, student_id: 'S2' }, { ...STUDENT, student_id: '' }])
  const report = (await h.call('auditor-1', 'GET', '/v1/platform/imports/reconciliation')).body.entities
  const row = (name) => report.find((item) => item.entity === name)
  assert.deepEqual([row('terms').received, row('terms').publishedRows, row('terms').staged], [1, 1, 0])
  assert.deepEqual([row('students').received, row('students').staged, row('students').rejected, row('students').publishedRows], [3, 2, 1, 0])
  assert.equal(row('courses').datasetVersion, 1)
})

test('rows are dropped once published or discarded, and a discard needs a reason', async () => {
  const h = createHarness()
  const id = (await stage(h, 'admin-1', 'terms', TERMS)).body.import.id
  assert.equal(h.api.imports.list()[0].status, 'staged')
  assert.equal((await h.call('steward-1', 'POST', `/v1/platform/imports/${id}/discard`, { body: {} })).body.error.code, 'RATIONALE_REQUIRED')
  assert.equal((await h.call('steward-1', 'POST', `/v1/platform/imports/${id}/discard`, { body: { rationale: 'Wrong term file.' } })).body.import.status, 'discarded')
  const raw = JSON.parse(fs.readFileSync(path.join(h.dir, 'records', 'imports-v1.json'), 'utf8'))
  assert.deepEqual(raw[0].accepted, [])
  await load(h, 'programs', PROGRAMS)
  assert.ok(JSON.parse(fs.readFileSync(path.join(h.dir, 'records', 'imports-v1.json'), 'utf8')).every((batch) => batch.accepted.length === 0))
  assert.equal((await publish(h, 'steward-1', id)).body.error.code, 'NOT_STAGED')
})

test('every step is in the audit ledger as counts, with no values, and a service cannot forge one', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  const kinds = h.api.audit.entries().map((entry) => entry.event.type).filter((type) => type.startsWith('import.'))
  assert.deepEqual(kinds, ['import.staged', 'import.published'])
  assert.doesNotMatch(JSON.stringify(h.api.audit.entries()), /Fall 2026|F26/)
  const forged = await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'import.published', payload: {} } })
  assert.equal(forged.status, 400)
})

test('batches and published data survive a restart', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  const staged = (await stage(h, 'admin-1', 'programs', PROGRAMS)).body.import
  h.restart()
  assert.equal(h.api.imports.datasetRows('terms').length, 1)
  assert.equal((await h.call('admin-1', 'GET', `/v1/platform/imports/${staged.id}`)).body.import.status, 'staged')
})

test('oversized or malformed batches are refused', async () => {
  const h = createHarness()
  assert.equal((await stage(h, 'admin-1', 'terms', [])).body.error.code, 'IMPORT_INVALID')
  assert.equal((await stage(h, 'admin-1', 'terms', ['text'])).body.error.code, 'IMPORT_INVALID')
  assert.equal((await stage(h, 'admin-1', 'terms', [{ a: { nested: true } }])).body.error.code, 'IMPORT_INVALID')
  assert.equal((await stage(h, 'admin-1', 'terms', Array.from({ length: 5001 }, () => ({})))).body.error.code, 'IMPORT_INVALID')
  assert.equal((await stage(h, 'admin-1', 'dragons', TERMS)).body.error.code, 'ENTITY_UNKNOWN')
})

test('a record cannot wait in two files at once, so a file split into parts cannot repeat a record', async () => {
  const h = createHarness()
  const first = await stage(h, 'admin-1', 'terms', TERMS)
  const second = await stage(h, 'admin-1', 'terms', [...TERMS, { ...TERMS[0], 'Term Code': 'S27', Name: 'Spring 2027' }])
  assert.equal(second.status, 201)
  assert.deepEqual(second.body.import.summary, { total: 2, accepted: 1, rejected: 1, byError: { already_staged: 1 } })
  assert.deepEqual(second.body.import.rejected, [{ row: 1, errors: [{ column: 'term_code', code: 'already_staged' }] }])
  assert.doesNotMatch(JSON.stringify(second.body), /Fall 2026/)

  // A corrected file replaces the old one once the old one is discarded.
  assert.equal((await h.call('steward-1', 'POST', `/v1/platform/imports/${first.body.import.id}/discard`, { body: { rationale: 'Wrong export.' } })).status, 200)
  assert.equal((await stage(h, 'admin-1', 'terms', TERMS)).body.import.summary.accepted, 1)
})

test('what another entity or an already published file holds is not a conflict; a published record is updated and the batch says so', async () => {
  const h = createHarness()
  await stage(h, 'admin-1', 'programs', PROGRAMS)
  assert.equal((await stage(h, 'admin-1', 'terms', TERMS)).body.import.summary.rejected, 0)
  await load(h, 'courses', COURSES)
  const again = await stage(h, 'admin-1', 'courses', [{ ...COURSES[0], title: 'Intro, revised' }])
  assert.equal(again.body.import.summary.rejected, 0)
  assert.equal(again.body.import.updatesPublished, 1)
  assert.equal((await stage(h, 'admin-1', 'courses', [{ ...COURSES[0], course_code: 'CS102' }])).body.import.updatesPublished, 0)
})

test('a failed write while staging leaves nothing behind', async () => {
  let failing = false
  const memory = new Map()
  const storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => { if (failing) throw new Error('disk full'); memory.set(key, value) } }
  const store = createImportStore({ storage, audit: { append() {} } })
  failing = true
  assert.throws(() => store.stage({ actor: { id: 'admin-1' }, entity: 'terms', rows: TERMS }), /disk full/)
  failing = false
  assert.equal(store.list().length, 0)
  assert.equal(store.stage({ actor: { id: 'admin-1' }, entity: 'terms', rows: TERMS }).summary.accepted, 1)
})
