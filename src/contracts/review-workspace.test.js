import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CASE_STAGES, DEFAULT_QUORUM, NOT_USED_TERMS, REVIEW_CONTAINMENT, REVIEW_CONTRACT_VERSION, REVIEW_FIELD_CLASSES, SCOPE_ATTRIBUTES,
  canAdvance, canViewScoreSheet, eligibleVoters, exampleCase, exampleDocket, isEligibleReviewer, modelEligibleReviewFields, outcomeOf, panelOf,
  requiredVotes, scopeChain, scopeCovers, tally, validateCase, validateDecision, validateDocket, validatePanel, validateRubric, validateScope,
} from './review-workspace.js'

const codes = (problems) => problems.map((problem) => problem.code)
const decided = (overrides = {}) => ({
  ...exampleCase(), stage: 'decision',
  sheets: [{ reviewerId: 'p-chair', rubricVersion: 1, scores: { preparation: 5, fit: 4 } }, { reviewerId: 'p-one', rubricVersion: 1, scores: { preparation: 4, fit: 3 } }, { reviewerId: 'p-two', rubricVersion: 1, scores: { preparation: 4, fit: 4 } }],
  decision: { outcome: 'approve', reason: 'Strong preparation across the rubric', votes: [{ voterId: 'p-chair', vote: 'approve' }, { voterId: 'p-one', vote: 'approve' }, { voterId: 'p-two', vote: 'decline' }] },
  ...overrides,
})

test('the example docket and cases follow the contract', () => {
  assert.equal(REVIEW_CONTRACT_VERSION, '2026-12-11.review-workspace.v1')
  assert.deepEqual(validateDocket(exampleDocket()), [])
  assert.deepEqual(validateCase(exampleDocket(), exampleCase()), [])
  assert.deepEqual(validateCase(exampleDocket(), decided()), [])
})

test('a docket is the only container of cases: no nesting and no project', () => {
  assert.deepEqual(REVIEW_CONTAINMENT, { docket: ['case'], case: [] })
  assert.deepEqual(NOT_USED_TERMS, ['project'])
  for (const key of ['cases', 'children', 'project']) assert.deepEqual(codes(validateCase(exampleDocket(), { ...exampleCase(), [key]: [] })), ['NO_NESTING'], key)
})

test('scope attributes are term, school, campus and major, each optional, and nothing else', () => {
  assert.deepEqual(SCOPE_ATTRIBUTES, ['term', 'school', 'campus', 'major'])
  assert.deepEqual(validateScope({}), [])
  assert.deepEqual(validateScope({ term: '2027-fall', major: 'biology' }), [])
  assert.deepEqual(codes(validateScope({ region: 'east' })), ['SCOPE_ATTRIBUTE_UNKNOWN'])
  assert.deepEqual(codes(validateScope({ term: ' ' })), ['SCOPE_VALUE_INVALID'])
  assert.deepEqual(codes(validateDocket({ ...exampleDocket(), scope: { cohort: 'x' } })), ['SCOPE_ATTRIBUTE_UNKNOWN'])
})

test('a scope path runs broad to narrow, and authority covers only the dockets it names', () => {
  assert.deepEqual(scopeChain({ major: 'biology', term: '2027-fall' }), [['term', '2027-fall'], ['major', 'biology']])
  const scope = exampleDocket().scope
  assert.equal(scopeCovers({ school: 'arts-sciences' }, scope), true)
  assert.equal(scopeCovers({ school: 'engineering' }, scope), false)
  assert.equal(scopeCovers({ school: 'arts-sciences', campus: 'north' }, scope), false)
  assert.equal(scopeCovers({}, scope), false)
})

test('rubrics and panels are checked', () => {
  assert.deepEqual(validateRubric(exampleDocket().rubric), [])
  assert.deepEqual(codes(validateRubric({ id: 'r', version: 0, criteria: [] })), ['RUBRIC_INVALID'])
  assert.deepEqual(codes(validateRubric({ id: 'r', version: 1, criteria: [] })), ['RUBRIC_EMPTY'])
  assert.deepEqual(codes(validateRubric({ id: 'r', version: 1, criteria: [{ id: 'a', label: 'A', weight: 0, scale: { min: 5, max: 1 } }] })), ['CRITERION_WEIGHT', 'CRITERION_SCALE'])
  assert.deepEqual(validatePanel(exampleDocket().panel), [])
  assert.deepEqual(codes(validatePanel({ members: [] })), ['PANEL_EMPTY'])
  assert.deepEqual(codes(validatePanel({ members: [{ personId: 'a', role: 'member' }] })), ['PANEL_CHAIR'])
  assert.deepEqual(codes(validatePanel({ members: [{ personId: 'a', role: 'chair' }, { personId: 'a', role: 'member' }] })), ['PANEL_MEMBER_INVALID', 'PANEL_CHAIR'].slice(0, 1))
  assert.deepEqual(codes(validatePanel({ members: [{ personId: 'a', role: 'chair' }], quorum: { kind: 'count', n: 0 } })), ['QUORUM_INVALID'])
  assert.deepEqual(DEFAULT_QUORUM, { kind: 'majority' })
})

