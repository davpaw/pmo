import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_REVIEW_RULES, REVIEW_ROLES, SMALL_COUNT, applyReviewRulesChange, approvalForRevision, createProgramsReadHandlers, createProgramsService, shownCount } from './index.js'

const service = createProgramsService()

test('a change below the dean point goes to the committee, at or above it to the dean', () => {
  assert.equal(approvalForRevision(DEFAULT_REVIEW_RULES, 9).approverRole, REVIEW_ROLES.committee)
  assert.equal(approvalForRevision(DEFAULT_REVIEW_RULES, 10).approverRole, REVIEW_ROLES.dean)
  assert.equal(approvalForRevision(DEFAULT_REVIEW_RULES, 10).escalated, true)
})

test('zero sends every change to the dean, and the point cannot pass its ceiling', () => {
  const zero = applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 0 })
  assert.equal(zero.ok, true)
  assert.equal(approvalForRevision(zero.rules, 0).approverRole, REVIEW_ROLES.dean)
  assert.equal(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 101 }).ok, false)
  assert.equal(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: -1 }).ok, false)
  assert.equal(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 2.5 }).ok, false)
  assert.equal(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: Number.NaN }).ok, false)
  assert.equal(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { limits: { deanFrom: 5000 } }).errors[0].code, 'FIELD_LOCKED')
  assert.equal(DEFAULT_REVIEW_RULES.deanFrom, 10, 'the defaults are not changed in place')
})

test('small counts are shown as a band', () => {
  assert.equal(shownCount(0), '0')
  assert.equal(shownCount(1), `fewer than ${SMALL_COUNT}`)
  assert.equal(shownCount(SMALL_COUNT - 1), `fewer than ${SMALL_COUNT}`)
  assert.equal(shownCount(SMALL_COUNT), String(SMALL_COUNT))
})

test('an impact report carries counts only, the catalog release, and a modeled label', () => {
  for (const item of service.revisions()) {
    const report = service.impactReport(item.id)
    assert.equal(report.catalogReleaseId, 'v2026.08.30')
    assert.equal(report.basis, 'modeled')
    assert.ok(report.assumptions.length > 0)
    assert.equal(report.counts.students, report.counts.alreadyCompleted + report.counts.newlyRequired)
    assert.ok(!JSON.stringify(report).match(/studentId|\bS-\d/), item.id)
  }
  assert.equal(service.impactReport('CR-0'), null)
})

test('the review queue lists open revisions with the reviewer the rule picks', () => {
  const open = service.reviewQueue()
  assert.ok(open.length > 0 && open.every((row) => row.id && ['curriculum-committee', 'dean'].includes(row.reviewer)))
  assert.ok(open.every((row) => row.id !== 'CR-103'), 'an approved revision is not in the queue')
  const strict = service.reviewQueue(applyReviewRulesChange(DEFAULT_REVIEW_RULES, { deanFrom: 0 }).rules)
  assert.ok(strict.every((row) => row.reviewer === 'dean'))
})

test('read handlers answer a program or a revision and refuse an unknown one', () => {
  const handlers = createProgramsReadHandlers(service)
  const [first] = service.revisions()
  const details = handlers['highered.programs.program-details']({ query: { major: first.majorName } })
  assert.equal(details.found, true)
  assert.ok(details.core.length > 0)
  assert.equal(handlers['highered.programs.program-details']({ query: { major: 'Nope' } }).found, false)
  assert.equal(handlers['highered.programs.curriculum-map']({ query: { revisionId: first.id } }).revisionId, first.id)
  assert.equal(handlers['highered.programs.curriculum-map']({ query: { revisionId: 'CR-0' } }).found, false)
  assert.ok(handlers['highered.programs.curriculum-map']({ query: {} }).revisions.length > 0)
})
