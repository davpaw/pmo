import test from 'node:test'
import assert from 'node:assert/strict'
import { ELIGIBILITY_PUBLISHED_ENTITIES, createEligibilityReadHandlersFromPublished } from '../../aid-eligibility/src/index.js'
import { FINANCE_PUBLISHED_ENTITIES, createFinanceReadHandlersFromPublished } from '../../finance-operations/src/index.js'
import { RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished } from '../../student-records/src/index.js'
import { liveReadHandlers } from './live-handlers.js'
import { createHarness } from './test-harness.js'

const harness = () => {
  let h
  const live = (entities, build) => liveReadHandlers({ getImports: () => h?.api.imports, entities, build })
  h = createHarness({
    apiOptions: {
      readHandlers: {
        ...live(RECORDS_PUBLISHED_ENTITIES, createRecordsReadHandlersFromPublished),
        ...live(FINANCE_PUBLISHED_ENTITIES, createFinanceReadHandlersFromPublished),
        ...live(ELIGIBILITY_PUBLISHED_ENTITIES, createEligibilityReadHandlersFromPublished),
      },
    },
  })
  return h
}
const stage = (h, entity, rows) => h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
const load = async (h, entity, rows) => {
  const staged = await stage(h, entity, rows)
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}
const student = (id) => ({ student_id: id, first_name: 'A', last_name: 'B', email: `${id}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active' })

const loadBase = async (h) => {
  await load(h, 'terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load(h, 'programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load(h, 'courses', [{ course_code: 'CS 101', title: 'Intro', credits: 3, subject: 'CS' }, { course_code: 'CS 102', title: 'Next', credits: 3, subject: 'CS' }])
  await load(h, 'students', [student('student-1'), student('student-2')])
}

test('published grades and charges are what a student sees, and only their own', async () => {
  const h = harness()
  await loadBase(h)
  await load(h, 'grades', [
    { student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'A' },
    { student_id: 'student-2', term_code: 'F26', course_code: 'CS 102', credits: 3, grade: 'F' },
  ])
  await load(h, 'charges', [
    { ledger_id: 'L1', student_id: 'student-1', term_code: 'F26', kind: 'Charge', category: 'tuition', amount: 5000, posted_date: '2026-08-01' },
    { ledger_id: 'L2', student_id: 'student-1', term_code: 'F26', kind: 'payment', amount: 1250.5, posted_date: '2026-08-10' },
    { ledger_id: 'L3', student_id: 'student-2', term_code: 'F26', kind: 'charge', category: 'housing', amount: 900, posted_date: '2026-08-01' },
  ])

  const transcript = await h.call('student-1', 'GET', '/v1/records/transcript')
  assert.equal(transcript.body.data.cumulativeGpa, 4)
  assert.equal(transcript.body.data.major, 'Computer Science')
  assert.doesNotMatch(JSON.stringify(transcript.body), /student-2|CS 102/)

  const account = await h.call('student-1', 'GET', '/v1/finances/account-balance')
  assert.equal(account.body.data.balanceCents, 374950)
  assert.doesNotMatch(JSON.stringify(account.body), /housing|student-2/)

  const mine = await h.call('student-2', 'GET', '/v1/aid-eligibility/eligibility')
  assert.equal(mine.body.data.status, 'at-risk')
  const other = await h.call('student-1', 'GET', '/v1/aid-eligibility/eligibility')
  assert.equal(other.body.data.status, 'meets')
})

test('a charge with an unknown kind or a negative amount is rejected, never loaded', async () => {
  const h = harness()
  await loadBase(h)
  const staged = await stage(h, 'charges', [
    { ledger_id: 'L1', student_id: 'student-1', term_code: 'F26', kind: 'refund', amount: 10, posted_date: '2026-08-01' },
    { ledger_id: 'L2', student_id: 'student-1', term_code: 'F26', kind: 'charge', amount: -10, posted_date: '2026-08-01' },
    { ledger_id: 'L3', student_id: 'student-1', term_code: 'F26', kind: 'charge', amount: 10, posted_date: '2026-08-01' },
  ])
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  assert.deepEqual(staged.body.import.rejected.map((item) => item.errors[0].code), ['bad_value', 'out_of_range'])
  assert.equal(staged.body.import.summary.accepted, 1)
})

test('before anything is published the reads show the demonstration data', async () => {
  const h = harness()
  for (const path of ['/v1/records/transcript', '/v1/finances/account-balance', '/v1/aid-eligibility/eligibility']) {
    const response = await h.call('student-1', 'GET', path)
    assert.equal(response.status, 200, path)
  }
})
