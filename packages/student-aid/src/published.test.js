import assert from 'node:assert/strict'
import test from 'node:test'
import { aidTablesFromPublished, aidYearOf, awardKindOf, createStudentAidReadHandlersFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const STUDENT = { student_id: 'S1', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }
const TERM = { term_code: 'F26', start_date: '2026-08-24' }

test('the aid year runs July to June', () => {
  assert.equal(aidYearOf('2026-08-24'), '2026-27')
  assert.equal(aidYearOf('2027-01-12'), '2026-27')
  assert.equal(aidYearOf('2026-06-30'), '2025-26')
  assert.equal(aidYearOf('not a date'), 'unknown')
})

test('a kind of aid is read from its name, and a name nobody recognises is Other', () => {
  assert.deepEqual(['Direct Loan', 'Federal Work Study', 'Pell Grant', 'Merit Scholarship', 'Tuition waiver'].map(awardKindOf), ['Loan', 'Work-Study', 'Grant', 'Scholarship', 'Other'])
})

test('nothing published means no tables, so the demonstration data stays', () => {
  assert.equal(aidTablesFromPublished(source({ students: [STUDENT], terms: [TERM] })), null)
})

test('awards keep the published amount and status; an unrecognised status is carried as unknown and never as ready', () => {
  const tables = aidTablesFromPublished(source({
    students: [STUDENT], terms: [TERM],
    aid_awards: [
      { student_id: 'S1', term_code: 'F26', award_type: 'Pell Grant', amount: 4000, status: 'Accepted' },
      { student_id: 'S1', term_code: 'F26', award_type: 'Direct Loan', amount: 1500.5, status: 'on hold' },
    ],
  }))
  assert.deepEqual(tables.aidAwards.map((item) => [item.type, item.aidYear, item.amountCents, item.status]), [['Grant', '2026-27', 400000, 'accepted'], ['Loan', '2026-27', 150050, 'unknown']])
  assert.deepEqual(tables.aidVerifications, [])
  const handlers = createStudentAidReadHandlersFromPublished(source({
    students: [STUDENT], terms: [TERM],
    aid_awards: [{ student_id: 'S1', term_code: 'F26', award_type: 'Direct Loan', amount: 100, status: 'on hold' }],
  }))
  const summary = handlers['highered.student-aid.aid-summary']({ subject: 'S1' })
  assert.equal(summary.receivedCents, 0)
  assert.equal(summary.pending[0].kind, 'status-unclear')
  const disbursement = handlers['highered.student-aid.disbursement']({ subject: 'S1' })
  assert.equal(disbursement.awards[0].state, 'unknown')
  assert.equal(handlers['highered.student-aid.aid-summary']({ subject: 'S1000002' }).found, false, 'demonstration students are gone once real ones are loaded')
})

const VERIFICATIONS = [
  { student_id: 'S1', aid_year: '2026-27', status: 'Pending', requested_date: '2026-09-01', documents: 'Tax transcript; Household size statement' },
  { student_id: 'S2', aid_year: '2026-27', status: 'complete', documents: 'Identity statement' },
]
const STUDENT2 = { ...STUDENT, student_id: 'S2' }

test('published verifications are what the aid summary shows as needed, only for that student and only while pending', () => {
  const data = source({ students: [STUDENT, STUDENT2], terms: [TERM], aid_awards: [{ student_id: 'S1', term_code: 'F26', award_type: 'Pell Grant', amount: 1000, status: 'offered' }], aid_verifications: VERIFICATIONS })
  const handlers = createStudentAidReadHandlersFromPublished(data)
  const mine = handlers['highered.student-aid.aid-summary']({ subject: 'S1' })
  assert.deepEqual(mine.pending.filter((item) => item.kind === 'verification').map((item) => item.label), ['Tax transcript is needed for verification.', 'Household size statement is needed for verification.'])
  const other = handlers['highered.student-aid.aid-summary']({ subject: 'S2' })
  assert.equal(other.pending.some((item) => item.kind === 'verification'), false, 'a completed verification is not asked for again')
  assert.doesNotMatch(JSON.stringify(other), /Tax transcript/, 'nobody sees another student’s documents')
})

test('verifications alone are enough to replace the demonstration tables, and a student with none has none', () => {
  assert.equal(aidTablesFromPublished(source({ aid_verifications: VERIFICATIONS })).aidAwards.length, 0)
  const handlers = createStudentAidReadHandlersFromPublished(source({ students: [STUDENT, STUDENT2], aid_verifications: [VERIFICATIONS[0]] }))
  assert.equal(handlers['highered.student-aid.aid-summary']({ subject: 'S2' }).pending.length, 0)
})

test('with nothing published the aid reads are the demonstration data, or "not loaded" when demonstration is off', () => {
  assert.equal(createStudentAidReadHandlersFromPublished(source({}))['highered.student-aid.aid-summary']({ subject: 'S1000001' }).found, true)
  const off = createStudentAidReadHandlersFromPublished(source({}), { demonstration: false })
  for (const id of ['highered.student-aid.aid-summary', 'highered.student-aid.disbursement']) assert.deepEqual(off[id]({ subject: 'S1' }), { found: false, notLoaded: true, message: 'Student aid records are not loaded yet.' }, id)
})

test('a published disbursement date is kept when it is a date and left out when it is not', () => {
  const tables = aidTablesFromPublished(source({
    students: [STUDENT], terms: [TERM],
    aid_awards: [
      { student_id: 'S1', term_code: 'F26', award_type: 'Pell Grant', amount: 100, status: 'accepted', disbursement_date: '2026-09-01' },
      { student_id: 'S1', term_code: 'F26', award_type: 'Merit Scholarship', amount: 100, status: 'accepted', disbursement_date: 'soon' },
      { student_id: 'S1', term_code: 'F26', award_type: 'Direct Loan', amount: 100, status: 'accepted' },
    ],
  }))
  assert.deepEqual(tables.aidAwards.map((item) => item.disbursesOn), ['2026-09-01', null, null])
})
