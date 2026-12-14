import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.3: the governed package composer on the recruiter's Campaigns route. Fixture sections and media only.
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = () => createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const published = (store) => {
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: 'id, territory, source, stage' })
  return store.publishCohort({ name: 'Intl website cohort' }).cohort
}
const input = (cohort, over = {}) => ({ cohortId: cohort.id, channels: ['email', 'sms'], sectionIds: ['welcome', 'deadlines', 'unsubscribe-notice'], mediaByChannel: { email: ['campus-photo'] }, ...over })
const codes = (store) => store.getState().packageProblems.map((item) => item.code)

test('the composer shows on Campaigns with no free-text field and no package yet', () => {
  const store = host()
  store.navigate('campaigns')
  const out = page(store)
  assert.match(out, /data-package-composer/)
  assert.match(out, /No published cohort yet/)
  assert.match(out, /No packages yet/)
  const composer = out.slice(out.indexOf('data-package-composer'))
  assert.doesNotMatch(composer, /<textarea/, 'text comes from approved sections only')
})

test('a package needs a published cohort, then freezes with its cohort snapshot and fingerprint', () => {
  const store = host()
  store.navigate('campaigns')
  assert.equal(store.composePackage({ channels: ['email'], sectionIds: ['welcome', 'unsubscribe-notice'] }).ok, false)
  assert.deepEqual(codes(store), ['COHORT_REQUIRED'])
  const cohort = published(store)
  const result = store.composePackage(input(cohort))
  assert.equal(result.ok, true)
  assert.equal(result.gate.ok, false, 'a new package cannot be sent until it is approved')
  const [pkg] = store.getState().packages
  assert.equal(pkg.cohort.snapshotId, `${cohort.id}@v${cohort.version}`)
  assert.match(pkg.contentHash, /^[0-9a-f]{64}$/)
  assert.deepEqual(Object.keys(pkg.variants), ['email', 'sms'])
  assert.deepEqual(store.getState().packageProblems, [])
  const out = page(store)
  assert.match(out, /data-package="pkg-/)
  assert.match(out, new RegExp(pkg.contentHash))
  assert.match(out, /Needs approval from Admissions/)
  assert.match(out, /data-gate="blocked"/)
  assert.match(out, /Reconstructable from package version 1, 3 section versions, 1 media versions/)
})

test('the opt-out notice is required, unapproved and expired sections and another department\'s sections are refused', () => {
  const store = host(); const cohort = published(store); store.navigate('campaigns')
  assert.equal(store.composePackage(input(cohort, { sectionIds: ['welcome'] })).ok, false)
  assert.deepEqual(codes(store), ['SECTION_REQUIRED_MISSING'])
  store.composePackage(input(cohort, { sectionIds: ['welcome', 'unsubscribe-notice', 'draft-claim', 'old-offer', 'nursing-tour', 'free-text'] }))
  assert.deepEqual(codes(store).sort(), ['SECTION_EXPIRED', 'SECTION_NOT_APPROVED', 'SECTION_NOT_AUTHORIZED', 'SECTION_UNKNOWN'])
  const out = page(store)
  assert.match(out, /data-package-problems/)
  assert.match(out, /belongs to another department and is not shared with you/)
  assert.equal(store.getState().packages.length, 0, 'nothing is half built')
})

test('preflight names each channel problem and the missing accessibility metadata', () => {
  const store = host(); const cohort = published(store); store.navigate('campaigns')
  store.composePackage(input(cohort, { channels: ['email', 'sms', 'instagram'], mediaByChannel: { email: ['photo-no-alt'], sms: ['campus-photo'], instagram: ['banner-wide', 'tour-video'] } }))
  assert.deepEqual(codes(store).sort(), ['MEDIA_ALT_TEXT_REQUIRED', 'MEDIA_ASPECT_NOT_ALLOWED', 'MEDIA_KIND_NOT_ALLOWED'])
  assert.match(page(store), /Add a description of the picture \(alt text\)/)
  assert.equal(store.composePackage(input(cohort, { channels: ['instagram'], mediaByChannel: { instagram: ['campus-photo', 'tour-video'] } })).ok, true, 'a valid Instagram package is accepted as a dry-run package; nothing is published')
  assert.deepEqual(store.getState().packages[0].media.map((item) => item.channel), ['instagram', 'instagram'])
})

test('only a role with the campaign grant can compose, and a role change clears the problems', () => {
  const store = host(); const cohort = published(store)
  store.composePackage(input(cohort, { sectionIds: [] }))
  assert.ok(store.getState().packageProblems.length > 0)
  assert.equal(store.setRole('enrollment-manager').ok, true)
  assert.deepEqual(store.getState().packageProblems, [])
  const denied = store.composePackage(input(cohort))
  assert.equal(denied.ok, false)
  assert.equal(denied.code, 'POLICY_DENIED')
  assert.equal(store.getState().packages.length, 0)
})
