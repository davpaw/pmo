import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.4: submitting, reviewing and re-approving governed packages across the recruiter and the approver roles.
let current = Date.parse('2026-10-18T14:00:00Z')
const clock = () => new Date(current)
const host = () => { current = Date.parse('2026-10-18T14:00:00Z'); return createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock }) }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const as = (store, role) => { assert.equal(store.setRole(role).ok, true); return store }
const frozen = (store, over = {}) => {
  as(store, 'recruiter')
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
  const cohort = store.publishCohort({ name: 'Intl website cohort' }).cohort
  const result = store.composePackage({ cohortId: cohort.id, channels: ['email'], sectionIds: ['welcome', 'unsubscribe-notice'], mediaByChannel: {}, ...over })
  assert.equal(result.ok, true)
  return store.getState().packages[0]
}

test('a new package is not submitted, shows who must review it and why, and then goes to review', () => {
  const store = host(); store.navigate('campaigns')
  const pkg = frozen(store, { channels: ['email', 'instagram'], mediaByChannel: { instagram: ['campus-photo'] } }); store.navigate('campaigns')
  let out = page(store)
  assert.match(out, /data-approval="draft"/)
  assert.match(out, /Someone other than the author must decide\. It goes out on a public channel\./)
  assert.match(out, /data-action="package-submit"/)
  const sent = store.submitPackage(pkg.id)
  assert.equal(sent.ok, true)
  assert.deepEqual({ orgs: sent.route.orgs, independent: sent.route.independentReview }, { orgs: ['admissions'], independent: true })
  out = page(store)
  assert.match(out, /data-approval="in-review"/)
  assert.doesNotMatch(out, /data-action="package-submit"/)
  assert.equal(store.submitPackage(pkg.id).code, 'ALREADY_SUBMITTED')
})

test('an approver sees the package, needs a reason, and an approval opens the gate for that organization', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id)
  as(store, 'enrollment-manager'); store.navigate('inbox')
  let out = page(store)
  assert.match(out, /data-review="pkg-/)
  assert.match(out, /data-form="package-decide"/)
  assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: ' ' }).ok, false)
  assert.equal(store.getState().reviewProblem.code, 'RATIONALE_REQUIRED')
  assert.match(page(store), /Write a reason/)
  const decided = store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Wording and cohort are right' })
  assert.equal(decided.ok, true)
  assert.notEqual(decided.record.reviewer, pkg.author, 'the reviewer is a different person from the author')
  out = page(store)
  assert.match(out, /data-approval="approved"/)
  assert.match(out, /approved version 1: Wording and cohort are right/)
  as(store, 'recruiter'); store.navigate('campaigns')
  assert.match(page(store), /data-gate="open"/)
})

test('a role decides only for its own organizations and only with the review grant', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id)
  assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Own work' }).code, 'POLICY_DENIED', 'the recruiter has no review grant')
  as(store, 'talent-lead')
  assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Not mine' }).code, 'POLICY_DENIED', 'the talent lead does not decide for Admissions')
  store.navigate('inbox')
  assert.match(page(store), /Nothing waiting for you/)
  assert.equal(store.getState().packageDecisions.length, 0)
})

test('a package that uses another department\'s shared section needs that department too', () => {
  const store = host(); const pkg = frozen(store, { sectionIds: ['welcome', 'nursing-scholarship', 'unsubscribe-notice'] }); store.submitPackage(pkg.id)
  as(store, 'enrollment-manager')
  assert.equal(store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Admissions part is right' }).ok, true)
  assert.equal(store.getState().packageDecisions.length, 1)
  store.navigate('inbox'); assert.match(page(store), /data-approval="in-review"/)
  as(store, 'talent-lead'); store.navigate('inbox')
  assert.match(page(store), /data-review="pkg-/)
  assert.equal(store.decidePackage(pkg.id, { orgId: 'nursing', decision: 'reject', rationale: 'The scholarship text is out of date' }).ok, true)
  as(store, 'recruiter'); store.navigate('campaigns')
  const out = page(store)
  assert.match(out, /data-approval="rejected"/)
  assert.match(out, /declined version 1: The scholarship text is out of date/)
  assert.match(out, /Nursing declined it/)
})

test('changing an approved package makes a new version that must be reviewed again, and the old approval is shown as replaced', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id)
  as(store, 'enrollment-manager')
  store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Good' })
  as(store, 'recruiter')
  const revised = store.revisePackage(pkg.id, { sectionIds: ['welcome', 'deadlines', 'unsubscribe-notice'] })
  assert.deepEqual({ ok: revised.ok, changed: revised.changed, invalidated: revised.invalidatedApprovals }, { ok: true, changed: ['sections'], invalidated: 1 })
  const [next] = store.getState().packages
  assert.equal(next.version, 2)
  assert.equal(store.getState().packages.length, 1)
  store.navigate('campaigns')
  let out = page(store)
  assert.match(out, /data-approval="draft"/, 'it must be submitted again')
  store.submitPackage(pkg.id)
  out = page(store)
  assert.match(out, /data-approval="invalidated"/)
  assert.match(out, /approved version 1 \(replaced since\): Good/)
  assert.match(out, /APPROVAL_FOR_OTHER_CONTENT|approved a different version/)
  assert.equal(store.revisePackage(pkg.id, {}).ok, false, 'a change that changes nothing is refused')
})

test('an approval lapses after its window and the package shows it cannot be sent', () => {
  const store = host(); const pkg = frozen(store); store.submitPackage(pkg.id)
  as(store, 'enrollment-manager')
  store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Good' })
  current += 73 * 3_600_000
  as(store, 'recruiter'); store.navigate('campaigns')
  const out = page(store)
  assert.match(out, /Approval expired/)
})
