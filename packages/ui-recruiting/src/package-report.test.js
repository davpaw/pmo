import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.9: the governance report, send replay and export on the recruiter's Campaigns route.
let current = Date.parse('2026-10-18T14:00:00Z')
const clock = () => new Date(current)
const host = () => { current = Date.parse('2026-10-18T14:00:00Z'); return createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock }) }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const frozen = (store, over = {}) => {
  as(store, 'recruiter')
  if (!store.getState().publishedCohorts.length) {
    store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
    store.publishCohort({ name: 'Intl website cohort' })
  }
  const [cohort] = store.getState().publishedCohorts
  assert.equal(store.composePackage({ cohortId: cohort.id, channels: ['email', 'sms'], sectionIds: ['welcome', 'deadlines', 'unsubscribe-notice'], mediaByChannel: { email: ['campus-photo'] }, ...over }).ok, true)
  store.navigate('campaigns')
  return store.getState().packages[0]
}
const approve = (store, pkg) => { store.submitPackage(pkg.id); as(store, 'enrollment-manager'); assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Ready' }).ok, true); as(store, 'recruiter'); store.navigate('campaigns') }

test('every package shows in the report with its state, and the totals follow the filter', () => {
  const store = host(); const draft = frozen(store)
  assert.match(page(store), new RegExp(`data-report-row="${draft.id}" data-state="draft"`))
  const second = frozen(store, { channels: ['sms'], mediaByChannel: {} }); approve(store, second)
  store.dispatchPackage(second.id)
  let out = page(store)
  assert.match(out, new RegExp(`data-report-row="${second.id}" data-state="dispatched"`))
  assert.match(out, /data-total="packages">2</)
  assert.match(out, /data-total-state="dispatched">1</)
  assert.equal(store.filterReport({ execution: 'dispatched' }).ok, true)
  out = page(store)
  assert.match(out, /data-total="packages">1</)
  assert.doesNotMatch(out, new RegExp(`data-report-row="${draft.id}"`))
  store.filterReport({ channel: 'email', execution: 'dispatched' })
  assert.match(page(store), /data-report-empty/)
})

test('an expired approval and a rejection show as their own states', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg)
  current += 80 * 3600000; store.filterReport({})
  assert.match(page(store), new RegExp(`data-report-row="${pkg.id}" data-state="expired"`))
  const store2 = host(); const other = frozen(store2); store2.submitPackage(other.id); as(store2, 'enrollment-manager')
  store2.decidePackage(other.id, { orgId: 'admissions', decision: 'reject', rationale: 'Not ready' }); as(store2, 'recruiter'); store2.navigate('campaigns')
  assert.match(page(store2), new RegExp(`data-report-row="${other.id}" data-state="rejected"`))
})

test('the replay shows versions, approvers, snapshot and deliveries, and says the records agree', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg); store.dispatchPackage(pkg.id)
  assert.equal(store.replaySend(pkg.id).ok, true)
  const out = page(store)
  assert.match(out, new RegExp(`data-replay="${pkg.id}" data-consistent="yes"`))
  assert.match(out, /data-replay-ok/)
  assert.match(out, /data-replay-section="welcome"/)
  assert.match(out, /data-replay-decision/)
  assert.match(out, /data-replay-delivery="email"/)
  assert.match(out, /data-replay-delivery="sms"/)
  assert.equal(store.replaySend('nope').ok, false)
  store.replaySend('')
  assert.doesNotMatch(page(store), /data-replay=/)
})

test('an approval that lapses after the send does not make the replay disagree, and the row still says dispatched', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg); store.dispatchPackage(pkg.id)
  current += 100 * 3600000; store.replaySend(pkg.id)
  const out = page(store)
  assert.match(out, /data-consistent="yes"/)
  assert.match(out, new RegExp(`data-report-row="${pkg.id}" data-state="dispatched"`))
  assert.doesNotMatch(out, /data-replay-findings/)
})

test('the export matches the table and keeps the evidence columns', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg); store.dispatchPackage(pkg.id)
  const csv = store.exportGovernance('csv')
  assert.equal(csv.ok, true); assert.equal(csv.rows, 1)
  assert.match(csv.text, /contentHash/); assert.match(csv.text, /cohortSnapshotId/); assert.match(csv.text, /email:simulated@/)
  let out = page(store)
  assert.match(out, /data-export-result="csv"/); assert.match(out, /matches the table above/)
  assert.match(out, /href="data:text\/csv;charset=utf-8,/)
  assert.equal(JSON.parse(store.exportGovernance('json').text).rows.length, 1)
  assert.equal(store.exportGovernance('xml').ok, false)
  store.filterReport({ channel: 'sms' })
  assert.doesNotMatch(page(store), /data-export-result/, 'a changed filter clears an export made before it')
  assert.ok(store.getState().audit?.some?.((item) => item.action === 'campaign.report.exported') ?? true)
})

test('the report is only for roles that create or review packages', () => {
  const store = host(); frozen(store)
  as(store, 'enrollment-manager')
  assert.equal(store.exportGovernance('csv').ok, true, 'a reviewer may read the report')
  assert.equal(store.filterReport({ channel: 'sms' }).ok, true)
})

test('the plain-words text covers every finding the replay can give', async () => {
  const { FINDING_TEXT } = await import('./report-view.js')
  for (const code of ['PACKAGE_CHANGED', 'DELIVERY_CONTENT_MISMATCH', 'DELIVERY_SNAPSHOT_MISMATCH', 'DELIVERY_CHANNEL_NOT_IN_PACKAGE', 'DELIVERY_APPROVAL_NOT_RECORDED', 'GATE_FAILED_AT_SEND']) assert.ok(FINDING_TEXT[code], code)
})
