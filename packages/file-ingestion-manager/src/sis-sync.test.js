import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createEdFiClient } from './sis-edfi-client.js'
import { createEdFiMock } from './sis-edfi-mock.js'
import { EDFI_FIELD_MAP, mapEdFi, termCodeFor } from './sis-edfi-mapping.js'
import { ARCHIVE_LIMIT, ONBOARDING_TEMPLATE_VERSION, archiveEntry, purgeArchive, stageEntity, stagedKey, syncEdFi } from './sis-sync.js'
import { normaliseValue } from '../../../src/contracts/vocabularies.js'

const extract = JSON.parse(readFileSync(new URL('../test-imports/edfi-ods-v4/sample-extract.json', import.meta.url), 'utf8'))
const ASOF = '2026-10-22'
const STARTED = '2026-10-22T09:00:00.000Z'

const connect = (mockOptions = {}, clientOptions = {}) => {
  const mock = createEdFiMock({ data: extract, ...mockOptions })
  const client = createEdFiClient({ baseUrl: 'https://sis.example.edu', credentials: () => ({ clientId: 'mock-client', clientSecret: 'mock-secret' }), fetchImpl: mock.fetch, pageSize: 4, sleep: async () => {}, ...clientOptions })
  return { mock, client }
}
const run = (options = {}, mockOptions, clientOptions) => {
  const { mock, client } = connect(mockOptions, clientOptions)
  return syncEdFi({ client, asOf: ASOF, startedAt: STARTED, ...options }).then((result) => ({ result, mock }))
}

/* Strings that identify a person or a record in the fixture and must never reach a report. */
const PRIVATE = ['Placeholder', 'Testcase', 'A-1003', 'A-1006', 'A-9999', 'example.edu', '2001-02-03', 'Cy', 'Eli']
const exposes = (value) => PRIVATE.filter((item) => JSON.stringify(value).includes(item))

test('term codes come from the session date and term, and are empty when the term is not recognised', () => {
  assert.equal(termCodeFor({ beginDate: '2026-08-24', termDescriptor: 'uri://ed-fi.org/TermDescriptor#Fall', sessionName: 'x' }), '2026FA')
  assert.equal(termCodeFor({ beginDate: '2027-01-11', termDescriptor: 'uri://ed-fi.org/TermDescriptor#Other', sessionName: 'Spring 2027' }), '2027SP')
  assert.equal(termCodeFor({ beginDate: '2027-06-01', termDescriptor: '', sessionName: 'Summer' }), '2027SU')
  assert.equal(termCodeFor({ beginDate: '2027-01-04', termDescriptor: 'uri://ed-fi.org/TermDescriptor#Other', sessionName: 'Intersession' }), '')
  assert.equal(termCodeFor({}), '')
})

test('mapping needs an as-of date and known entities', () => {
  assert.throws(() => mapEdFi(extract, {}), /asOf/)
  assert.throws(() => mapEdFi(extract, { asOf: ASOF, entities: ['grades'] }), /Unknown entity/)
})

test('students take email, program, term and status from the associated resources', () => {
  const { students } = mapEdFi(extract, { asOf: ASOF, entities: ['students'] })
  const byId = Object.fromEntries(students.rows.map((row) => [row.position, row.values]))
  assert.deepEqual(byId[1], { student_id: 'A-1001', first_name: 'Ada', last_name: 'Example', email: 'ada.example@example.edu', program_code: 'NURS-BS', term_code: '2026FA', status: 'active' })
  assert.equal(byId[2].status, 'active', 'the latest school association wins over an older exit')
  assert.equal(byId[4].status, 'graduated')
  assert.equal(byId[3].email, '')
  assert.equal(byId[6].program_code, '')
  const later = mapEdFi(extract, { asOf: '2027-08-01', entities: ['students'] }).students.rows[0].values
  assert.equal(later.term_code, '2027SP', 'after every term has ended, the latest term is used')
})

