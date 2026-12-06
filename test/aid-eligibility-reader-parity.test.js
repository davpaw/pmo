import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultDataset } from '@highered/synthetic-data'
import { aidTablesFromPublished as localAid, transcriptsFromPublished as localTranscripts } from '../packages/aid-eligibility/src/published-readers.js'
import { transcriptsFromPublished as recordsTranscripts } from '../packages/student-records/src/published.js'
import { aidTablesFromPublished as aidAid } from '../packages/student-aid/src/published.js'

// Step 7.10.35: aid-eligibility keeps local copies of the published-row mapping (it may not import student packages).
// This root test is the guard that fails when a copy drifts. It may import all three packages because test/ is not a package.

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const pick = (rows, fields) => rows.map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])))
const TRANSCRIPT_FIELDS = ['studentId', 'term', 'courseId', 'credits', 'grade', 'points']
const AWARD_FIELDS = ['id', 'studentId', 'aidYear', 'type', 'name', 'status']

const compare = (data) => {
  const src = source(data)
  assert.deepEqual(pick(localTranscripts(src), TRANSCRIPT_FIELDS), pick(recordsTranscripts(src), TRANSCRIPT_FIELDS), 'transcripts')
  const local = localAid(src)
  const original = aidAid(src)
  assert.equal(local === null, original === null, 'both or neither publish aid tables')
  if (local) assert.deepEqual(pick(local.aidAwards, AWARD_FIELDS), pick(original.aidAwards, AWARD_FIELDS), 'aid awards')
  return { local, original }
}

const award = (studentId, term, name, amount, status) => ({ student_id: studentId, term_code: term, award_type: name, amount, status })
const grade = (course, letter, extra = {}) => ({ student_id: 'S1', term_code: 'F26', course_code: course, credits: 3, grade: letter, ...extra })

const TERMS = [{ term_code: 'F26', start_date: '2026-08-24' }, { term_code: 'S27', start_date: '2027-01-11' }, { term_code: 'SU26', start_date: '2026-06-29' }, { term_code: 'JUL', start_date: '2026-07-01' }, { term_code: 'JUN', start_date: '2026-06-30' }, { term_code: 'BAD', start_date: 'not a date' }]
const LETTERS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'W', 'P', 'I', ' b+ ', 'f']
const KINDS = [['Federal Direct Loan', 'Loan'], ['Federal Work-Study', 'Work-Study'], ['Work Study', 'Work-Study'], ['workstudy', 'Work-Study'], ['Merit Scholarship', 'Scholarship'], ['Pell Grant', 'Grant'], ['SEOG', 'Grant'], ['State Grant', 'Grant'], ['Tuition Waiver', 'Other'], ['', 'Other']]
const STATUSES = ['offered', 'Pending', 'accepted', 'DISBURSED', 'paid', ' Declined ', 'cancelled', '']

const HAND = {
  terms: TERMS,
  grades: [
    ...LETTERS.map((letter, i) => grade(`C${i}`, letter)),
    grade('OVR', 'B', { points: 3.5 }), grade('OVRW', 'W', { points: 0 }), grade('BLANK', 'A', { points: '' }), grade('NULLP', 'C', { points: null }), grade('STR', 'A', { points: '3.9' }),
  ],
  aid_awards: [
    ...KINDS.map(([name], i) => award(`S${i}`, 'F26', name, 1000 + i, 'accepted')),
    ...STATUSES.map((status, i) => award('S1', i % 2 ? 'S27' : 'F26', 'Pell Grant', 500, status)),
    award('S2', 'SU26', 'Loan', 100, 'offered'), award('S2', 'JUL', 'Loan', 100, 'offered'), award('S2', 'JUN', 'Loan', 100, 'offered'), award('S2', 'BAD', 'Loan', 100, 'offered'), award('S2', 'MISSING', 'Loan', 100, 'offered'),
    award('S3', 'F26', 'Inexact thousandth', 1.005, 'offered'), award('S3', 'F26', 'Inexact sum', 0.1 + 0.2, 'offered'),
    award('S3', 'F26', 'Currency symbol', '$1,000.00', 'offered'), award('S3', 'F26', 'Currency prefix', '€5', 'offered'), award('S3', 'F26', 'Exact string', '1250.50', 'offered'),
    award('S3', 'F26', 'Blank', '', 'offered'), award('S3', 'F26', 'Missing amount', undefined, 'offered'), award('S3', 'F26', 'Null amount', null, 'offered'),
    award('S3', 'F26', 'Reversal', -250, 'declined'), award('S3', 'F26', 'Garbage', 'abc', 'offered'), award('S3', 'F26', 'Whole number string', ' 75 ', 'offered'),
  ],
}

