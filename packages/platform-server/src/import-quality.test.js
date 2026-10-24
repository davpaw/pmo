import test from 'node:test'
import assert from 'node:assert/strict'
import { createHarness } from './test-harness.js'
import { createImportStore } from './data-import.js'

const TERMS = [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }]
const PROGRAMS = [{ program_code: 'CS', title: 'Computer Science' }]
const student = (id, extra = {}) => ({ student_id: id, first_name: 'Ana', last_name: 'Ng', email: `${id}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active', ...extra })

const stage = (h, entity, rows) => h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
const load = async (h, entity, rows) => {
  const staged = await stage(h, entity, rows)
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.', acknowledgeRejected: true } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}
const report = async (h, who = 'auditor-1') => (await h.call(who, 'GET', '/v1/platform/imports/reconciliation')).body
const row = (body, name) => body.entities.find((item) => item.entity === name)

test('an entity nobody loaded says so, and a loaded one shows its counts, causes, publish times and age', async () => {
  const h = createHarness()
  const empty = row(await report(h), 'students')
  assert.equal(empty.state, 'not-loaded')
  assert.deepEqual([empty.publishedRows, empty.firstPublishedAt, empty.lastPublishedAt, empty.ageHours], [0, null, null, null])

  await load(h, 'terms', TERMS)
  await load(h, 'programs', PROGRAMS)
  await load(h, 'students', [student('S1'), student('S2'), student('S1'), student('S3', { status: 'sleeping' }), student('', {})])
  const body = await report(h)
  assert.match(body.asOf, /^\d{4}-\d\d-\d\dT/)
  const students = row(body, 'students')
  assert.deepEqual([students.received, students.publishedRows, students.rejected], [5, 3, 2])
  assert.deepEqual(students.rejectedByCause, { duplicate_key: 1, required: 1, bad_email: 1 })
  assert.equal(students.state, 'needs-attention')
  assert.match(students.firstPublishedAt, /^\d{4}-/)
  assert.equal(students.lastPublishedAt >= students.firstPublishedAt, true)
  assert.equal(typeof students.ageHours, 'number')
  assert.equal(row(body, 'terms').state, 'loaded')
})

test('a repeated key is listed by id, never by content', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  await load(h, 'programs', PROGRAMS)
  await load(h, 'students', [student('S1', { first_name: 'Zebediah' }), student('S1', { first_name: 'Quincy' })])
  const students = row(await report(h), 'students')
  assert.deepEqual(students.duplicates, { rejected: 1, keys: ['S1'], keysTruncated: false })
  assert.doesNotMatch(JSON.stringify(await report(h)), /Zebediah|Quincy|@college\.edu|Ng/)
})

test('a row sent again counts as an update, and a file waiting in another batch is reported as already staged', async () => {
  const h = createHarness()
  await load(h, 'terms', TERMS)
  await load(h, 'programs', PROGRAMS)
  await load(h, 'students', [student('S1')])
  await load(h, 'students', [student('S1'), student('S2')])
  assert.equal(row(await report(h), 'students').updatedByResend, 1)
  await stage(h, 'students', [student('S3')])
  await stage(h, 'students', [student('S3'), student('S4')])
  const students = row(await report(h), 'students')
  assert.equal(students.duplicates.rejected, 1)
  assert.deepEqual(students.duplicates.keys, ['S3'])
  assert.equal(students.staged, 2)
})

test('an orphaned reference is listed by key with the column it breaks, capped, with the full count beside it', () => {
  const memory = new Map()
  const storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
  const rows = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`S${i}`, student(`S${i}`, { program_code: 'GONE' })]))
  memory.set('dataset-students-v1', JSON.stringify({ entity: 'students', version: 1, updatedAt: '2026-10-01T00:00:00.000Z', rows }))
  memory.set('dataset-programs-v1', JSON.stringify({ entity: 'programs', version: 1, updatedAt: '2026-10-01T00:00:00.000Z', rows: { CS: PROGRAMS[0] } }))
  memory.set('dataset-terms-v1', JSON.stringify({ entity: 'terms', version: 1, updatedAt: '2026-10-01T00:00:00.000Z', rows: { F26: TERMS[0] } }))
  const store = createImportStore({ storage, audit: { append() {} }, now: () => '2026-10-02T06:00:00.000Z' })
  const students = store.reconciliation().find((item) => item.entity === 'students')
  assert.equal(students.orphans.count, 25)
  assert.equal(students.orphans.refs.length, 20)
  assert.equal(students.orphans.truncated, true)
  assert.deepEqual(students.orphans.refs[0], { column: 'program_code', refersTo: 'programs', key: 'S0' })
  assert.equal(students.state, 'needs-attention')
  assert.equal(students.ageHours, 30)
  assert.doesNotMatch(JSON.stringify(students), /Ana|ana@/)
})

test('the report is for the auditor, the administrator and the data steward only', async () => {
  const h = createHarness()
  for (const who of ['auditor-1', 'admin-1', 'steward-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/imports/reconciliation')).status, 200, who)
  for (const who of ['student-1', 'registrar-1', 'advisor-1']) assert.equal((await h.call(who, 'GET', '/v1/platform/imports/reconciliation')).status, 403, who)
})