test('a sample extract imports with a mapping report', async () => {
  const { result } = await run()
  assert.equal(result.status, 'completed_with_errors')
  assert.equal(result.mode, 'full')
  const counts = Object.fromEntries(Object.entries(result.entities).map(([name, item]) => [name, [item.report.total, item.report.accepted, item.report.rejected]]))
  assert.deepEqual(counts, { terms: [3, 2, 1], students: [6, 3, 3], sections: [6, 4, 2], enrollments: [6, 4, 2] })

  const sections = result.entities.sections.accepted
  assert.deepEqual(sections.map((row) => `${row.term_code}/${row.course_code}/${row.section_code}`), ['2026FA/ENG-101/01', '2026FA/ENG-101/02', '2026FA/NURS-210/01', '2027SP/BIO-120/01'])
  const enrollments = result.entities.enrollments.accepted
  assert.equal(enrollments.find((row) => row.student_id === 'A-1002' && row.section_code === '02').status, 'completed')
  assert.equal(enrollments.find((row) => row.student_id === 'A-1001' && row.course_code === 'NURS-210').status, 'enrolled')

  const mapping = result.entities.students.mapping
  assert.equal(mapping.standard, 'Ed-Fi ODS/API, Data Standard 4.x')
  assert.equal(mapping.driver, 'students')
  assert.equal(mapping.source, 6)
  assert.deepEqual(mapping.columns.map((column) => column.column), Object.keys(EDFI_FIELD_MAP.students.columns))
  assert.deepEqual(mapping.columns.find((column) => column.column === 'email'), { column: 'email', from: ['studentEducationOrganizationAssociations.electronicMails'], filled: 5, empty: 1 })
  assert.deepEqual(mapping.ignoredFields.students, ['birthDate'], 'unmapped fields are named, never shown')
  assert.deepEqual(result.entities.sections.mapping.ignoredFields.sections, ['availableCredits', 'sequenceOfCourse'])
})

test('duplicates and errors are reported without exposing records', async () => {
  const { result } = await run()
  const students = result.entities.students
  assert.deepEqual(students.rejected, [
    { row: 3, errors: [{ column: 'email', code: 'required' }] },
    { row: 5, errors: [{ column: 'student_id', code: 'duplicate_key' }] },
    { row: 6, errors: [{ column: 'program_code', code: 'required' }] },
  ])
  assert.deepEqual(students.report.byError, { required: 2, duplicate_key: 1 })
  assert.equal(students.report.duplicates, 1)
  assert.deepEqual(result.entities.enrollments.rejected.map((item) => item.errors[0]), [{ column: 'student_id', code: 'unresolved_reference' }, { column: 'student_id+term_code+course_code+section_code', code: 'duplicate_key' }])
  assert.deepEqual(result.entities.terms.rejected, [{ row: 4, errors: [{ column: 'term_code', code: 'unresolved_reference' }] }])

  const failed = result.stagedRecords.filter((record) => record.status === 'failed')
  assert.equal(failed.length, 3 + 1 + 2 + 2)
  assert.ok(failed.every((record) => /^row-\d+$/.test(record.externalId) && record.processed === false))
  assert.deepEqual(exposes({ rejected: Object.values(result.entities).map((item) => item.rejected), reports: Object.values(result.entities).map((item) => [item.report, item.mapping]), failed, archive: result.archive, deletes: result.deletes }), [])
})

test('keys already staged are not staged again', async () => {
  const existing = new Set([stagedKey({ integrationId: 'sis-edfi-students', externalId: 'A-1002', processDate: ASOF })])
  const { result } = await run({ existingKeys: existing, entities: ['students'] })
  assert.deepEqual(result.entities.students.rejected.find((item) => item.row === 2), { row: 2, errors: [{ column: 'student_id', code: 'already_staged' }] })
  assert.equal(result.entities.students.report.duplicates, 2)
})

