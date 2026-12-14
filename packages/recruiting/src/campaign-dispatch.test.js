import test from 'node:test'
import assert from 'node:assert/strict'
import { composePackage, decidePackage, revisePackage } from './campaign-package.js'
import { defaultAdapters, deliveryTrail, dispatchPackage, preflightPackage, preflightPayload, renderPayload } from './campaign-dispatch.js'

// Step 8.52.5: dispatch adapters, preflight and delivery records. Fixture data and simulated adapters only.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const HOUR = 3_600_000
const orgs = { institution: null, admissions: 'institution' }
const section = (id, text) => ({ id, version: 3, ownerOrg: 'institution', status: 'approved', text: { default: text, sms: `Short ${id}` } })
const image = (extra = {}) => ({ id: 'hero', version: 1, ownerOrg: 'institution', status: 'approved', kind: 'image', format: 'jpg', sizeBytes: 400_000, widthPx: 1080, heightPx: 1080, altText: 'Students on the quad', ...extra })
const video = (extra = {}) => ({ id: 'tour', version: 1, ownerOrg: 'institution', status: 'approved', kind: 'video', format: 'mp4', sizeBytes: 9_000_000, widthPx: 1080, heightPx: 1920, durationSec: 30, transcriptRef: 't1', ...extra })
const registry = () => ({ orgs, sections: { welcome: section('welcome', 'Welcome to the college'), dates: section('dates', 'Applications close March 1.') }, media: { hero: image(), tour: video() } })
const cohort = { id: 'CHRT-0001', version: 2, domain: 'prospect', count: 80, publishedAt: '2026-12-13T10:00:00Z', freshness: { asOf: '2026-12-13T10:00:00Z' } }
const make = (over = {}) => composePackage({ id: 'camp-1', orgId: 'admissions', author: 'riley', cohort, channels: ['email', 'sms', 'instagram'], sectionIds: ['welcome', 'dates'], mediaByChannel: { email: ['hero'], instagram: ['hero'] }, ...over }, registry(), NOW).package
const approved = (pkg, now = NOW) => decidePackage(pkg, [], { reviewer: 'sam', orgId: 'admissions', decision: 'approve', rationale: 'Checked' }, now).decisions
const codes = (list) => list.map((item) => item.code)

test('each channel is rendered from the governed sections, not from free text', () => {
  const pkg = make()
  assert.deepEqual(renderPayload(pkg, 'email'), { channel: 'email', subject: 'Welcome to the college', body: 'Applications close March 1.', media: pkg.variants.email.media })
  assert.deepEqual(renderPayload(pkg, 'sms'), { channel: 'sms', body: 'Short welcome Short dates', segments: 1 })
  assert.equal(renderPayload(pkg, 'instagram').caption, 'Welcome to the college Applications close March 1.')
  assert.equal(renderPayload(pkg, 'fax'), null)
})

test('only an approved, current frozen package can be dispatched', () => {
  const pkg = make()
  assert.deepEqual(codes(dispatchPackage(pkg, [], registry(), { now: NOW }).problems), ['APPROVAL_MISSING'])
  const decisions = approved(pkg)
  assert.equal(dispatchPackage(pkg, decisions, registry(), { now: NOW }).ok, true)
  assert.deepEqual(codes(dispatchPackage(pkg, decisions, registry(), { now: NOW + 73 * HOUR }).problems), ['APPROVAL_EXPIRED'])
  const next = revisePackage(pkg, decisions, { sectionIds: ['welcome'] }, registry(), NOW).package
  assert.deepEqual(codes(dispatchPackage(next, decisions, registry(), { now: NOW }).problems), ['APPROVAL_FOR_OTHER_CONTENT'], 'an approval of the old version does not send the new one')
  const rejected = decidePackage(pkg, [], { reviewer: 'sam', orgId: 'admissions', decision: 'reject', rationale: 'No' }, NOW).decisions
  assert.deepEqual(codes(dispatchPackage(pkg, rejected, registry(), { now: NOW }).problems), ['APPROVAL_REJECTED'])
  const tampered = { ...pkg, variants: { ...pkg.variants, sms: { ...pkg.variants.sms, body: 'Buy now' } } }
  assert.ok(codes(dispatchPackage(tampered, decisions, registry(), { now: NOW }).problems).includes('PACKAGE_CHANGED'))
})

