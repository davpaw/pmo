import test from 'node:test'
import assert from 'node:assert/strict'
import { approvalState, composePackage, decidePackage, verifyPackage } from './campaign-package.js'
import { dispatchPackage } from './campaign-dispatch.js'
import { CLONE_EDITABLE, clonePackage, diffPackages, libraryStateOf, lineageOf, searchLibrary } from './campaign-library.js'

// Step 8.52.6: the reusable package library, clone with provenance and field-level diff, and lineage. Fixture data only.
const NOW = Date.parse('2026-12-14T15:00:00Z')
const HOUR = 3_600_000
const orgs = { institution: null, admissions: 'institution', nursing: 'institution' }
const section = (id, ownerOrg = 'institution', extra = {}) => ({ id, version: 1, ownerOrg, status: 'approved', text: { default: `Text ${id}`, sms: `Short ${id}` }, ...extra })
const image = (id) => ({ id, version: 1, ownerOrg: 'institution', status: 'approved', kind: 'image', format: 'jpg', sizeBytes: 1000, widthPx: 1080, heightPx: 1080, altText: 'A picture' })
const registry = () => ({ orgs, sections: { welcome: section('welcome'), dates: section('dates', 'admissions'), extra: section('extra'), tour: section('tour', 'nursing', { sharedWith: ['admissions'] }) }, media: { hero: image('hero'), other: image('other') } })
const cohort = (over = {}) => ({ id: 'CHRT-0001', version: 1, domain: 'prospect', count: 50, publishedAt: '2026-12-13T10:00:00Z', freshness: { asOf: '2026-12-13T10:00:00Z' }, ...over })
const make = (over = {}, now = NOW) => composePackage({ id: 'camp-1', orgId: 'admissions', author: 'riley', cohort: cohort(), channels: ['email', 'sms'], sectionIds: ['welcome', 'dates'], mediaByChannel: { email: ['hero'] }, ...over }, registry(), now).package
const approve = (pkg, decisions = [], now = NOW) => decidePackage(pkg, decisions, { reviewer: 'sam', orgId: 'admissions', decision: 'approve', rationale: 'Checked' }, now).decisions
const codes = (result) => (result.problems ?? []).map((item) => item.code + (item.field ? `:${item.field}` : ''))

test('only approved or sent packages are reusable', () => {
  const pkg = make()
  assert.equal(libraryStateOf(pkg, { decisions: [], deliveries: [] }, NOW), null, 'a draft is not reusable')
  const decisions = approve(pkg)
  assert.equal(libraryStateOf(pkg, { decisions }, NOW), 'approved')
  assert.equal(libraryStateOf(pkg, { decisions }, NOW + 73 * HOUR), null, 'an expired approval that was never used is not reusable')
  const { deliveries } = dispatchPackage(pkg, decisions, registry(), { now: NOW })
  assert.equal(libraryStateOf(pkg, { decisions, deliveries }, NOW + 73 * HOUR), 'sent', 'a package that was sent stays reusable')
  const rejected = decidePackage(pkg, [], { reviewer: 'sam', orgId: 'admissions', decision: 'reject', rationale: 'No' }, NOW).decisions
  assert.equal(libraryStateOf(pkg, { decisions: rejected }, NOW), null)
})

test('the library filters by channel, owner scope, people type and state, newest first', () => {
  const a = make({ id: 'a', channels: ['email'], mediaByChannel: {} }, NOW)
  const b = make({ id: 'b', channels: ['sms'], sectionIds: ['welcome', 'tour'], mediaByChannel: {} }, NOW + HOUR)
  const c = make({ id: 'c', orgId: 'nursing', sectionIds: ['welcome'], channels: ['email'], mediaByChannel: {}, cohort: cohort({ domain: 'staff' }) }, NOW + 2 * HOUR)
  const draft = make({ id: 'd' }, NOW + 3 * HOUR)
  let decisions = [...approve(a), ...approve(b, [], NOW + HOUR)]
  decisions = [...decisions, ...decidePackage(b, [], { reviewer: 'lee', orgId: 'nursing', decision: 'approve', rationale: 'Mine too' }, NOW + HOUR).decisions]
  decisions = [...decisions, ...decidePackage(c, [], { reviewer: 'lee', orgId: 'nursing', decision: 'approve', rationale: 'Fine' }, NOW + 2 * HOUR).decisions]
  const { deliveries } = dispatchPackage(a, decisions, registry(), { now: NOW })
  const evidence = { decisions, deliveries }
  const all = [a, b, c, draft]
  const ids = (filters) => searchLibrary(all, evidence, filters, NOW + 4 * HOUR).map((item) => item.id)
  assert.deepEqual(ids({}), ['c', 'b', 'a'], 'the draft does not appear; newest first')
  assert.deepEqual(ids({ channel: 'sms' }), ['b'])
  assert.deepEqual(ids({ ownerOrg: 'nursing' }), ['c', 'b'], 'a package that uses nursing content counts for nursing')
  assert.deepEqual(ids({ ownerOrg: 'admissions' }), ['b', 'a'])
  assert.deepEqual(ids({ peopleType: 'staff' }), ['c'])
  assert.deepEqual(ids({ state: 'sent' }), ['a'])
  assert.deepEqual(ids({ state: 'approved' }), ['c', 'b'])
  assert.deepEqual(ids({ query: 'B' }), ['b'])
  assert.deepEqual(ids({ channel: 'instagram' }), [])
  const entry = searchLibrary(all, evidence, { state: 'sent' }, NOW + 4 * HOUR)[0]
  assert.deepEqual({ id: entry.id, version: entry.version, state: entry.state, snapshot: entry.cohortSnapshotId }, { id: 'a', version: 1, state: 'sent', snapshot: 'CHRT-0001@v1' })
})

