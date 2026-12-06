import assert from 'node:assert/strict'
import test from 'node:test'
import { createEligibilityReadHandlersFromPublished, eligibilityTablesFromPublished } from './published.js'

const source = (data) => ({ datasetRows: (entity) => data[entity] || [] })
const student = (id) => ({ student_id: id, first_name: 'A', last_name: 'B', email: `${id}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active' })
const grade = (id, course, grade, credits = 3) => ({ student_id: id, term_code: 'F26', course_code: course, credits, grade })
const DATA = {
  students: [student('S1'), student('S2'), student('S3')],
  terms: [{ term_code: 'F26', start_date: '2026-08-24' }],
  grades: [grade('S1', 'A', 'A'), grade('S1', 'B', 'B'), grade('S2', 'A', 'F'), grade('S2', 'B', 'D')],
  aid_awards: [{ student_id: 'S1', term_code: 'F26', award_type: 'Merit Scholarship', amount: 2000, status: 'accepted' }],
}

test('nothing published means no tables, so the demonstration data stays', () => {
  assert.equal(eligibilityTablesFromPublished(source({ students: DATA.students })), null)
})

test('standing comes from the published grades, and the verdict follows the rule', () => {
  const handlers = createEligibilityReadHandlersFromPublished(source(DATA))
  const read = (subject) => handlers['highered.aid-eligibility.eligibility']({ subject })
  assert.equal(read('S1').status, 'meets')
  assert.equal(read('S2').status, 'at-risk')
  assert.equal(read('S3').status, 'no-coursework')
  assert.equal(read('someone-else').found, false)
})

test('renewal lists the published renewable awards, and only for that student', () => {
  const handlers = createEligibilityReadHandlersFromPublished(source(DATA))
  const renewal = handlers['highered.aid-eligibility.renewal']
  assert.deepEqual(renewal({ subject: 'S1' }).awards.map((award) => award.name), ['Merit Scholarship'])
  assert.deepEqual(renewal({ subject: 'S2' }).awards, [])
})

test('publishing only grades leaves no demonstration awards behind', () => {
  const handlers = createEligibilityReadHandlersFromPublished(source({ students: DATA.students, grades: DATA.grades }))
  assert.deepEqual(handlers['highered.aid-eligibility.renewal']({ subject: 'S1' }).awards, [])
})

test('a published review is the one the eligibility answer shows, only for that student', () => {
  const data = { ...DATA, sap_reviews: [{ student_id: 'S2', term_code: 'F26', status: 'Warning', gpa: 1.4, pace: 55 }] }
  const handlers = createEligibilityReadHandlersFromPublished(source(data))
  assert.deepEqual(handlers['highered.aid-eligibility.eligibility']({ subject: 'S2' }).review, { status: 'warning', term: 'F26' })
  assert.equal(handlers['highered.aid-eligibility.eligibility']({ subject: 'S1' }).review, null)
  assert.equal(eligibilityTablesFromPublished(source({ sap_reviews: data.sap_reviews })).sapReviews[0].pace, 55)
})

test('with nothing published the reads are the demonstration data, or "not loaded" when demonstration is off', () => {
  assert.equal(createEligibilityReadHandlersFromPublished(source({}))['highered.aid-eligibility.eligibility']({ subject: 'S1000001' }).found, true)
  const off = createEligibilityReadHandlersFromPublished(source({}), { demonstration: false })
  for (const id of ['highered.aid-eligibility.eligibility', 'highered.aid-eligibility.renewal']) assert.deepEqual(off[id]({ subject: 'S1' }), { found: false, notLoaded: true, message: 'Aid eligibility records are not loaded yet.' }, id)
})

test('the package reads published rows itself, and a host can inject its own readers', () => {
  const tables = eligibilityTablesFromPublished(source({ ...DATA, aid_awards: [...DATA.aid_awards, { student_id: 'S1', term_code: 'F26', award_type: 'Pell Grant', amount: '1.234', status: 'paid' }] }))
  assert.deepEqual(tables.aidAwards.map((a) => [a.id, a.type, a.aidYear, a.status]), [['AW-00001', 'Scholarship', '2026-27', 'accepted']])
  assert.equal(tables.transcripts.find((t) => t.grade === 'A').points, 4)
  const injected = eligibilityTablesFromPublished(source({}), { transcriptsFromPublished: () => [], aidTablesFromPublished: () => ({ aidAwards: [{ id: 'X' }] }) })
  assert.deepEqual(injected.aidAwards, [{ id: 'X' }])
  assert.equal(eligibilityTablesFromPublished(source({}), { transcriptsFromPublished: () => [], aidTablesFromPublished: () => null }), null)
})
