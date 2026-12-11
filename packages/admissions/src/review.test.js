import assert from 'node:assert/strict'
import test from 'node:test'
import { createReviewWorkspace } from '@highered/review-workspace'
import { ADMISSIONS_REVIEW_OUTCOMES, cohortDockets, createAdmissionsLifecycleOwner, decisionHandoff, openAdmissionsReview } from './index.js'

// Step 4.8.6: the incoming-class docket on the shared review workspace.
const panel = { members: [{ personId: 'r-chair', role: 'chair' }, { personId: 'r-one', role: 'member' }, { personId: 'r-two', role: 'member' }], quorum: { kind: 'majority' } }
const apps = [
  { id: 'app-1', prospectId: 'pr-1', term: '2027-fall', intendedMajor: 'Biology', readerId: 'r-one' },
  { id: 'app-2', prospectId: 'pr-2', term: '2027-fall', intendedMajor: 'Biology', readerId: 'r-prep' },
  { id: 'app-3', prospectId: 'pr-3', term: '2027-fall', intendedMajor: 'Mechanical Engineering', readerId: 'r-prep' },
]
const make = () => {
  let n = 0
  const workspace = createReviewWorkspace({ now: () => '2026-12-11T10:00:00.000Z', newId: (kind) => `${kind}-${++n}` })
  return { workspace, opened: openAdmissionsReview(workspace, { applications: apps, panel, actorId: 'r-chair' }) }
}

test('each incoming-class cohort is a docket and each applicant a case, with the rubric and panel on the docket', () => {
  const dockets = cohortDockets(apps, { panel })
  assert.deepEqual(dockets.map((d) => d.scope), [
    { term: '2027-fall', school: 'dietrich-school-of-arts-and-sciences', major: 'biology' },
    { term: '2027-fall', school: 'swanson-school-of-engineering', major: 'mechanical-engineering' },
  ])
  assert.deepEqual(dockets[0].outcomes, [...ADMISSIONS_REVIEW_OUTCOMES])
  const { workspace, opened } = make()
  assert.equal(opened.ok, true, JSON.stringify(opened.refused))
  assert.equal(opened.dockets.length, 2)
  assert.deepEqual(opened.dockets.map((d) => d.cases.length), [2, 1])
  const docket = workspace.getDocket(opened.dockets[0].docketId)
  assert.equal(docket.panel.members.length, 3)
  assert.equal(docket.rubric.criteria.length, 3)
  const subjects = workspace.listCases(docket.id).map((c) => c.subject)
  assert.ok(subjects.every((s) => s.type === 'applicant' && /^app-/.test(s.ref)), 'a subject is the application id, not a name')
})

test('the preparer of a file cannot score it, because they are not on its panel', () => {
  const { workspace, opened } = make()
  const [first] = opened.dockets[0].cases
  // app-1 was prepared by r-one, who sits on the docket panel: r-one is off this case's panel.
  assert.equal(workspace.advance(first.caseId, 'assignment', { actorId: 'r-chair' }).ok, true)
  assert.equal(workspace.advance(first.caseId, 'scoring', { actorId: 'r-chair' }).ok, true)
  const refused = workspace.submitScore(first.caseId, { reviewerId: 'r-one', scores: { preparation: 5, essay: 5, recommendation: 5 } })
  assert.equal(refused.ok, false)
  assert.equal(workspace.submitScore(first.caseId, { reviewerId: 'r-two', scores: { preparation: 3, essay: 4, recommendation: 4 } }).ok, true)
  // another file, prepared by someone off the panel, keeps the whole panel
  const second = opened.dockets[0].cases[1]
  assert.equal(workspace.listCases(opened.dockets[0].docketId).find((c) => c.id === second.caseId).panelOverride, undefined)
})