test('every channel returns one normalized outcome tied to version, cohort snapshot and the approval chain', () => {
  const pkg = make(); const decisions = approved(pkg)
  const { ok, deliveries } = dispatchPackage(pkg, decisions, registry(), { now: NOW })
  assert.equal(ok, true)
  assert.deepEqual(deliveries.map((item) => [item.channel, item.status]), [['email', 'simulated'], ['sms', 'simulated'], ['instagram', 'dry-run']])
  for (const item of deliveries) {
    assert.equal(item.packageId, 'camp-1'); assert.equal(item.version, 1); assert.equal(item.contentHash, pkg.contentHash)
    assert.equal(item.cohortSnapshotId, 'CHRT-0001@v2')
    assert.deepEqual(item.approvals.map((entry) => [entry.reviewer, entry.orgId, entry.rationale]), [['sam', 'admissions', 'Checked']])
    assert.deepEqual(Object.keys(item).filter((key) => ['status', 'reason', 'retryable', 'providerRef', 'details', 'at'].includes(key)).sort(), ['at', 'details', 'providerRef', 'reason', 'retryable', 'status'])
  }
  const [email, sms, instagram] = deliveries
  assert.match(email.providerRef, /^sim-email-[0-9a-f]{12}$/)
  assert.equal(email.details.intended, 80)
  assert.equal(sms.mode, 'simulated')
  assert.deepEqual({ reason: instagram.reason, mode: instagram.mode }, { reason: 'LIVE_PUBLISH_UNAVAILABLE', mode: 'dry-run' }, 'Instagram says explicitly why it did not publish')
  assert.equal(deliveries.some((item) => item.status === 'sent'), false, 'nothing in this step claims to have really sent')
  assert.deepEqual(deliveryTrail(deliveries)[2], { channel: 'instagram', status: 'dry-run', reason: 'LIVE_PUBLISH_UNAVAILABLE', packageId: 'camp-1', version: 1, cohortSnapshotId: 'CHRT-0001@v2', approvers: ['sam'], at: '2026-12-14T15:00:00.000Z', retryable: false })
  assert.deepEqual(dispatchPackage(pkg, decisions, registry(), { now: NOW }).deliveries, deliveries, 'the same package gives the same record')
})

test('preflight rejects media that no longer meets the channel and media that changed after freeze', () => {
  const pkg = make()
  assert.equal(preflightPackage(pkg, registry()).ok, true)
  const cases = [
    ['format', { format: 'bmp' }, 'MEDIA_FORMAT_NOT_ALLOWED'],
    ['size', { sizeBytes: 9_000_000 }, 'MEDIA_TOO_LARGE'],
    ['alt text', { altText: '' }, 'MEDIA_ALT_TEXT_REQUIRED'],
    ['version', { version: 2 }, 'MEDIA_VERSION_CHANGED'],
    ['approval', { status: 'retired' }, 'MEDIA_NOT_APPROVED'],
  ]
  for (const [label, change, code] of cases) {
    const reg = registry(); reg.media.hero = image(change)
    assert.ok(codes(preflightPayload(pkg, 'email', reg)).includes(code), label)
  }
  const reg = registry(); reg.media.hero = image({ widthPx: 4000, heightPx: 1000 })
  assert.deepEqual(codes(preflightPayload(pkg, 'instagram', reg)), ['MEDIA_ASPECT_NOT_ALLOWED'])
  const missing = registry(); delete missing.media.hero
  assert.deepEqual(codes(preflightPayload(pkg, 'email', missing)), ['MEDIA_UNKNOWN'])
  const video = make({ channels: ['instagram'], mediaByChannel: { instagram: ['tour'] } })
  const bad = registry(); bad.media.tour = { ...registry().media.tour, durationSec: 200, transcriptRef: '' }
  assert.deepEqual(codes(preflightPayload(video, 'instagram', bad)).sort(), ['MEDIA_DURATION_NOT_ALLOWED', 'MEDIA_TRANSCRIPT_REF_REQUIRED'])
})