test('scores are hidden from everyone but their author until the reveal stage', () => {
  const sheet = { reviewerId: 'p-one', scores: {} }
  assert.equal(canViewScoreSheet({ stage: 'scoring' }, sheet, 'p-one'), true)
  assert.equal(canViewScoreSheet({ stage: 'scoring' }, sheet, 'p-chair'), false)
  assert.equal(canViewScoreSheet({ stage: 'reveal' }, sheet, 'p-chair'), true)
  const early = { ...exampleCase(), scoreViews: [{ viewerId: 'p-chair', sheetAuthorId: 'p-one', stage: 'scoring' }] }
  assert.deepEqual(codes(validateCase(exampleDocket(), early)), ['SCORES_SHOWN_EARLY'])
  const own = { ...exampleCase(), scoreViews: [{ viewerId: 'p-one', sheetAuthorId: 'p-one', stage: 'scoring' }] }
  assert.deepEqual(validateCase(exampleDocket(), own), [])
  const late = { ...decided(), scoreViews: [{ viewerId: 'p-chair', sheetAuthorId: 'p-one', stage: 'reveal' }] }
  assert.deepEqual(validateCase(exampleDocket(), late), [])
})

test('the preparer of the subject cannot be on the panel, score it or vote on it', () => {
  const docket = exampleDocket()
  const onPanel = { ...docket, panel: { ...docket.panel, members: [...docket.panel.members, { personId: 'p-prep', role: 'member' }] } }
  assert.ok(codes(validateCase(onPanel, exampleCase())).includes('PREPARER_ON_PANEL'))
  assert.equal(isEligibleReviewer(onPanel, exampleCase(), 'p-prep'), false)
  assert.ok(!eligibleVoters(onPanel, exampleCase()).includes('p-prep'))
  const scored = { ...exampleCase(), sheets: [{ reviewerId: 'p-prep', rubricVersion: 1, scores: { preparation: 5, fit: 5 } }] }
  assert.ok(codes(validateCase(docket, scored)).includes('SCORER_NOT_ELIGIBLE'))
})

test('a recused reviewer cannot score or vote and is not counted for the quorum', () => {
  const docket = exampleDocket()
  const record = { ...decided(), recusals: [{ personId: 'p-two', reason: 'Taught the applicant' }] }
  assert.deepEqual(eligibleVoters(docket, record), ['p-chair', 'p-one'])
  assert.equal(requiredVotes(docket, exampleCase()), 2)
  assert.equal(requiredVotes(docket, record), 2)
  const problems = codes(validateCase(docket, record))
  assert.ok(problems.includes('SCORER_NOT_ELIGIBLE'))
  assert.ok(problems.includes('VOTER_NOT_ELIGIBLE'))
})

test('a decision needs a quorum of eligible voters, a reason and the outcome the votes gave', () => {
  const docket = exampleDocket()
  assert.equal(requiredVotes(docket, exampleCase()), 2)
  const one = decided({ decision: { outcome: 'approve', reason: 'Fine by me', votes: [{ voterId: 'p-chair', vote: 'approve' }] } })
  assert.deepEqual(codes(validateCase(docket, one)), ['QUORUM_NOT_MET'])
  const noReason = decided({ decision: { ...decided().decision, reason: ' ' } })
  assert.deepEqual(codes(validateCase(docket, noReason)), ['DECISION_REASON_REQUIRED'])
  const wrong = decided({ decision: { ...decided().decision, outcome: 'decline' } })
  assert.deepEqual(codes(validateCase(docket, wrong)), ['OUTCOME_NOT_VOTED'])
  assert.deepEqual(codes(validateDecision(docket, decided({ decision: { ...decided().decision, outcome: 'maybe' } }))).slice(0, 1), ['OUTCOME_UNKNOWN'])
  const advisoryVote = decided({ decision: { ...decided().decision, votes: [...decided().decision.votes, { voterId: 'p-adv', vote: 'decline' }] } })
  assert.ok(codes(validateCase(docket, advisoryVote)).includes('VOTER_NOT_ELIGIBLE'))
  assert.deepEqual(codes(validateCase(docket, { ...exampleCase(), decision: decided().decision })), ['DECISION_EARLY'])
  assert.deepEqual(codes(validateCase(docket, { ...decided(), decision: null })), ['DECISION_MISSING'])
})

