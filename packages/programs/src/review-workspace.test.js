import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { CATALOG_HANDOFF_UNIT, DEFAULT_REVIEW_RULES, SCHEDULER_HANDOFF_UNIT, applyReviewRulesChange, classSubmissionHandoff, committeePanel, createProgramsService, openCurriculumMeeting, revisionOutcome } from './index.js'

// Step 4.8.7: curriculum meetings and class submissions on the shared review workspace.
const service = createProgramsService()
const committee = committeePanel({ chairId: 'c-chair', memberIds: ['c-one', 'c-two', 'c-author'] })
const items = [
  { kind: 'revision', id: 'CR-100', preparedBy: 'c-author' },
  { kind: 'revision', id: 'CR-102', preparedBy: 'c-author' },
  { kind: 'submission', id: 'NEW-1', preparedBy: 'c-one' },
]
const make = (rules = DEFAULT_REVIEW_RULES) => {
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z' })
  const meeting = openCurriculumMeeting(workspace, { service, meetingId: '2027-02', title: 'Curriculum committee, February', term: '2027-fall', committee, deanId: 'dean-1', items, rules, actorId: 'c-chair' })
  return { workspace, meeting }
}
const caseFor = (workspace, meeting, itemId) => workspace.listCases(meeting.docketId).find((item) => item.subject.ref === itemId)
const panelIds = (workspace, meeting, itemId) => { const record = caseFor(workspace, meeting, itemId); return (record.panelOverride ?? workspace.getDocket(meeting.docketId).panel).members.map((member) => member.personId) }

test('a curriculum meeting is a docket and each change or class submission a case, with the committee as panel', () => {
  const { workspace, meeting } = make()
  assert.equal(meeting.ok, true, JSON.stringify(meeting.refused))
  assert.equal(meeting.cases.length, 3)
  assert.deepEqual(workspace.getDocket(meeting.docketId).panel.members.map((member) => member.personId), ['c-chair', 'c-one', 'c-two', 'c-author'])
  assert.deepEqual(workspace.listCases(meeting.docketId).map((item) => item.subject.type), ['curriculum-change', 'curriculum-change', 'class-submission'])
  assert.ok(workspace.listCases(meeting.docketId).every((item) => /^(CR|NEW)-/.test(item.subject.ref)), 'a subject is an id, not a name')
})

test('a change that newly requires a course for many students goes to the dean, using the dean setting', () => {
  const { workspace, meeting } = make()
  assert.equal(meeting.cases.find((item) => item.itemId === 'CR-100').reviewer, 'curriculum-committee')
  assert.equal(meeting.cases.find((item) => item.itemId === 'CR-102').reviewer, 'dean')
  assert.deepEqual(panelIds(workspace, meeting, 'CR-102'), ['dean-1'])
  // the dean raises the point above 11: the same change now goes to the committee
  const raised = applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 12 })
  const again = make(raised.rules)
  assert.equal(again.meeting.cases.find((item) => item.itemId === 'CR-102').reviewer, 'curriculum-committee')
  // zero sends every change to the dean
  const zero = make(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 0 }).rules)
  assert.equal(zero.meeting.cases.find((item) => item.itemId === 'CR-100').reviewer, 'dean')
  assert.equal(zero.meeting.cases.find((item) => item.itemId === 'NEW-1').reviewer, 'curriculum-committee', 'a class submission is the committee\'s')
})

test('the author of a change cannot review it, and the dean decides an escalated change alone', () => {
  const { workspace, meeting } = make()
  assert.equal(panelIds(workspace, meeting, 'CR-100').includes('c-author'), false)
  assert.equal(panelIds(workspace, meeting, 'NEW-1').includes('c-one'), false)
  const escalated = caseFor(workspace, meeting, 'CR-102')
  for (const stage of ['assignment', 'scoring']) assert.equal(workspace.advance(escalated.id, stage, { actorId: 'dean-1' }).ok, true)
  assert.equal(workspace.submitScore(escalated.id, { reviewerId: 'c-chair', scores: { rationale: 5, impact: 5, resources: 5 } }).ok, false, 'a committee member is not on the dean panel')
  assert.equal(workspace.submitScore(escalated.id, { reviewerId: 'dean-1', scores: { rationale: 4, impact: 3, resources: 4 } }).ok, true)
})

test('an approved class submission is handed to the catalog and scheduler work units and changes nothing directly', () => {
  const { workspace, meeting } = make()
  const record = caseFor(workspace, meeting, 'NEW-1')
  assert.deepEqual(classSubmissionHandoff(record, { submission: { id: 'NEW-1' } }), [], 'nothing before a decision')
  for (const stage of ['assignment', 'scoring']) assert.equal(workspace.advance(record.id, stage, { actorId: 'c-chair' }).ok, true)
  for (const id of ['c-chair', 'c-two', 'c-author']) assert.equal(workspace.submitScore(record.id, { reviewerId: id, scores: { rationale: 4, impact: 4, resources: 3 } }).ok, true)
  for (const stage of ['reveal', 'discussion']) assert.equal(workspace.advance(record.id, stage, { actorId: 'c-chair' }).ok, true)
  for (const id of ['c-chair', 'c-two']) assert.equal(workspace.castVote(record.id, { voterId: id, vote: 'approve' }).ok, true)
  assert.equal(workspace.decide(record.id, { actorId: 'c-chair', outcome: 'approve', reason: 'Fills a gap in the nursing sequence' }).ok, true)
  const decided = caseFor(workspace, meeting, 'NEW-1')
  const handoff = classSubmissionHandoff(decided, { submission: { id: 'NEW-1', courseId: 'NURS 1500', title: 'Clinical foundations' } })
  assert.deepEqual(handoff.map((call) => call.unitId), [CATALOG_HANDOFF_UNIT, SCHEDULER_HANDOFF_UNIT])
  assert.deepEqual(handoff[0].payload, { submissionId: 'NEW-1', courseId: 'NURS 1500', title: 'Clinical foundations' })
  assert.doesNotMatch(JSON.stringify(handoff), /gap in the nursing|score|vote/i, 'the reason, votes and scores stay in the workspace')
  assert.deepEqual(classSubmissionHandoff(decided, { submission: { id: 'other' } }), [], 'the submission must be this case')
  assert.deepEqual(revisionOutcome(decided), null, 'a submission is not a requirement change')
  assert.deepEqual(revisionOutcome({ subject: { type: 'curriculum-change', ref: 'CR-100' }, decision: { outcome: 'decline' } }), { revisionId: 'CR-100', outcome: 'decline' })
})

test('a declined submission starts nothing', () => {
  const declined = { subject: { type: 'class-submission', ref: 'NEW-1' }, decision: { outcome: 'decline' } }
  assert.deepEqual(classSubmissionHandoff(declined, { submission: { id: 'NEW-1' } }), [])
})
