import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APPROVAL_TTL_HOURS, SNAPSHOT_MAX_AGE_HOURS, approvePackage, canUseAsset, canonical, composePackage, isRestricted, mediaProblems,
  reconstructSend, requiredApproverOrgs, sendGate, sha256, verifyPackage,
} from './campaign-package.js'

// Step 8.52.3: governed multi-channel campaign assembly. Fixture data only.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const HOUR = 3_600_000
const orgs = { institution: null, admissions: 'institution', nursing: 'institution', 'nursing-grad': 'nursing' }
const section = (id, ownerOrg, extra = {}) => ({ id, version: 2, ownerOrg, status: 'approved', text: { default: `Text ${id}`, sms: `Short ${id}` }, ...extra })
const image = (id, ownerOrg, extra = {}) => ({ id, version: 1, ownerOrg, status: 'approved', kind: 'image', format: 'jpg', sizeBytes: 400_000, widthPx: 1080, heightPx: 1080, altText: 'Students on the quad', ...extra })
const video = (id, ownerOrg, extra = {}) => ({ id, version: 1, ownerOrg, status: 'approved', kind: 'video', format: 'mp4', sizeBytes: 9_000_000, widthPx: 1080, heightPx: 1920, durationSec: 30, transcriptRef: 'transcript-1', ...extra })
const registry = () => ({
  orgs,
  sections: { welcome: section('welcome', 'institution'), 'nursing-only': section('nursing-only', 'nursing'), 'old': section('old', 'institution', { validUntil: '2026-01-01T00:00:00Z' }), draft: section('draft', 'institution', { status: 'draft' }) },
  media: { hero: image('hero', 'institution'), 'tall-video': video('tall-video', 'institution'), 'no-alt': image('no-alt', 'institution', { altText: '' }), wide: image('wide', 'institution', { widthPx: 4000, heightPx: 1000 }), 'nursing-photo': image('nursing-photo', 'nursing') },
})
const cohort = { id: 'CHRT-0001', version: 3, domain: 'prospect', count: 120, publishedAt: '2026-12-13T10:00:00Z', freshness: { asOf: '2026-12-13T10:00:00Z' } }
const base = (over = {}) => ({ id: 'camp-1', orgId: 'admissions', author: 'riley', cohort, channels: ['email', 'sms'], sectionIds: ['welcome'], mediaByChannel: { email: ['hero'] }, ...over })
const compose = (over, reg = registry()) => composePackage(base(over), reg, NOW)
const codes = (result) => result.problems.map((item) => item.code)

test('the SHA-256 fingerprint is the standard one and canonical text ignores key order', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(sha256('a'.repeat(100)), '2816597888e4a0d3a36b82b83316ab32680eb8f00f8cd3b904d681246d285a0e')
  assert.equal(canonical({ b: 1, a: [2, { d: 4, c: 3 }] }), canonical({ a: [2, { c: 3, d: 4 }], b: 1 }))
})

test('composition needs a published cohort and freezes an immutable snapshot reference', () => {
  assert.deepEqual(codes(compose({ cohort: undefined })), ['COHORT_REQUIRED'])
  assert.ok(codes(compose({ cohort: { id: 'CHRT-9', domain: 'prospect' } })).includes('COHORT_NOT_PUBLISHED'))
  const result = compose()
  assert.equal(result.ok, true)
  const pkg = result.package
  assert.deepEqual({ ...pkg.cohort }, { cohortId: 'CHRT-0001', version: 3, snapshotId: 'CHRT-0001@v3', count: 120, domain: 'prospect', publishedAt: '2026-12-13T10:00:00Z', asOf: '2026-12-13T10:00:00Z' })
  assert.ok(Object.isFrozen(pkg) && Object.isFrozen(pkg.cohort) && Object.isFrozen(pkg.variants.email))
  assert.throws(() => { 'use strict'; pkg.cohort.version = 4 }, TypeError)
  assert.equal(verifyPackage(pkg), true)
  assert.ok(codes(compose({ peopleTypes: ['prospect', 'staff'] })).includes('COHORT_PEOPLE_TYPE_MISMATCH'))
})

