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

test('the authenticated records directory returns designated fields and respects directory opt-outs', async () => {
  const rows = {
    students: [
      { student_id: 'student-1', first_name: 'Ada', last_name: 'Lovelace', preferred_name: 'Addie', directory_opt_out: false, email: 'private@example.edu', program_code: 'CS', status: 'active' },
      { student_id: 'student-2', first_name: 'Grace', last_name: 'Hopper', directory_opt_out: true, email: 'hidden@example.edu', program_code: 'CS', status: 'active' },
    ],
    programs: [{ program_code: 'CS', title: 'Computer Science' }],
    grades: [{ student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'A' }],
  }
  const handlers = createRecordsReadHandlersFromPublished({ datasetRows: (entity) => rows[entity] ?? [] })
  const h = createHarness({ apiOptions: { readHandlers: handlers } })

  const unauthenticated = await h.call(null, 'GET', '/v1/records/directory')
  assert.equal(unauthenticated.status, 401)
  const response = await h.call('student-1', 'GET', '/v1/records/directory')
  assert.equal(response.status, 200, JSON.stringify(response.body))
  assert.deepEqual(response.body.data.entries, [{ name: { first: 'Ada', last: 'Lovelace', preferred: 'Addie' }, status: 'active', program: 'Computer Science' }])
  assert.doesNotMatch(JSON.stringify(response.body), /private@example|hidden@example|Grace|Hopper/)
})

test('published requests, consents, plans, refunds and verifications are what a student sees, and only their own', async () => {
  const h = harness()
  await loadBase(h)
  await load(h, 'grades', [{ student_id: 'student-1', term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'A' }, { student_id: 'student-2', term_code: 'F26', course_code: 'CS 102', credits: 3, grade: 'B' }])
  await load(h, 'charges', [
    { ledger_id: 'L1', student_id: 'student-1', term_code: 'F26', kind: 'charge', category: 'tuition', amount: 5000, posted_date: '2026-08-01' },
    { ledger_id: 'L2', student_id: 'student-2', term_code: 'F26', kind: 'charge', category: 'tuition', amount: 4000, posted_date: '2026-08-01' },
  ])
  await load(h, 'transcript_requests', [
    { request_id: 'TR-1', student_id: 'student-1', recipient: 'Graduate School', purpose: 'Application', status: 'received', requested_date: '2026-10-01' },
    { request_id: 'TR-2', student_id: 'student-2', recipient: 'Employer', status: 'sent', requested_date: '2026-10-02' },
  ])
  await load(h, 'release_consents', [
    { consent_id: 'RC-1', student_id: 'student-1', recipient: 'Parent or guardian', scope: 'Grades', expires_date: '2099-12-01' },
    { consent_id: 'RC-2', student_id: 'student-2', recipient: 'Employer', scope: 'Enrollment', expires_date: '2099-12-01' },
  ])
  await load(h, 'payment_plans', [{ student_id: 'student-1', term_code: 'F26', installments: 4, paid_installments: 1, installment_amount: 1250, next_due_date: '2026-11-15', status: 'active' }])
  await load(h, 'refunds', [
    { refund_id: 'R1', student_id: 'student-1', term_code: 'F26', amount: 125.5, status: 'approved', method: 'bank-transfer', requested_date: '2026-10-01', expected_date: '2026-10-10' },
    { refund_id: 'R2', student_id: 'student-2', amount: 999, status: 'sent', requested_date: '2026-10-02' },
  ])
  await load(h, 'aid_verifications', [{ student_id: 'student-1', aid_year: '2026-27', status: 'pending', requested_date: '2026-10-02', documents: 'Identity statement; Tax transcript' }])

  const transcript = (await h.call('student-1', 'GET', '/v1/records/transcript')).body.data
  assert.deepEqual(transcript.requests.map((item) => item.id), ['TR-1'])
  assert.deepEqual(transcript.releases.map((item) => [item.id, item.active]), [['RC-1', true]])
  assert.doesNotMatch(JSON.stringify(transcript), /TR-2|RC-2|Employer|student-2/)

  const account = (await h.call('student-1', 'GET', '/v1/finances/account-balance')).body.data
  assert.equal(account.balanceCents, 500000)
  assert.equal(account.plan.installmentCents, 125000)
  assert.equal(account.verificationPending, true)
  assert.doesNotMatch(JSON.stringify(account), /student-2|4000/)

  const refund = (await h.call('student-1', 'GET', '/v1/finances/refund')).body.data
  assert.deepEqual(refund.refunds.map((item) => [item.id, item.amountCents, item.method]), [['R1', 12550, 'bank-transfer']])
  assert.doesNotMatch(JSON.stringify(refund), /R2|999/)

  const other = (await h.call('student-2', 'GET', '/v1/finances/account-balance')).body.data
  assert.equal(other.plan, null, 'another student has no plan')
  assert.equal((await h.call('student-2', 'GET', '/v1/finances/refund')).body.data.refunds[0].id, 'R2')
  assert.equal((await h.call('student-2', 'GET', '/v1/finances/account-balance', { query: { subject: 'student-1' } })).status, 403)
})

test('with no refunds published the refund read says they are not recorded, and the new entities do not disturb the ten', async () => {
  const h = harness()
  await loadBase(h)
  await load(h, 'charges', [{ ledger_id: 'L1', student_id: 'student-1', term_code: 'F26', kind: 'charge', amount: 100, posted_date: '2026-08-01' }])
  assert.match((await h.call('student-1', 'GET', '/v1/finances/refund')).body.data.message, /not recorded/)
  assert.equal((await h.call('student-1', 'GET', '/v1/finances/account-balance')).body.data.balanceCents, 10000)
})