test('a count quorum never needs more votes than there are eligible voters, and a tie goes to the chair’s vote', () => {
  const docket = { ...exampleDocket(), panel: { ...exampleDocket().panel, quorum: { kind: 'count', n: 9 } } }
  assert.equal(requiredVotes(docket, exampleCase()), 3)
  const tie = [{ voterId: 'p-chair', vote: 'approve' }, { voterId: 'p-one', vote: 'decline' }]
  const two = { ...exampleDocket(), panel: { members: [{ personId: 'p-chair', role: 'chair' }, { personId: 'p-one', role: 'member' }], quorum: { kind: 'majority' } } }
  assert.equal(outcomeOf(two, exampleCase(), tie), 'approve')
  assert.equal(outcomeOf(two, exampleCase(), [{ voterId: 'p-one', vote: 'decline' }, { voterId: 'p-chair', vote: 'waitlist' }]), 'waitlist')
  assert.equal(outcomeOf(two, exampleCase(), []), null)
  assert.deepEqual(tally(exampleDocket(), exampleCase(), [{ voterId: 'p-one', vote: 'approve' }, { voterId: 'p-one', vote: 'decline' }]).counts, { approve: 1, decline: 0, waitlist: 0 })
})

test('a case moves one stage at a time, and leaves scoring only with every sheet or the chair’s override', () => {
  const docket = exampleDocket()
  assert.deepEqual(CASE_STAGES, ['intake', 'assignment', 'scoring', 'reveal', 'discussion', 'decision', 'notice'])
  assert.equal(canAdvance(docket, { ...exampleCase(), stage: 'intake' }, 'assignment'), null)
  assert.equal(canAdvance(docket, { ...exampleCase(), stage: 'intake' }, 'scoring').code, 'STAGE_ORDER')
  assert.equal(canAdvance(docket, { ...exampleCase(), stage: 'reveal' }, 'assignment').code, 'STAGE_ORDER')
  assert.equal(canAdvance(docket, exampleCase(), 'reveal').code, 'SCORES_MISSING')
  assert.equal(canAdvance(docket, exampleCase(), 'reveal', { chairOverride: true }), null)
  const all = [...decided().sheets, { reviewerId: 'p-adv', rubricVersion: 1, scores: { preparation: 3, fit: 3 } }]
  assert.equal(canAdvance(docket, decided({ stage: 'scoring', decision: null, sheets: all }), 'reveal'), null)
  assert.equal(canAdvance(docket, decided({ stage: 'scoring', decision: null }), 'reveal').code, 'SCORES_MISSING')
})

test('a panel override applies to one case and leaves the docket’s panel alone', () => {
  const docket = exampleDocket()
  const override = { members: [{ personId: 'p-alt', role: 'chair' }, { personId: 'p-one', role: 'member' }] }
  const record = { ...exampleCase(), panelOverride: override }
  assert.equal(panelOf(docket, record), override)
  assert.equal(panelOf(docket, exampleCase()), docket.panel)
  assert.equal(isEligibleReviewer(docket, record, 'p-chair'), false)
  assert.deepEqual(codes(validateCase(docket, { ...record, panelOverride: { members: [{ personId: 'x', role: 'member' }] } })).slice(0, 1), ['PANEL_CHAIR'])
})

test('only structural fields may enter a model context', () => {
  assert.ok(Object.values(REVIEW_FIELD_CLASSES).every((kind) => ['none', 'identity', 'restricted'].includes(kind)))
  const allowed = modelEligibleReviewFields()
  assert.ok(allowed.includes('docket.scope') && allowed.includes('case.stage'))
  for (const field of ['sheet.scores', 'sheet.comment', 'post.text', 'decision.reason', 'artifact.content', 'case.subject.preparedBy']) assert.ok(!allowed.includes(field), field)
})