test('hand-built dataset: the local transcript and aid readers match the originals on every field eligibility uses', () => {
  const { local } = compare(HAND)
  const byName = (name) => local.aidAwards.find((a) => a.name === name)
  for (const [name, kind] of KINDS.filter(([n]) => n)) assert.equal(byName(name).type, kind, name)
  assert.deepEqual([...new Set(local.aidAwards.map((a) => a.type))].sort(), ['Grant', 'Loan', 'Other', 'Scholarship', 'Work-Study'])
  assert.deepEqual([...new Set(local.aidAwards.map((a) => a.status))].sort(), ['accepted', 'declined', 'disbursed', 'offered', 'unknown'])
})

test('hand-built dataset: the same rows are left out for inexact amounts, and ids keep their place', () => {
  const { local, original } = compare(HAND)
  const names = local.aidAwards.map((a) => a.name)
  for (const left of ['Inexact thousandth', 'Inexact sum', 'Blank', 'Missing amount', 'Null amount', 'Garbage']) assert.ok(!names.includes(left), `${left} is left out`)
  assert.equal(local.aidAwards.length, original.aidAwards.length)
  assert.ok(local.aidAwards.length < HAND.aid_awards.length)
  assert.ok(names.includes('Exact string') && names.includes('Reversal'))
})

test('hand-built dataset: W grades, points overrides and unscaled grades read the same', () => {
  compare(HAND)
  const rows = localTranscripts(source(HAND))
  const of = (course) => rows.find((r) => r.courseId === course)
  assert.equal(of('C12').points, null)
  assert.equal(of('OVR').points, 3.5)
  assert.equal(of('OVRW').points, 0)
  assert.equal(of('C13').points, null)
  assert.equal(of('C15').grade, 'B+')
})

test('nothing published: both readers return no aid tables', () => {
  const { local, original } = compare({ terms: TERMS })
  assert.equal(local, null)
  assert.equal(original, null)
  compare({ aid_verifications: [{ student_id: 'S1', aid_year: '2026-27', status: 'Open' }] })
})

test('demonstration dataset, as published rows: the readers agree', () => {
  const { tables } = defaultDataset()
  const data = {
    terms: tables.terms.map((term) => ({ term_code: term.id, start_date: term.start })),
    grades: tables.transcripts.map((row) => ({ student_id: row.studentId, term_code: row.term, course_code: row.courseId, credits: row.credits, grade: row.grade, points: row.points })),
    aid_awards: tables.aidAwards.map((row) => ({ student_id: row.studentId, term_code: row.aidYear, award_type: row.name, amount: row.amountCents / 100, status: row.status })),
  }
  // An award's aid year comes from its term's start date, so give each aid year a term that starts in it.
  const yearStart = (aidYear) => `${aidYear.slice(0, 4)}-09-01`
  data.terms.push(...[...new Set(tables.aidAwards.map((row) => row.aidYear))].map((aidYear) => ({ term_code: aidYear, start_date: yearStart(aidYear) })))
  const { local } = compare(data)
  assert.ok(data.grades.length > 1000 && local.aidAwards.length > 100)
  assert.deepEqual(pick(local.aidAwards, ['type', 'name']), pick(tables.aidAwards, ['type', 'name']))
  assert.deepEqual(local.aidAwards.map((a) => a.aidYear), tables.aidAwards.map((a) => a.aidYear))
  assert.deepEqual(local.aidAwards.map((a) => a.status), tables.aidAwards.map((a) => a.status))
})