test('channel payload rules: Instagram needs media, hashtag limits, and the unknown channel is refused', () => {
  const noMedia = make({ channels: ['instagram'], mediaByChannel: {} })
  assert.deepEqual(codes(preflightPayload(noMedia, 'instagram', registry())), ['INSTAGRAM_MEDIA_REQUIRED'])
  const reg = registry(); reg.sections.welcome.text.default = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ')
  const hashtags = composePackage({ id: 'c2', orgId: 'admissions', author: 'riley', cohort, channels: ['instagram'], sectionIds: ['welcome'], mediaByChannel: { instagram: ['hero'] } }, reg, NOW).package
  assert.deepEqual(codes(preflightPayload(hashtags, 'instagram', reg)), ['INSTAGRAM_TOO_MANY_HASHTAGS'])
  assert.deepEqual(codes(preflightPayload(noMedia, 'fax', registry())), ['CHANNEL_UNKNOWN'])
  assert.deepEqual(codes(preflightPayload(noMedia, 'email', registry())), ['CHANNEL_NOT_IN_PACKAGE'])
})

test('a channel that fails preflight is refused while the others still go; a throwing adapter is a retryable failure', () => {
  const pkg = make(); const decisions = approved(pkg)
  const reg = registry(); reg.media.hero = image({ altText: '' })
  const { deliveries } = dispatchPackage(pkg, decisions, reg, { now: NOW })
  assert.deepEqual(deliveries.map((item) => [item.channel, item.status]), [['email', 'refused'], ['sms', 'simulated'], ['instagram', 'refused']])
  assert.equal(deliveries[0].reason, 'PREFLIGHT_FAILED')
  assert.deepEqual(codes(deliveries[0].details.problems), ['MEDIA_ALT_TEXT_REQUIRED'])
  const adapters = { ...defaultAdapters(), email: { channel: 'email', mode: 'live', send: () => { throw new Error('provider timed out') } }, sms: { channel: 'sms', mode: 'live', send: () => ({ status: 'queued' }) } }
  const run = dispatchPackage(pkg, decisions, registry(), { now: NOW, adapters }).deliveries
  assert.deepEqual(run.map((item) => [item.status, item.reason, item.retryable]), [['failed', 'ADAPTER_ERROR', true], ['failed', 'ADAPTER_RESULT_INVALID', false], ['dry-run', 'LIVE_PUBLISH_UNAVAILABLE', false]])
  assert.equal(run[0].details.message, 'provider timed out')
  const none = dispatchPackage(pkg, decisions, registry(), { now: NOW, adapters: { email: defaultAdapters().email } }).deliveries
  assert.deepEqual(none.map((item) => [item.status, item.reason]), [['simulated', null], ['refused', 'NO_ADAPTER'], ['refused', 'NO_ADAPTER']])
})

test('an SMS longer than the channel allows is refused before an adapter sees it', () => {
  const reg = registry(); reg.sections.welcome.text.sms = 'x'.repeat(330)
  const composed = composePackage({ id: 'c3', orgId: 'admissions', author: 'riley', cohort, channels: ['sms'], sectionIds: ['welcome'], mediaByChannel: {} }, reg, NOW)
  assert.deepEqual(composed.problems.map((item) => item.code), ['CHANNEL_TEXT_TOO_LONG'], 'composition already refuses it')
  const long = make({ channels: ['sms'], mediaByChannel: {} })
  const forged = { ...long, variants: { sms: { ...long.variants.sms, body: 'y'.repeat(330) } } }
  assert.ok(preflightPayload(forged, 'sms', registry()).some((item) => item.code === 'PAYLOAD_TOO_LONG'))
  assert.equal(renderPayload(forged, 'sms').segments, 3)
})