test('only the newest version of an id is listed', () => {
  const v1 = make({ id: 'x' }); const v2 = make({ id: 'x', version: 2, sectionIds: ['welcome'] }, NOW + HOUR)
  const decisions = [...approve(v1), ...approve(v2, [], NOW + HOUR)]
  assert.deepEqual(searchLibrary([v1, v2], { decisions }, {}, NOW + 2 * HOUR).map((item) => [item.id, item.version]), [['x', 2]])
})

test('a clone is a new draft with the source linked and an explicit field-level diff', () => {
  const source = make({ channels: ['email', 'sms'], sectionIds: ['welcome', 'dates'], mediaByChannel: { email: ['hero'] } })
  const evidence = { decisions: approve(source) }
  const result = clonePackage(source, evidence, { sectionIds: ['welcome', 'extra'], channels: ['email'], cohort: cohort({ version: 2, count: 60 }) }, registry(), { id: 'camp-2', author: 'jo', now: NOW })
  assert.equal(result.ok, true)
  const clone = result.package
  assert.deepEqual({ id: clone.id, version: clone.version, author: clone.author, lineage: { ...clone.lineage } }, { id: 'camp-2', version: 1, author: 'jo', lineage: { sourceId: 'camp-1', sourceVersion: 1, sourceHash: source.contentHash } })
  assert.equal(verifyPackage(clone), true)
  assert.notEqual(clone.contentHash, source.contentHash)
  assert.deepEqual(clone.media.map((item) => [item.id, item.channel]), [['hero', 'email']], 'media carries over for a channel that stays')
  assert.deepEqual(result.diff.fields.sections, { added: ['extra'], removed: ['dates'], changed: [] })
  assert.deepEqual(result.diff.fields.channels, { added: [], removed: ['sms'], changed: [] })
  assert.deepEqual(result.diff.fields.cohort.changed, ['CHRT-0001@v1 to CHRT-0001@v2'])
  assert.deepEqual(result.diff.fields.media, { added: [], removed: [], changed: [] })
  assert.deepEqual(result.diff.governed, ['channels', 'sections', 'cohort'])
  assert.equal(result.diff.identical, false)
  assert.deepEqual({ reapproval: result.requiresReapproval, why: result.reapprovalReason }, { reapproval: true, why: 'GOVERNED_FIELDS_CHANGED' })
  assert.equal(approvalState(clone, [], NOW), 'draft')
  assert.notEqual(approvalState(clone, evidence.decisions, NOW), 'approved', 'a clone never inherits an approval')
})

test('even an unchanged clone needs its own review, and it still shows an empty diff', () => {
  const source = make()
  const result = clonePackage(source, { decisions: approve(source) }, {}, registry(), { id: 'camp-3', author: 'jo', now: NOW })
  assert.equal(result.ok, true)
  assert.equal(result.diff.identical, true)
  assert.deepEqual(result.diff.governed, [])
  assert.deepEqual({ reapproval: result.requiresReapproval, why: result.reapprovalReason }, { reapproval: true, why: 'NEW_PACKAGE' })
  assert.deepEqual(decidePackage(result.package, approve(source), { reviewer: 'lee', orgId: 'admissions', decision: 'approve', rationale: 'x' }, NOW).decisions.filter((item) => item.packageId === 'camp-3').length, 1, 'the source approval never counts for the clone')
})

