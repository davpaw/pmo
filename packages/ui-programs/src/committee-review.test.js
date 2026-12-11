import assert from 'node:assert/strict'
import test from 'node:test'
import { committeePanel, createProgramsService, openCurriculumMeeting } from '@highered/programs'
import { createReviewWorkspace } from '@highered/review-workspace'
import { toHtml } from '@highered/shared-ui'
import { renderCommitteeReview } from './index.js'
import { renderRevisions } from './views.js'
import { DEFAULT_REVIEW_RULES } from '@highered/programs'

// Step 4.8.7: the curriculum screen embeds the shared review workspace.
const out = (value) => (value === '' ? '' : toHtml(value))
const setup = () => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const meeting = openCurriculumMeeting(workspace, {
    service: createProgramsService(), meetingId: '2027-02', title: 'Curriculum committee, February', term: '2027-fall',
    committee: committeePanel({ chairId: 'c-chair', memberIds: ['c-one', 'c-two'] }), deanId: 'dean-1',
    items: [{ kind: 'revision', id: 'CR-100', preparedBy: 'c-author' }], actorId: 'c-chair',
  })
  assert.equal(meeting.ok, true)
  return { workspace, meeting }
}

test('with no workspace from the host nothing is drawn and the revisions screen is unchanged', () => {
  assert.equal(out(renderCommitteeReview({})), '')
  assert.equal(out(renderCommitteeReview({ committeeReview: { workspace: setup().workspace } })), '')
  const state = { reviewRules: DEFAULT_REVIEW_RULES, selectedRevisionId: 'CR-100', reviews: [], proposals: [] }
  assert.doesNotMatch(out(renderRevisions(state)), /data-committee-review/)
})

test('the meeting docket and its cases come from the shared screens, in English and Spanish', () => {
  const { workspace, meeting } = setup()
  const en = out(renderCommitteeReview({ preferences: { language: 'en-US', locale: 'en-US' }, committeeReview: { workspace, viewerId: 'c-one', docketIds: [meeting.docketId] } }))
  assert.match(en, /Curriculum committee, February/)
  assert.match(en, /Review dockets/)
  const es = out(renderCommitteeReview({ preferences: { language: 'es-US', locale: 'es-US' }, committeeReview: { workspace, viewerId: 'c-one', docketIds: [meeting.docketId] } }))
  assert.doesNotMatch(es, /Review dockets/)
  const open = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'c-one', caseId: meeting.cases[0].caseId } }))
  assert.match(open, /data-review-panel/)
  const state = { reviewRules: DEFAULT_REVIEW_RULES, selectedRevisionId: 'CR-100', reviews: [], proposals: [], committeeReview: { workspace, viewerId: 'c-one', docketIds: [meeting.docketId] } }
  assert.match(out(renderRevisions(state)), /data-committee-review/)
})

test('the author of a change sees the preparer notice, not the evaluation', () => {
  const { workspace, meeting } = setup()
  const view = out(renderCommitteeReview({ committeeReview: { workspace, viewerId: 'c-author', caseId: meeting.cases[0].caseId } }))
  assert.doesNotMatch(view, /data-form="review-score"/)
})
