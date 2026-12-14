import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APPROVAL_TTL_HOURS, approvalState, auditTrail, composePackage, decidePackage, revisePackage, routeApproval, sendGate,
} from './campaign-package.js'

// Step 8.52.4: approval routing, separation of duties, expiry and re-approval on change. Fixture data only.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const HOUR = 3_600_000
const orgs = { institution: null, admissions: 'institution', nursing: 'institution' }
const section = (id, ownerOrg, extra = {}) => ({ id, version: 1, ownerOrg, status: 'approved', text: { default: `Text ${id}` }, ...extra })
const image = (id) => ({ id, version: 1, ownerOrg: 'institution', status: 'approved', kind: 'image', format: 'jpg', sizeBytes: 1000, widthPx: 1080, heightPx: 1080, altText: 'A picture' })
const registry = () => ({
  orgs,
  sections: { welcome: section('welcome', 'institution'), dates: section('dates', 'admissions'), tour: section('tour', 'nursing', { sharedWith: ['admissions'] }), extra: section('extra', 'institution') },
  media: { hero: image('hero'), other: image('other') },
})
const cohort = (over = {}) => ({ id: 'CHRT-0001', version: 1, domain: 'prospect', count: 50, publishedAt: '2026-12-13T10:00:00Z', freshness: { asOf: '2026-12-13T10:00:00Z' }, ...over })
const make = (over = {}) => composePackage({ id: 'camp-1', orgId: 'admissions', author: 'riley', cohort: cohort(), channels: ['email'], sectionIds: ['welcome'], mediaByChannel: {}, ...over }, registry(), NOW).package
const decide = (pkg, decisions, who, orgId, decision = 'approve', rationale = 'Reviewed', now = NOW) => decidePackage(pkg, decisions, { reviewer: who, orgId, decision, rationale }, now)

test('routing computes reviewers from ownership, channel risk and people-type impact before submission', () => {
  const low = routeApproval(make())
  assert.deepEqual({ orgs: low.orgs, risk: low.risk, independentReview: low.independentReview, reasons: low.reasons }, { orgs: ['admissions'], risk: 'medium', independentReview: false, reasons: [] })
  const crossOrg = routeApproval(make({ sectionIds: ['welcome', 'tour'] }))
  assert.deepEqual(crossOrg.orgs, ['admissions', 'nursing'])
  assert.deepEqual(crossOrg.reasons, ['OWNERSHIP_SPANS_ORGS'])
  const instagram = routeApproval(make({ channels: ['email', 'instagram'], mediaByChannel: { instagram: ['hero'] } }))
  assert.equal(instagram.risk, 'high')
  assert.deepEqual(instagram.reasons, ['HIGH_RISK_CHANNEL'])
  const multi = routeApproval(make({ peopleTypes: ['prospect', 'prospect'] }))
  assert.equal(multi.independentReview, false, 'repeating one people type is still one people type')
  assert.equal(low.ttlHours, APPROVAL_TTL_HOURS)
})

test('an author cannot self-approve a campaign that needs independent review, and always records a rationale', () => {
  const pkg = make({ channels: ['instagram'], mediaByChannel: { instagram: ['hero'] } })
  assert.equal(decide(pkg, [], 'riley', 'admissions').code, 'SEPARATION_OF_DUTIES')
  assert.equal(decide(pkg, [], 'riley', 'admissions', 'reject').code, 'SEPARATION_OF_DUTIES', 'nor reject it on their own behalf')
  assert.equal(decide(pkg, [], 'sam', 'admissions', 'approve', '  ').code, 'RATIONALE_REQUIRED')
  assert.equal(decide(pkg, [], 'sam', 'admissions', 'maybe').code, 'DECISION_INVALID')
  assert.equal(decide(pkg, [], '', 'admissions').code, 'REVIEWER_REQUIRED')
  assert.equal(decide(pkg, [], 'sam', 'nursing').code, 'APPROVER_ORG_NOT_REQUIRED')
  assert.equal(decide(pkg, [], 'sam', 'admissions').ok, true)
  const low = make()
  assert.equal(decide(low, [], 'riley', 'admissions').ok, true, 'a low-risk package from one organization may be approved by its own author')
})

test('cross-department campaigns need every owner, not a quorum', () => {
  const pkg = make({ sectionIds: ['welcome', 'tour'] })
  let decisions = decide(pkg, [], 'sam', 'admissions').decisions
  assert.equal(approvalState(pkg, decisions, NOW), 'in-review')
  assert.deepEqual(sendGate(pkg, decisions, NOW).problems, [{ code: 'APPROVAL_MISSING', orgId: 'nursing' }])
  decisions = decide(pkg, decisions, 'lee', 'nursing').decisions
  assert.equal(approvalState(pkg, decisions, NOW), 'approved')
  assert.equal(sendGate(pkg, decisions, NOW).ok, true)
})