test('abort mode stops at the first rejected record and skips the rest', async () => {
  const { result } = await run({ errorMode: 'abort' })
  assert.equal(result.status, 'aborted')
  assert.equal(result.entities.terms.report.aborted, true)
  assert.equal(result.entities.students.skipped, true)
  assert.deepEqual(result.archive.entries.map((entry) => entry.integrationId), ['sis-edfi-terms'])
})

test('only the requested entities are read', async () => {
  const { result, mock } = await run({ entities: ['sections'] })
  assert.deepEqual(Object.keys(result.entities), ['sections'])
  const read = new Set(mock.calls.filter((call) => call.path.startsWith('/data/')).map((call) => call.path.split('/').pop()))
  assert.deepEqual([...read].sort(), ['sections', 'sessions'])
  await assert.rejects(syncEdFi({ client: connect().client, asOf: ASOF, entities: ['grades'] }), RangeError)
  await assert.rejects(syncEdFi({ client: connect().client, asOf: ASOF, entities: [] }), RangeError)
})

test('an incremental sync reads changed students only, counts deletes, and returns the next change version', async () => {
  const { result, mock } = await run({ entities: ['students'], since: 40 }, {
    changeVersions: { students: [5, 50, 5, 5, 5, 5] },
    newestChangeVersion: 77,
    deleted: { students: [{ id: 'gone', changeVersion: 60 }, { id: 'old', changeVersion: 3 }] },
  })
  assert.equal(result.mode, 'incremental')
  assert.deepEqual(result.entities.students.accepted.map((row) => row.student_id), ['A-1002'])
  assert.deepEqual(result.deletes, { students: 1 })
  assert.equal(result.cursor.next, 78)
  const studentCalls = mock.calls.filter((call) => call.path.endsWith('/students'))
  assert.ok(studentCalls.every((call) => call.query.minChangeVersion === '40' && call.query.maxChangeVersion === '77'))
  assert.ok(mock.calls.filter((call) => call.path.endsWith('/sessions')).every((call) => call.query.minChangeVersion === undefined))
})

test('an incremental sync is refused when the server cannot support it or the saved version is too old', async () => {
  await assert.rejects(run({ since: 5 }, { changeVersions: null }), (error) => error.code === 'change_queries_unavailable')
  await assert.rejects(run({ since: 0 }, { oldestChangeVersion: 10 }), (error) => error.code === 'change_window_expired')
  const full = (await run({}, { changeVersions: null })).result
  assert.equal(full.cursor.next, null)
})

test('retention and archive: a manifest is kept, expired entries are purged, and the data is not archived', async () => {
  const old = { fileName: 'old.sync', integrationId: 'sis-edfi-students', archivedAt: '2025-01-01T00:00:00.000Z', status: 'completed', records: 9 }
  const unreadable = { fileName: 'odd.sync', integrationId: 'sis-edfi-students', archivedAt: 'not a date', status: 'completed', records: 1 }
  const recent = { fileName: 'recent.sync', integrationId: 'sis-edfi-students', archivedAt: '2026-10-01T00:00:00.000Z', status: 'completed', records: 4 }
  const { result } = await run({ archive: [recent, old, unreadable], retentionDays: 30 })

  assert.equal(result.archive.purged, 1)
  assert.deepEqual(result.archive.entries.map((entry) => entry.fileName).slice(-2), ['recent.sync', 'odd.sync'])
  assert.deepEqual(result.archive.entries.slice(0, 4).map((entry) => [entry.integrationId, entry.records, entry.retainUntil]), [
    ['sis-edfi-terms', 3, '2026-11-21T09:00:00.000Z'],
    ['sis-edfi-students', 6, '2026-11-21T09:00:00.000Z'],
    ['sis-edfi-sections', 6, '2026-11-21T09:00:00.000Z'],
    ['sis-edfi-enrollments', 6, '2026-11-21T09:00:00.000Z'],
  ])
  assert.deepEqual(exposes(result.archive), [])
  assert.ok(!JSON.stringify(result.archive).includes('Ada'))
})