test('sections and media assemble into one package with per-channel variants', () => {
  const pkg = compose({ channels: ['email', 'sms', 'instagram'], sectionIds: ['welcome'], mediaByChannel: { email: ['hero'], instagram: ['hero', 'tall-video'] } }).package
  assert.deepEqual(Object.keys(pkg.variants), ['email', 'sms', 'instagram'])
  assert.equal(pkg.variants.sms.body, 'Short welcome')
  assert.equal(pkg.variants.email.body, 'Text welcome')
  assert.deepEqual(pkg.variants.sms.media, [])
  assert.deepEqual(pkg.variants.instagram.media.map((item) => item.id), ['hero', 'tall-video'])
  assert.deepEqual(pkg.sections, [{ id: 'welcome', version: 2, ownerOrg: 'institution' }])
  assert.deepEqual(pkg.media.map((item) => [item.id, item.channel, item.version]), [['hero', 'email', 1], ['hero', 'instagram', 1], ['tall-video', 'instagram', 1]])
  assert.deepEqual(codes(compose({ sectionIds: [] })), ['SECTION_REQUIRED'])
  assert.deepEqual(codes(compose({ sectionIds: ['welcome'], requiredSectionIds: ['welcome', 'consent-footer'] })), ['SECTION_REQUIRED_MISSING'])
  assert.deepEqual(codes(compose({ sectionIds: ['made-up'] })), ['SECTION_UNKNOWN'], 'there is no freeform text path')
})

test('institution assets reach descendants; department assets stay restricted unless shared', () => {
  assert.equal(canUseAsset({ ownerOrg: 'institution' }, 'nursing-grad', orgs), true)
  assert.equal(canUseAsset({ ownerOrg: 'nursing' }, 'nursing-grad', orgs), true, 'a department asset reaches its own sub-organization')
  assert.equal(canUseAsset({ ownerOrg: 'nursing' }, 'admissions', orgs), false)
  assert.equal(canUseAsset({ ownerOrg: 'nursing', sharedWith: ['admissions'] }, 'admissions', orgs), true)
  assert.equal(canUseAsset({ ownerOrg: 'nursing' }, 'unknown-org', orgs), false)
  assert.deepEqual(codes(compose({ sectionIds: ['nursing-only'] })), ['SECTION_NOT_AUTHORIZED'])
  assert.equal(compose({ orgId: 'nursing-grad', sectionIds: ['welcome', 'nursing-only'], mediaByChannel: { email: ['nursing-photo'] } }).ok, true)
})

test('expired, unapproved and unknown sections and media are refused', () => {
  assert.deepEqual(codes(compose({ sectionIds: ['old'] })), ['SECTION_EXPIRED'])
  assert.deepEqual(codes(compose({ sectionIds: ['draft'] })), ['SECTION_NOT_APPROVED'])
  assert.deepEqual(codes(compose({ mediaByChannel: { email: ['ghost'] } })), ['MEDIA_UNKNOWN'])
  const reg = registry(); reg.media.hero.status = 'retired'
  assert.deepEqual(codes(compose({}, reg)), ['MEDIA_NOT_APPROVED'])
})

test('preflight rejects channel-incompatible media and missing accessibility metadata', () => {
  assert.deepEqual(codes(compose({ mediaByChannel: { sms: ['hero'] } })), ['MEDIA_KIND_NOT_ALLOWED'])
  assert.deepEqual(codes(compose({ mediaByChannel: { email: ['no-alt'] } })), ['MEDIA_ALT_TEXT_REQUIRED'])
  assert.deepEqual(codes(compose({ channels: ['instagram'], mediaByChannel: { instagram: ['wide'] } })), ['MEDIA_ASPECT_NOT_ALLOWED'])
  const reg = registry(); reg.media['tall-video'].transcriptRef = ''; reg.media['tall-video'].durationSec = 120
  assert.deepEqual(codes(compose({ channels: ['instagram'], mediaByChannel: { instagram: ['tall-video'] } }, reg)).sort(), ['MEDIA_DURATION_NOT_ALLOWED', 'MEDIA_TRANSCRIPT_REF_REQUIRED'])
  assert.deepEqual(mediaProblems({ kind: 'image', format: 'bmp', sizeBytes: 9_000_000, altText: 'x' }, 'email'), ['MEDIA_FORMAT_NOT_ALLOWED', 'MEDIA_TOO_LARGE'])
  assert.equal(compose({ sectionIds: ['welcome'], channels: ['sms'], mediaByChannel: {} }).ok, true)
  const long = registry(); long.sections.welcome.text.sms = 'x'.repeat(321)
  assert.deepEqual(codes(compose({ channels: ['sms'] }, long)), ['CHANNEL_TEXT_TOO_LONG'])
  assert.deepEqual(codes(compose({ channels: ['fax'] })), ['CHANNEL_INVALID'])
})

test('nothing is half built: one problem gives no package at all', () => {
  const result = compose({ sectionIds: ['welcome', 'draft'], mediaByChannel: { email: ['no-alt'] } })
  assert.equal(result.ok, false)
  assert.equal(result.package, undefined)
  assert.deepEqual(codes(result).sort(), ['MEDIA_ALT_TEXT_REQUIRED', 'SECTION_NOT_APPROVED'])
})

