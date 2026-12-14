import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.5: preflight and a simulated dispatch of approved packages from the recruiter's Campaigns route.
let current = Date.parse('2026-10-18T14:00:00Z')
const clock = () => new Date(current)
const host = () => { current = Date.parse('2026-10-18T14:00:00Z'); return createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock }) }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const frozen = (store) => {
  as(store, 'recruiter')
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
  const cohort = store.publishCohort({ name: 'Intl website cohort' }).cohort
  assert.equal(store.composePackage({ cohortId: cohort.id, channels: ['email', 'sms', 'instagram'], sectionIds: ['welcome', 'deadlines', 'unsubscribe-notice'], mediaByChannel: { email: ['campus-photo'], instagram: ['campus-photo', 'tour-video'] } }).ok, true)
  store.navigate('campaigns')
  return store.getState().packages[0]
}
const approve = (store, pkg) => { as(store, 'enrollment-manager'); assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Ready' }).ok, true); as(store, 'recruiter'); store.navigate('campaigns') }

test('the package card shows the channel checks and offers no send until the package is approved', () => {
  const store = host(); const pkg = frozen(store)
  const out = page(store)
  assert.match(out, /data-preflight="ok"/)
  assert.match(out, /Channel checks pass\./)
  assert.doesNotMatch(out, /data-action="package-dispatch"/)
  const blocked = store.dispatchPackage(pkg.id)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'PACKAGE_DISPATCH_BLOCKED')
  assert.deepEqual(store.getState().dispatchProblems.map((item) => item.code), ['APPROVAL_MISSING'])
  assert.equal(store.getState().deliveries.length, 0)
})

test('an approved package runs through every channel and every outcome is honest about not sending', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id); approve(store, pkg)
  assert.match(page(store), /data-action="package-dispatch"/)
  const result = store.dispatchPackage(pkg.id)
  assert.equal(result.ok, true)
  assert.deepEqual(result.deliveries.map((item) => [item.channel, item.status]), [['email', 'simulated'], ['sms', 'simulated'], ['instagram', 'dry-run']])
  const out = page(store)
  assert.match(out, /data-delivery="email" data-status="simulated"/)
  assert.match(out, /Run in simulation\. Nothing was sent\./)
  assert.match(out, /Checked only\. Not published\. Publishing to Instagram is not switched on yet\./)
  assert.match(out, new RegExp(`version 1, cohort ${pkg.cohort.snapshotId}, approved by`))
  assert.doesNotMatch(out, /data-action="package-dispatch"/, 'a version runs once')
  assert.equal(store.dispatchPackage(pkg.id).code, 'ALREADY_DISPATCHED')
  assert.equal(store.getState().deliveries.length, 3)
})

test('only a role with the send grant can dispatch, and a changed version needs approval again before it can run', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id); approve(store, pkg)
  as(store, 'enrollment-manager')
  assert.equal(store.dispatchPackage(pkg.id).code, 'POLICY_DENIED')
  as(store, 'recruiter')
  assert.equal(store.dispatchPackage(pkg.id).ok, true)
  const revised = store.revisePackage(pkg.id, { sectionIds: ['welcome', 'unsubscribe-notice'] })
  assert.equal(revised.ok, true)
  const next = store.getState().packages[0]
  assert.equal(store.dispatchPackage(next.id).ok, false, 'the old approval does not send the new version')
  assert.ok(store.getState().dispatchProblems.some((item) => item.code === 'APPROVAL_FOR_OTHER_CONTENT'), 'the old approval was for other content')
})

test('an expired approval blocks dispatch', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id); approve(store, pkg)
  current += 73 * 3_600_000
  assert.equal(store.dispatchPackage(pkg.id).ok, false)
  assert.ok(store.getState().dispatchProblems.some((item) => item.code === 'APPROVAL_EXPIRED'))
  assert.equal(store.getState().deliveries.length, 0)
})