test('purge uses the console rule, and the archive list is capped', () => {
  const day = 86_400_000
  const now = Date.parse('2026-10-22T00:00:00Z')
  const { kept, removed } = purgeArchive([{ archivedAt: new Date(now - 2 * day).toISOString() }, { archivedAt: new Date(now - 40 * day).toISOString() }], { retentionDays: 30, now })
  assert.equal(kept.length, 1)
  assert.equal(removed, 1)
  assert.equal(purgeArchive([{ archivedAt: new Date(now - 400 * day).toISOString() }], { retentionDays: 0, now }).removed, 1, 'a zero setting falls back to the default of 365 days')
  assert.equal(archiveEntry({ integrationId: 'x', startedAt: STARTED, processDate: ASOF, status: 'completed', records: 1, retentionDays: 99999 }).retainUntil, new Date(Date.parse(STARTED) + 3650 * day).toISOString())
  assert.equal(ARCHIVE_LIMIT, 200)
})

test('staging rejects a bad date or email by column and code only', () => {
  const rows = [{ position: 1, values: { term_code: '2026FA', name: 'Fall', start_date: '2026-13-40', end_date: '2026-12-18' }, issues: [] }]
  const staged = stageEntity({ entity: 'terms', rows, processDate: ASOF, startedAt: STARTED })
  assert.deepEqual(staged.rejected, [{ row: 1, errors: [{ column: 'start_date', code: 'bad_date' }] }])
  const email = stageEntity({ entity: 'students', rows: [{ position: 1, values: { student_id: 'Q', first_name: 'a', last_name: 'b', email: 'not-an-email', program_code: 'p', term_code: 't', status: 'active' }, issues: [] }], processDate: ASOF, startedAt: STARTED })
  assert.deepEqual(email.rejected[0].errors, [{ column: 'email', code: 'bad_email' }])
  assert.ok(!JSON.stringify(email.stagedRecords).includes('not-an-email'))
})

/* ---------------------------------------------------------------- vocabularies and the template version (step 3.9.3) */

test('every status the mapping writes is in the vocabulary, and the load names the template version and counts the statuses', async () => {
  const { result } = await run()
  for (const [entity, vocabulary] of [['students', 'student-status'], ['enrollments', 'enrollment-status']]) {
    for (const row of result.entities[entity].accepted) assert.equal(normaliseValue(vocabulary, row.status).ok, true, `${entity} ${row.status}`)
    const { report } = result.entities[entity]
    assert.equal(report.templateVersion, ONBOARDING_TEMPLATE_VERSION)
    assert.equal(report.vocabulary.quarantined, 0)
  }
  assert.equal(result.templateVersion, ONBOARDING_TEMPLATE_VERSION)
  assert.ok(result.entities.students.report.vocabulary.recognised > 0, 'the status check ran')
})

test('a status the vocabulary does not list is rejected as bad_value, counted, and never shown in the report', () => {
  const row = (position, status) => ({ position, issues: [], values: { student_id: `S${position}`, first_name: 'A', last_name: 'B', email: 'a@x.example.edu', program_code: 'CS', term_code: '2026FA', status } })
  const staged = stageEntity({ entity: 'students', rows: [row(1, 'Active'), row(2, 'sleeping'), row(3, 'leave of absence')], processDate: ASOF, startedAt: STARTED })
  assert.deepEqual(staged.accepted.map((item) => item.status), ['active', 'leave-of-absence'], 'a recognised spelling loads as its canonical id')
  assert.deepEqual(staged.rejected, [{ row: 2, errors: [{ column: 'status', code: 'bad_value' }] }])
  assert.deepEqual(staged.report.vocabulary, { recognised: 2, quarantined: 1 })
  assert.equal(staged.report.byError.bad_value, 1)
  assert.equal(JSON.stringify(staged).includes('sleeping'), false, 'the rejected value is not in the result')
})
