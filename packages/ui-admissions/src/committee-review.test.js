import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { renderCommitteeReview } from './index.js'
import { renderApplications } from './views.js'

// Step 4.8.6: the admissions screen embeds the shared review workspace.
const panel = { members: [{ personId: 'r-chair', role: 'chair' }, { personId: 'r-one', role: 'member' }, { personId: 'r-two', role: 'member' }], quorum: { kind: 'majority' } }
const rubric = { id: 'rubric', version: 1, criteria: [{ id: 'preparation', label: 'Academic preparation', weight: 1, scale: { min: 1, max: 5 } }] }
const setup = () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const docket = workspace.openDocket({ id: 'd-1', title: 'Incoming class 2027-fall: arts, biology', scope: { term: '2027-fall' }, rubric, panel, outcomes: ['admit', 'deny', 'waitlist', 'request-info'], actorId: 'r-chair' })
  assert.ok(docket.ok)
  const made = workspace.addCase({ docketId: 'd-1', subject: { type: 'applicant', ref: 'app-1', preparedBy: 'r-prep' }, actorId: 'r-chair' })
  assert.ok(made.ok)
  return { workspace, caseId: made.caseId }
}
const out = (value) => (value === '' ? '' : toHtml(value))

test('with no workspace from the host the committee section is empty and the screen is unchanged', () => {
  assert.equal(out(renderCommitteeReview({})), '')
  assert.equal(out(renderCommitteeReview({ committeeReview: { workspace: null, viewerId: 'r-one' } })), '')
  assert.equal(out(renderCommitteeReview({ committeeReview: { workspace: setup().workspace } })), '', 'no viewer, nothing drawn')
})

test('the docket list and a case come from the shared screens, in English and Spanish', () => {
  const { workspace, caseId } = setup()
  const list = out(renderCommitteeReview({ preferences: { language: 'en-US', locale: 'en-US' }, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } }))
  assert.match(list, /data-committee-review/)
  assert.match(list, /Incoming class 2027-fall/)
  assert.match(list, /data-docket="d-1"/)
  const es = out(renderCommitteeReview({ preferences: { language: 'es-US', locale: 'es-US' }, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } }))
  assert.match(es, /Incoming class 2027-fall/)
  assert.doesNotMatch(es, /Review dockets/)
  const open = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'r-one', caseId } }))
  assert.match(open, /data-review-stages/)
  assert.match(open, /data-review-panel/)
  assert.doesNotMatch(open, /app-1</, 'the applicant file id is not drawn as a name')
  assert.match(out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'r-one', caseId: 'missing' } })), /data-review-error="NOT_FOUND"/)
})

test('a person off the panel gets the not-on-panel notice, never the evaluation', () => {
  const { workspace, caseId } = setup()
  const view = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'someone-else', caseId } }))
  assert.match(view, /not on the panel|not available|panel/i)
  assert.doesNotMatch(view, /data-form="review-score"/)
})

test('the applications screen draws the committee section only when the host supplies a workspace', () => {
  const { workspace } = setup()
  const base = { applications: [], seatsLeft: 5, selectedApplicationId: null, preferences: {} }
  assert.doesNotMatch(out(renderApplications(base)), /data-committee-review/)
  assert.match(out(renderApplications({ ...base, committeeReview: { workspace, viewerId: 'r-one', docketIds: ['d-1'] } })), /data-committee-review/)
})
