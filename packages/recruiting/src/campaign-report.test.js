import test from 'node:test'
import assert from 'node:assert/strict'
import { composePackage, decidePackage, revisePackage } from './campaign-package.js'
import { dispatchPackage } from './campaign-dispatch.js'
import { EXPORT_COLUMNS, campaignReport, exportReport, executionOf, reconstructionOf } from './campaign-report.js'

// Step 8.52.7: governance reporting and send reconstruction. Fixture data only.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const HOUR = 3_600_000
const orgs = { institution: null, admissions: 'institution', nursing: 'institution' }
const section = (id, text) => ({ id, version: 3, ownerOrg: 'institution', status: 'approved', text: { default: text, sms: `Short ${id}` } })
const registry = () => ({ orgs, sections: { welcome: section('welcome', 'Welcome to the college'), dates: section('dates', 'Applications close March 1.') }, media: {} })
const cohort = { id: 'CHRT-0001', version: 2, domain: 'prospect', count: 80, publishedAt: '2026-12-13T10:00:00Z', freshness: { asOf: '2026-12-13T10:00:00Z' } }
const make = (over = {}) => composePackage({ id: 'camp-1', orgId: 'admissions', author: 'riley', peopleTypes: ['prospect'], cohort, channels: ['email', 'sms'], sectionIds: ['welcome', 'dates'], mediaByChannel: {}, ...over }, registry(), NOW).package
const decide = (pkg, decisions, decision = 'approve', at = NOW) => decidePackage(pkg, decisions, { reviewer: 'sam', orgId: 'admissions', decision, rationale: decision === 'approve' ? 'Checked' : 'Not ready' }, at).decisions
const world = () => {
  const draft = make({ id: 'a-draft' })
  const review = make({ id: 'b-review', orgId: 'nursing', peopleTypes: ['applicant'], cohort: { ...cohort, id: 'CHRT-0002', domain: 'applicant', count: 30 } })
  const rejected = make({ id: 'c-rejected', channels: ['sms'] })
  const expired = make({ id: 'd-expired' })
  const sent = make({ id: 'e-sent' })
  const failing = make({ id: 'f-failing', channels: ['email'] })
  let decisions = []
  decisions = [...decisions, ...decide(rejected, [], 'reject')]
  decisions = [...decisions, ...decide(expired, [], 'approve', NOW - 80 * HOUR)]
  const sentDecisions = decide(sent, [])
  const failDecisions = decide(failing, [])
  decisions = [...decisions, ...sentDecisions, ...failDecisions]
  const ran = dispatchPackage(sent, sentDecisions, registry(), { now: NOW }).deliveries
  const failed = dispatchPackage(failing, failDecisions, registry(), { now: NOW, adapters: { email: { mode: 'simulated', send: () => { throw new Error('boom') } } } }).deliveries
  return { packages: [failing, sent, expired, rejected, review, draft], decisions, deliveries: [...ran, ...failed], now: NOW }
}

test('every state is distinguished: draft, in review, approved, rejected, expired, dispatched and failed', () => {
  const facts = world()
  const states = Object.fromEntries(campaignReport(facts).rows.map((row) => [row.packageId, row.state]))
  assert.deepEqual(states, { 'a-draft': 'draft', 'b-review': 'draft', 'c-rejected': 'rejected', 'd-expired': 'expired', 'e-sent': 'dispatched', 'f-failing': 'failed' })
  const approved = make({ id: 'g-ok' })
  const more = campaignReport({ ...facts, packages: [...facts.packages, approved], decisions: [...facts.decisions, ...decide(approved, [])] })
  assert.equal(more.rows.find((row) => row.packageId === 'g-ok').state, 'approved')
  assert.equal(more.totals.packages, 7)
})

test('filters combine: channel, owner, people-type, approval and execution', () => {
  const facts = world()
  const ids = (filters) => campaignReport(facts, filters).rows.map((row) => row.packageId)
  assert.deepEqual(ids({ channel: 'sms' }), ['a-draft', 'b-review', 'c-rejected', 'd-expired', 'e-sent'])
  assert.deepEqual(ids({ ownerOrg: 'nursing' }), ['b-review'])
  assert.deepEqual(ids({ peopleType: 'applicant' }), ['b-review'])
  assert.deepEqual(ids({ approval: 'rejected' }), ['c-rejected'])
  assert.deepEqual(ids({ execution: 'dispatched' }), ['e-sent'])
  assert.deepEqual(ids({ execution: 'failed' }), ['f-failing'])
  assert.deepEqual(ids({ channel: 'email', execution: 'dispatched', ownerOrg: 'admissions' }), ['e-sent'])
  assert.deepEqual(ids({ state: 'expired' }), ['d-expired'])
  assert.deepEqual(ids({ channel: 'instagram' }), [])
})

test('totals add up to the filtered rows and do not hide any state', () => {
  const report = campaignReport(world())
  const { totals } = report
  assert.equal(totals.packages, 6)
  assert.equal(Object.values(totals.byState).reduce((a, b) => a + b, 0), 6)
  assert.deepEqual(totals.byChannel, { email: 5, sms: 5 })
  assert.deepEqual(totals.byOrg, { admissions: 5, nursing: 1 })
  assert.deepEqual(totals.byPeopleType, { applicant: 1, prospect: 5 })
  assert.equal(totals.intendedAudience, 80, 'only a dispatched package counts as reaching its cohort')
  assert.equal(campaignReport(world(), { channel: 'email' }).totals.byChannel.sms, 4)
})