test('approval needs a different person from each required organization, bound to the content', () => {
  const own = compose({ orgId: 'nursing-grad', sectionIds: ['welcome', 'nursing-only'] }).package
  assert.deepEqual(requiredApproverOrgs(own), ['nursing-grad'], 'assets from the author\'s own ancestors were approved where they were made')
  assert.equal(isRestricted(own), false)
  const shared = registry(); shared.sections['nursing-only'].sharedWith = ['admissions']
  const pkg = composePackage(base({ sectionIds: ['welcome', 'nursing-only'] }), shared, NOW).package
  assert.deepEqual(requiredApproverOrgs(pkg), ['admissions', 'nursing'], 'a shared asset from another department needs that department')
  assert.equal(isRestricted(pkg), true)
  assert.equal(isRestricted(compose().package), false)
  assert.equal(isRestricted(compose({ channels: ['instagram'], mediaByChannel: {} }).package), true, 'a public channel is restricted')
  assert.equal(approvePackage(pkg, [], { approver: 'riley', orgId: 'admissions' }, NOW).code, 'SEPARATION_OF_DUTIES', 'the author cannot approve')
  assert.equal(approvePackage(pkg, [], { approver: 'sam', orgId: 'institution' }, NOW).code, 'APPROVER_ORG_NOT_REQUIRED')
  let approvals = []
  approvals = approvePackage(pkg, approvals, { approver: 'lee', orgId: 'nursing' }, NOW).approvals
  assert.equal(approvePackage(pkg, approvals, { approver: 'kim', orgId: 'nursing' }, NOW).code, 'ALREADY_APPROVED')
  assert.deepEqual(sendGate(pkg, approvals, NOW).problems, [{ code: 'APPROVAL_MISSING', orgId: 'admissions' }], 'every required organization must approve')
  approvals = approvePackage(pkg, approvals, { approver: 'sam', orgId: 'admissions' }, NOW).approvals
  assert.deepEqual(sendGate(pkg, approvals, NOW), { ok: true, problems: [] })
})

test('the send gate blocks an expired approval, changed content and a stale cohort snapshot', () => {
  const pkg = compose().package
  const approvals = approvePackage(pkg, [], { approver: 'sam', orgId: 'admissions' }, NOW).approvals
  assert.equal(sendGate(pkg, approvals, NOW).ok, true)
  assert.equal(sendGate(pkg, approvals, NOW + (APPROVAL_TTL_HOURS - 1) * HOUR).ok, true)
  const late = sendGate(pkg, approvals, NOW + (APPROVAL_TTL_HOURS + 1) * HOUR)
  assert.deepEqual(late.problems.map((item) => item.code), ['APPROVAL_EXPIRED'])
  const tampered = { ...pkg, variants: { ...pkg.variants, sms: { ...pkg.variants.sms, body: 'Buy now' } } }
  assert.equal(verifyPackage(tampered), false)
  assert.ok(sendGate(tampered, approvals, NOW).problems.some((item) => item.code === 'PACKAGE_CHANGED'))
  assert.equal(approvePackage(tampered, [], { approver: 'sam', orgId: 'admissions' }, NOW).code, 'PACKAGE_CHANGED')
  const next = compose({ version: 2, sectionIds: ['welcome', 'nursing-only'], orgId: 'nursing' }).package
  assert.notEqual(next.contentHash, pkg.contentHash)
  const stale = sendGate(pkg, approvals, Date.parse('2026-12-13T10:00:00Z') + (SNAPSHOT_MAX_AGE_HOURS + 1) * HOUR)
  assert.ok(stale.problems.some((item) => item.code === 'COHORT_SNAPSHOT_STALE'))
  const other = { ...approvals[0], contentHash: 'f'.repeat(64) }
  assert.deepEqual(sendGate(pkg, [other], NOW).problems.map((item) => item.code), ['APPROVAL_FOR_OTHER_CONTENT'])
})

test('a send can be reconstructed from the package version, asset versions, approvers and cohort snapshot', () => {
  const pkg = compose({ channels: ['email', 'instagram'], mediaByChannel: { email: ['hero'], instagram: ['hero'] } }).package
  const approvals = approvePackage(pkg, [], { approver: 'sam', orgId: 'admissions' }, NOW).approvals
  const trace = reconstructSend(pkg, approvals)
  assert.equal(trace.packageId, 'camp-1'); assert.equal(trace.version, 1); assert.equal(trace.intact, true)
  assert.equal(trace.cohort.snapshotId, 'CHRT-0001@v3')
  assert.deepEqual(trace.sections, [{ id: 'welcome', version: 2, ownerOrg: 'institution' }])
  assert.deepEqual(trace.media.map((item) => [item.id, item.version, item.channel]), [['hero', 1, 'email'], ['hero', 1, 'instagram']])
  assert.deepEqual(trace.approvers.map((item) => [item.approver, item.orgId]), [['sam', 'admissions']])
  assert.equal(trace.contentHash, pkg.contentHash)
})
