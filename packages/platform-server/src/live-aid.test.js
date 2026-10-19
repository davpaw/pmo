import test from 'node:test'
import assert from 'node:assert/strict'
import { AID_PUBLISHED_ENTITIES, createStudentAidReadHandlersFromPublished } from '../../student-aid/src/index.js'
import { liveReadHandlers } from './live-handlers.js'
import { createHarness } from './test-harness.js'

const harness = () => {
  let h
  const live = liveReadHandlers({ getImports: () => h?.api.imports, entities: AID_PUBLISHED_ENTITIES, build: createStudentAidReadHandlersFromPublished })
  h = createHarness({ apiOptions: { readHandlers: live } })
  return h
}
const load = async (h, entity, rows) => {
  const staged = await h.call('admin-1', 'POST', '/v1/platform/imports', { body: { entity, rows } })
  assert.equal(staged.status, 201, JSON.stringify(staged.body))
  const done = await h.call('steward-1', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
  assert.equal(done.status, 200, JSON.stringify(done.body))
}

test('published awards are what a student sees, and only their own', async () => {
  const h = harness()
  await load(h, 'terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load(h, 'programs', [{ program_code: 'CS', title: 'Computer Science' }])
  const student = (id) => ({ student_id: id, first_name: 'A', last_name: 'B', email: `${id}@college.edu`, program_code: 'CS', term_code: 'F26', status: 'active' })
  await load(h, 'students', [student('student-1'), student('student-2')])
  const before = await h.call('student-1', 'GET', '/v1/student-aid/aid-summary')
  assert.equal(before.body.data.found, false)
  await load(h, 'aid_awards', [
    { student_id: 'student-1', term_code: 'F26', award_type: 'Pell Grant', amount: 3000, status: 'accepted' },
    { student_id: 'student-2', term_code: 'F26', award_type: 'Direct Loan', amount: 900, status: 'offered' },
  ])
  const mine = await h.call('student-1', 'GET', '/v1/student-aid/aid-summary')
  assert.equal(mine.body.data.receivedCents, 300000)
  assert.deepEqual(mine.body.data.awards.map((item) => item.name), ['Pell Grant'])
  const other = await h.call('student-2', 'GET', '/v1/student-aid/disbursement')
  assert.deepEqual(other.body.data.awards.map((item) => item.state), ['not-accepted'])
  assert.doesNotMatch(JSON.stringify(mine.body), /student-2|Direct Loan/)
})

test('before anything is published the aid reads show the demonstration data', async () => {
  const h = harness()
  const demo = await h.call('student-1', 'GET', '/v1/student-aid/aid-summary')
  assert.equal(demo.status, 200)
})