test('a failed channel makes the package failed even if another channel went through', () => {
  const pkg = make({ id: 'mix' }); const decisions = decide(pkg, [])
  const { deliveries } = dispatchPackage(pkg, decisions, registry(), { now: NOW, adapters: { email: { mode: 'simulated', send: () => ({ status: 'simulated' }) }, sms: { mode: 'simulated', send: () => { throw new Error('down') } } } })
  assert.equal(executionOf(pkg, deliveries), 'failed')
  assert.equal(executionOf(pkg, []), 'not-run')
})

test('a send is reconstructed from the package, section and media versions, approvers and snapshot, and agrees with itself', () => {
  const facts = world(); const pkg = facts.packages.find((item) => item.id === 'e-sent')
  const replay = reconstructionOf(pkg, facts.decisions, facts.deliveries, NOW)
  assert.equal(replay.consistent, true); assert.deepEqual(replay.findings, [])
  assert.equal(replay.state, 'dispatched')
  assert.equal(replay.contentHash, pkg.contentHash)
  assert.deepEqual(replay.sections.map((item) => [item.id, item.version]), [['welcome', 3], ['dates', 3]])
  assert.equal(replay.cohort.snapshotId, 'CHRT-0001@v2')
  assert.deepEqual(replay.approvers.map((item) => [item.approver, item.orgId]), [['sam', 'admissions']])
  assert.deepEqual(replay.decisions.map((item) => [item.decision, item.rationale, item.onCurrentContent]), [['approve', 'Checked', true]])
  assert.deepEqual(replay.deliveries.map((item) => [item.channel, item.status]), [['email', 'simulated'], ['sms', 'simulated']])
  assert.deepEqual(reconstructionOf(pkg, facts.decisions, facts.deliveries, NOW + HOUR).evidenceHash, replay.evidenceHash, 'the evidence fingerprint does not depend on when it is read')
})

test('the replay names every disagreement between the records', () => {
  const facts = world(); const pkg = facts.packages.find((item) => item.id === 'e-sent')
  const codes = (decisions, deliveries, p = pkg) => reconstructionOf(p, decisions, deliveries, NOW).findings.map((item) => item.code)
  const mine = facts.deliveries.filter((item) => item.packageId === 'e-sent')
  assert.deepEqual(codes(facts.decisions, mine.map((item) => ({ ...item, contentHash: 'other' }))), ['DELIVERY_CONTENT_MISMATCH', 'DELIVERY_CONTENT_MISMATCH'])
  assert.deepEqual(codes(facts.decisions, mine.map((item) => ({ ...item, cohortSnapshotId: 'CHRT-9@v1' }))), ['DELIVERY_SNAPSHOT_MISMATCH', 'DELIVERY_SNAPSHOT_MISMATCH'])
  assert.ok(codes(facts.decisions.filter((item) => item.packageId !== 'e-sent'), mine).includes('DELIVERY_APPROVAL_NOT_RECORDED'))
  assert.ok(codes(facts.decisions, mine.map((item) => ({ ...item, at: new Date(NOW + 100 * HOUR).toISOString() }))).includes('GATE_FAILED_AT_SEND'), 'a send recorded after the approval lapsed did not have a valid gate')
  const tampered = { ...pkg, variants: { ...pkg.variants, sms: { ...pkg.variants.sms, body: 'Buy now' } } }
  assert.ok(codes(facts.decisions, mine, tampered).includes('PACKAGE_CHANGED'))
})

test('a rejected or revised version still reconstructs and keeps the earlier decision visible', () => {
  const pkg = make({ id: 'rev' }); const first = decide(pkg, [])
  const next = revisePackage(pkg, first, { sectionIds: ['welcome'] }, registry(), NOW).package
  const replay = reconstructionOf(next, first, [], NOW)
  assert.equal(replay.state, 'invalidated')
  assert.deepEqual(replay.decisions.map((item) => item.onCurrentContent), [false])
  assert.deepEqual(replay.approvers, [])
})

test('the export keeps the governance evidence, states what was asked for and neutralises formulas', () => {
  const facts = world()
  const report = campaignReport(facts, { channel: 'email' })
  const csv = exportReport(report, 'csv').split('\n')
  assert.match(csv[0], /^# generatedAt=2026-12-14T15:00:00.000Z filters=\{"channel":"email"\}$/)
  assert.equal(csv[1], EXPORT_COLUMNS.join(','))
  for (const column of ['contentHash', 'approvers', 'cohortSnapshotId', 'version', 'deliveries']) assert.ok(csv[1].split(',').includes(column))
  const sent = csv.find((line) => line.startsWith('e-sent,'))
  assert.match(sent, /CHRT-0001@v2/); assert.match(sent, /sam/); assert.match(sent, /email:simulated@/)
  const json = JSON.parse(exportReport(report, 'json'))
  assert.equal(json.rows.length, report.rows.length); assert.deepEqual(json.filters, { channel: 'email' }); assert.equal(json.totals.packages, report.rows.length)
  assert.throws(() => exportReport(report, 'xml'))
  const risky = { ...report, rows: [{ ...report.rows[0], author: '=HYPERLINK("http://x")', packageId: 'a,"b' }] }
  const out = exportReport(risky, 'csv').split('\n')[2]
  assert.match(out, /^"a,""b",/); assert.match(out, /'=HYPERLINK/)
})