test('disallowed edits are refused with actionable reasons', () => {
  const source = make(); const evidence = { decisions: approve(source) }
  const clone = (edits, options = {}) => clonePackage(source, evidence, edits, registry(), { id: 'camp-9', author: 'jo', now: NOW, ...options })
  assert.deepEqual(codes(clone({ body: 'Buy now' })), ['CLONE_FREEFORM_TEXT_NOT_ALLOWED:body'])
  assert.deepEqual(codes(clone({ subject: 'Hi', orgId: 'nursing' })), ['CLONE_FREEFORM_TEXT_NOT_ALLOWED:subject', 'CLONE_FIELD_NOT_EDITABLE:orgId'])
  assert.deepEqual(codes(clone({ contentHash: 'x' })), ['CLONE_FIELD_NOT_EDITABLE:contentHash'])
  assert.deepEqual(codes(clone({}, { id: 'camp-1' })), ['CLONE_NEEDS_NEW_ID'])
  assert.deepEqual(codes(clone({ sectionIds: ['made-up'] })), ['SECTION_UNKNOWN'], 'text still comes only from sections')
  assert.deepEqual(codes(clone({ channels: ['fax'] })), ['CHANNEL_INVALID'])
  assert.deepEqual(codes(clone({ mediaByChannel: { email: ['other'], sms: ['hero'] } })), ['MEDIA_KIND_NOT_ALLOWED'])
  const draft = make({ id: 'draft' })
  assert.deepEqual(codes(clonePackage(draft, { decisions: [] }, {}, registry(), { id: 'c', author: 'jo', now: NOW })), ['CLONE_SOURCE_NOT_REUSABLE'])
  const reg = registry(); reg.sections.dates.validUntil = '2026-12-14T00:00:00Z'
  assert.deepEqual(codes(clonePackage(source, evidence, {}, reg, { id: 'c', author: 'jo', now: NOW })), ['SECTION_EXPIRED'], 'a section that has expired since is refused with its own reason')
  assert.deepEqual(CLONE_EDITABLE, ['channels', 'sectionIds', 'mediaByChannel', 'cohort', 'peopleTypes'])
})

test('a clone cannot use content its organization may not use', () => {
  const source = make({ orgId: 'nursing', sectionIds: ['welcome', 'tour'], channels: ['email'], mediaByChannel: {} })
  const evidence = { decisions: decidePackage(source, [], { reviewer: 'lee', orgId: 'nursing', decision: 'approve', rationale: 'Ok' }, NOW).decisions }
  assert.deepEqual(codes(clonePackage(source, evidence, {}, registry(), { id: 'c', author: 'jo', orgId: 'admissions', now: NOW })), [], 'tour is shared with admissions')
  const reg = registry(); reg.sections.tour.sharedWith = []
  assert.deepEqual(codes(clonePackage(source, evidence, {}, reg, { id: 'c', author: 'jo', orgId: 'admissions', now: NOW })), ['SECTION_NOT_AUTHORIZED'])
})

test('lineage runs from the original source to the cloned send, with send evidence at each step', () => {
  const source = make()
  let decisions = approve(source)
  const sent = dispatchPackage(source, decisions, registry(), { now: NOW })
  const first = clonePackage(source, { decisions, deliveries: sent.deliveries }, { sectionIds: ['welcome'] }, registry(), { id: 'camp-2', author: 'jo', now: NOW + HOUR }).package
  decisions = [...decisions, ...decidePackage(first, [], { reviewer: 'kim', orgId: 'admissions', decision: 'approve', rationale: 'Good' }, NOW + HOUR).decisions]
  const second = clonePackage(first, { decisions }, { channels: ['email'] }, registry(), { id: 'camp-3', author: 'jo', now: NOW + 2 * HOUR }).package
  decisions = [...decisions, ...decidePackage(second, [], { reviewer: 'kim', orgId: 'admissions', decision: 'approve', rationale: 'Good' }, NOW + 2 * HOUR).decisions]
  const send2 = dispatchPackage(second, decisions, registry(), { now: NOW + 2 * HOUR })
  const deliveries = [...sent.deliveries, ...send2.deliveries]
  const chain = lineageOf(second, [source, first, second], deliveries)
  assert.deepEqual(chain.map((item) => [item.id, item.sent]), [['camp-1', true], ['camp-2', false], ['camp-3', true]])
  assert.deepEqual(chain[0].deliveries.map((item) => item.channel), ['email', 'sms'])
  assert.equal(chain[2].contentHash, second.contentHash)
  assert.deepEqual(lineageOf(source, [source], deliveries).map((item) => item.id), ['camp-1'])
  const orphan = lineageOf(second, [first, second], deliveries)
  assert.deepEqual(orphan.map((item) => [item.id, item.missing ?? false]), [['camp-1', true], ['camp-2', false], ['camp-3', false]], 'a source that is gone ends the chain with a marker')
})

test('diffPackages reports a changed version of the same section', () => {
  const source = make()
  const reg = registry(); reg.sections.welcome.version = 2
  const clone = composePackage({ id: 'v', orgId: 'admissions', author: 'jo', cohort: cohort(), channels: ['email', 'sms'], sectionIds: ['welcome', 'dates'], mediaByChannel: { email: ['hero'] } }, reg, NOW).package
  const diff = diffPackages(source, clone)
  assert.deepEqual(diff.fields.sections, { added: [], removed: [], changed: ['welcome'] })
  assert.deepEqual(diff.governed, ['sections'])
})