test('scores stay blind until reveal, and a decision needs a quorum and a reason', () => {
  const { workspace, opened } = make()
  const { caseId } = opened.dockets[0].cases[1]
  for (const stage of ['assignment', 'scoring']) assert.equal(workspace.advance(caseId, stage, { actorId: 'r-chair' }).ok, true)
  for (const id of ['r-chair', 'r-one', 'r-two']) assert.equal(workspace.submitScore(caseId, { reviewerId: id, scores: { preparation: 4, essay: 3, recommendation: 4 } }).ok, true)
  assert.deepEqual(workspace.readScoreSheets(caseId, 'r-one').sheets?.map((s) => s.reviewerId), ['r-one'], 'a reviewer sees only their own sheet before the reveal')
  assert.equal(workspace.advance(caseId, 'reveal', { actorId: 'r-chair' }).ok, true)
  assert.equal(workspace.advance(caseId, 'discussion', { actorId: 'r-chair' }).ok, true)
  assert.equal(workspace.decide(caseId, { actorId: 'r-chair', outcome: 'admit', reason: 'Strong file' }).ok, false, 'no quorum yet')
  assert.equal(workspace.castVote(caseId, { voterId: 'r-chair', vote: 'admit' }).ok, true)
  assert.equal(workspace.castVote(caseId, { voterId: 'r-one', vote: 'admit' }).ok, true)
  assert.equal(workspace.decide(caseId, { actorId: 'r-chair', outcome: 'admit', reason: '' }).ok, false, 'a reason is required')
  assert.equal(workspace.decide(caseId, { actorId: 'r-chair', outcome: 'admit', reason: 'Strong file' }).ok, true)
})

const fixtureStore = (initial) => {
  let tables = structuredClone(initial)
  return () => ({ tables: () => structuredClone(tables), revision: (value) => JSON.stringify(value), execute(call, decide) {
    const result = decide({ tables: structuredClone(tables), payload: call.step.payload, subject: call.subject, actor: { id: 'office' }, at: '2026-11-27T12:00:00Z' })
    tables = { ...tables, ...result.tables }
    return result.result
  } })
}

test('a decided case reaches the existing admissions decision work unit and the stage the applicant sees is the same', () => {
  const { workspace, opened } = make()
  const { caseId } = opened.dockets[0].cases[1]
  assert.equal(decisionHandoff(workspace.listCases(opened.dockets[0].docketId).find((c) => c.id === caseId)), null, 'nothing before a decision')
  for (const stage of ['assignment', 'scoring']) workspace.advance(caseId, stage, { actorId: 'r-chair' })
  for (const id of ['r-chair', 'r-one', 'r-two']) workspace.submitScore(caseId, { reviewerId: id, scores: { preparation: 4, essay: 3, recommendation: 4 } })
  for (const stage of ['reveal', 'discussion']) workspace.advance(caseId, stage, { actorId: 'r-chair' })
  for (const id of ['r-chair', 'r-one']) workspace.castVote(caseId, { voterId: id, vote: 'waitlist' })
  assert.equal(workspace.decide(caseId, { actorId: 'r-chair', outcome: 'waitlist', reason: 'Strong, but the cohort is full' }).ok, true)
  const owner = createAdmissionsLifecycleOwner({ createStore: fixtureStore({ terms: [{ term_code: '2027-fall' }] }) })
  const act = (unit, subject, payload) => owner.actionHandlers[unit]({ subject, step: { payload } })
  act('highered.admissions.application-submit', 'pr-2', { expectedRevision: 'absent', term: '2027-fall', intendedMajor: 'Biology', evidenceRef: 'application-evidence' })
  const read = owner.readHandlers['highered.admissions.application-status']({ subject: 'pr-2' })
  const application = { id: read.applicationId, prospectId: 'pr-2' }
  const decided = workspace.listCases(opened.dockets[0].docketId).find((c) => c.id === caseId)
  assert.equal(decisionHandoff(decided, { application: { id: 'other', prospectId: 'pr-2' }, revision: read.revision }), null, 'the case must be for this file')
  const handoff = decisionHandoff({ ...decided, subject: { ...decided.subject, ref: application.id } }, { application, revision: read.revision })
  assert.deepEqual(Object.keys(handoff.payload).sort(), ['applicationId', 'decision', 'expectedRevision'], 'only the outcome crosses; no reason, vote or score')
  assert.equal(handoff.unitId, 'highered.admissions.decision')
  act(handoff.unitId, handoff.subject, handoff.payload)
  assert.equal(owner.readHandlers['highered.admissions.application-status']({ subject: 'pr-2' }).stage, 'waitlisted')
  const stale = { ...handoff.payload, expectedRevision: 'old' }
  assert.throws(() => act(handoff.unitId, handoff.subject, stale), /STALE_LIFECYCLE_RECORD/)
})