test('a rejection stops the package and is kept with its reason', () => {
  const pkg = make({ sectionIds: ['welcome', 'tour'] })
  let decisions = decide(pkg, [], 'sam', 'admissions').decisions
  const rejected = decide(pkg, decisions, 'lee', 'nursing', 'reject', 'The open house date is wrong')
  assert.equal(rejected.ok, true)
  decisions = rejected.decisions
  assert.equal(approvalState(pkg, decisions, NOW), 'rejected')
  assert.deepEqual(sendGate(pkg, decisions, NOW).problems, [{ code: 'APPROVAL_REJECTED', orgId: 'nursing' }])
  assert.equal(decisions.at(-1).rationale, 'The open house date is wrong')
})

test('approval expires and blocks dispatch until it is renewed', () => {
  const pkg = make()
  const decisions = decide(pkg, [], 'sam', 'admissions').decisions
  assert.equal(approvalState(pkg, decisions, NOW + (APPROVAL_TTL_HOURS - 1) * HOUR), 'approved')
  const late = NOW + (APPROVAL_TTL_HOURS + 1) * HOUR
  assert.equal(approvalState(pkg, decisions, late), 'expired')
  assert.deepEqual(sendGate(pkg, decisions, late).problems.map((item) => item.code), ['APPROVAL_EXPIRED'])
  assert.equal(decide(pkg, decisions, 'sam', 'admissions', 'approve', 'Still right', NOW + 10 * HOUR).code, 'ALREADY_APPROVED', 'a live approval cannot be given twice')
  const renewed = decide(pkg, decisions, 'kim', 'admissions', 'approve', 'Checked again', late)
  assert.equal(renewed.ok, true)
  assert.equal(approvalState(pkg, renewed.decisions, late), 'approved')
})

test('any content, cohort or channel change after approval invalidates earlier approvals', () => {
  const pkg = make({ sectionIds: ['welcome', 'dates'], channels: ['email'], mediaByChannel: { email: ['hero'] } })
  const decisions = decide(pkg, [], 'sam', 'admissions').decisions
  assert.equal(approvalState(pkg, decisions, NOW), 'approved')
  const cases = [
    ['sections', { sectionIds: ['welcome', 'extra'] }],
    ['media', { mediaByChannel: { email: ['other'] } }],
    ['channels', { channels: ['email', 'sms'] }],
    ['cohort', { cohort: cohort({ version: 2, count: 55 }) }],
  ]
  for (const [kind, change] of cases) {
    const revised = revisePackage(pkg, decisions, change, registry(), NOW)
    assert.equal(revised.ok, true, kind)
    assert.deepEqual(revised.changed, [kind], kind)
    assert.equal(revised.package.version, 2, kind)
    assert.equal(revised.invalidatedApprovals, 1, kind)
    assert.notEqual(revised.package.contentHash, pkg.contentHash, kind)
    assert.equal(approvalState(revised.package, decisions, NOW), 'invalidated', `${kind}: the old approval does not carry over`)
    assert.equal(sendGate(revised.package, decisions, NOW).ok, false, kind)
    assert.ok(sendGate(revised.package, decisions, NOW).problems.some((item) => item.code === 'APPROVAL_FOR_OTHER_CONTENT'), kind)
  }
  assert.deepEqual(revisePackage(pkg, decisions, {}, registry(), NOW).problems, [{ code: 'NO_CHANGE' }])
  assert.deepEqual(revisePackage(pkg, decisions, { sectionIds: ['welcome', 'tour'] }, registry(), NOW).changed, ['sections'], 'a revision is checked again: tour is shared with admissions so it is allowed')
  const reg = registry(); reg.sections.tour.sharedWith = []
  assert.deepEqual(revisePackage(pkg, decisions, { sectionIds: ['tour'] }, reg, NOW).problems.map((item) => item.code), ['SECTION_NOT_AUTHORIZED'])
})

test('the audit trail records reviewer, decision, rationale and time for every path, in order', () => {
  const pkg = make({ sectionIds: ['welcome', 'tour'] })
  let decisions = decide(pkg, [], 'lee', 'nursing', 'reject', 'Wrong date', NOW).decisions
  const revised = revisePackage(pkg, decisions, { sectionIds: ['welcome'] }, registry(), NOW + HOUR)
  decisions = decide(revised.package, decisions, 'sam', 'admissions', 'approve', 'Looks right', NOW + 2 * HOUR).decisions
  const trail = auditTrail(revised.package, decisions)
  assert.deepEqual(trail.map((item) => [item.reviewer, item.decision, item.rationale, item.version, item.onCurrentContent]), [
    ['lee', 'reject', 'Wrong date', 1, false],
    ['sam', 'approve', 'Looks right', 2, true],
  ])
  assert.ok(trail.every((item) => /^\d{4}-\d{2}-\d{2}T/.test(item.at)))
  assert.equal(approvalState(revised.package, decisions, NOW + 3 * HOUR), 'approved')
})
