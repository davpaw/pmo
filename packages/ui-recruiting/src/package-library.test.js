import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.6: the package library, clone with provenance and diff, and lineage on the recruiter's Campaigns route.
let current = Date.parse('2026-10-18T14:00:00Z')
const clock = () => new Date(current)
const host = () => { current = Date.parse('2026-10-18T14:00:00Z'); return createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock }) }
// The Campaigns screen shows one pane at a time (step 8.2.40); this reads all three so each assertion still proves its content is on the screen.
const page = (store) => { const keep = store.getState().campaignPane; const all = ['build', 'library', 'report'].map((pane) => { store.campaignPane(pane); return renderAppHtml(store.getState(), store.meta) }).join('\n'); store.campaignPane(keep); return all }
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

test('the library is empty until a package is approved, and a draft never appears', () => {
  const store = host(); const pkg = frozen(store)
  assert.match(page(store), /data-library-empty/)
  store.submitPackage(pkg.id)
  assert.match(page(store), /data-library-empty/, 'in review is not reusable')
  as(store, 'enrollment-manager'); store.decidePackage(pkg.id, { orgId: 'admissions', decision: 'approve', rationale: 'Ready' }); as(store, 'recruiter'); store.navigate('campaigns')
  const out = page(store)
  assert.match(out, new RegExp(`data-library-entry="${pkg.id}" data-library-state="approved"`))
  assert.doesNotMatch(out, /data-library-empty/)
})

test('a package that was run through the channels shows as run, and the filter narrows the list', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg)
  assert.equal(store.dispatchPackage(pkg.id).ok, true)
  const second = frozen(store, { channels: ['sms'], mediaByChannel: {} }); approve(store, second)
  let out = page(store)
  assert.match(out, new RegExp(`data-library-entry="${pkg.id}" data-library-state="sent"`))
  assert.match(out, new RegExp(`data-library-entry="${second.id}" data-library-state="approved"`))
  assert.equal(store.filterLibrary({ channel: 'email' }).ok, true)
  out = page(store)
  assert.match(out, new RegExp(`data-library-entry="${pkg.id}"`))
  assert.doesNotMatch(out, new RegExp(`data-library-entry="${second.id}"`))
  store.filterLibrary({ state: 'approved' })
  out = page(store)
  assert.doesNotMatch(out, new RegExp(`data-library-entry="${pkg.id}"`))
  store.filterLibrary({ query: 'zzz' })
  assert.match(page(store), /data-library-empty/)
})

test('a copy links to its source, shows a field-level diff and needs its own review', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg); store.dispatchPackage(pkg.id)
  const result = store.clonePackage(pkg.id, { channels: ['email'], sectionIds: ['welcome', 'unsubscribe-notice'] })
  assert.equal(result.ok, true)
  assert.equal(result.requiresReapproval, true)
  assert.deepEqual(result.diff.governed, ['channels', 'sections'])
  const [clone] = store.getState().packages
  assert.equal(clone.lineage.sourceId, pkg.id)
  assert.notEqual(clone.id, pkg.id)
  const out = page(store)
  assert.match(out, /data-lineage/)
  assert.match(out, new RegExp(`Cloned from ${pkg.id} v1\\. It needs its own review`))
  assert.match(out, /channels: removed Text message\. sections: removed Application dates\./)
  assert.match(out, new RegExp(`data-lineage-step="${pkg.id}"`))
  assert.match(out, /run through Email and Text message/)
  assert.match(out, new RegExp(`data-package="${clone.id}" data-approval="draft"`))
  assert.equal(store.dispatchPackage(clone.id).ok, false, 'a copy cannot be sent on its source\'s approval')
  assert.ok(store.getState().dispatchProblems.some((item) => item.code === 'APPROVAL_MISSING' || item.code === 'APPROVAL_FOR_OTHER_CONTENT'))
})

test('a copy of a copy shows the whole lineage back to the original send', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg); store.dispatchPackage(pkg.id)
  const first = store.clonePackage(pkg.id, { sectionIds: ['welcome', 'unsubscribe-notice'] }).packageId
  approve(store, store.getState().packages.find((item) => item.id === first))
  const second = store.clonePackage(first, { channels: ['email'] }).packageId
  const out = page(store)
  const card = out.slice(out.indexOf(`data-package="${second}"`))
  const steps = [...card.slice(0, card.indexOf('data-gate')).matchAll(/data-lineage-step="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(steps, [pkg.id, first, second])
})

test('disallowed edits are refused with a reason a person can act on', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg)
  assert.equal(store.clonePackage(pkg.id, { extra: { body: 'Buy now' } }).ok, false)
  assert.match(page(store), /Text cannot be typed into a clone\. Change the sections instead\. \(body\)/)
  assert.equal(store.clonePackage(pkg.id, { extra: { orgId: 'nursing' } }).ok, false)
  assert.match(page(store), /That part of a package cannot be changed in a clone\. \(orgId\)/)
  assert.equal(store.clonePackage(pkg.id, { sectionIds: ['nursing-tour'] }).ok, false)
  assert.match(page(store), /may not use that section/)
  assert.equal(store.clonePackage(pkg.id, { cohortId: 'CHRT-NOPE' }).ok, false)
  assert.equal(store.getState().packages.length, 1, 'nothing was made')
  const draft = frozen(store, { sectionIds: ['welcome', 'unsubscribe-notice'] })
  assert.equal(store.clonePackage(draft.id, {}).ok, false)
  assert.match(page(store), /Only an approved or sent package can be reused\./)
})

test('only a role with the create grant can copy', () => {
  const store = host(); const pkg = frozen(store); approve(store, pkg)
  as(store, 'enrollment-manager')
  assert.equal(store.clonePackage(pkg.id, {}).code, 'POLICY_DENIED')
  assert.equal(store.getState().packages.length, 1)
})
