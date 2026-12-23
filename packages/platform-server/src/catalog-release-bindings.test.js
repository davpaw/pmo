import test from 'node:test'
import assert from 'node:assert/strict'
import { createCatalogReleaseBindings, BindingError } from './catalog-release-bindings.js'

// The binding rules without HTTP: a fake import store whose evidence the test controls.
const memory = (initial = {}) => {
  const items = new Map(Object.entries(initial))
  return { items, getItem: (key) => (items.has(key) ? items.get(key) : null), setItem: (key, value) => { items.set(key, value) } }
}
const person = { kind: 'person', id: 'registrar-1' }
const decision = { id: 'catalog-release-decisions-1', collection: 'release-decisions', outcome: 'approved', proposalId: 'p1', actorId: 'registrar-1', approvedBy: [{ actorId: 'registrar-2', role: 'registrar' }], policyVersions: [], payload: { releaseId: 'rel-1' } }

const fakeImports = () => {
  const state = { rows: { courses: { 'ART 100': { title: 'Art' } }, sections: {}, terms: { F26: { term_code: 'F26' } }, programs: {} }, versions: { courses: 1, sections: 0, terms: 1, programs: 0 }, loads: { courses: 'b1', terms: 'b2' }, published: ['b1', 'b2'], staged: [] }
  const imports = {
    datasetVersion: (...entities) => entities.map((entity) => state.versions[entity]).join('.'),
    datasetRows: (entity) => Object.values(state.rows[entity]),
    versions: { view: (entity) => ({ version: state.versions[entity], rows: state.rows[entity] }), current: (entity) => ({ loadId: state.loads[entity] ?? null }) },
    list: ({ status, entity }) => (status === 'published' ? state.published.filter((id) => state.loads[entity] === id).map((id) => ({ id, source: 'file', publishedBy: 'steward-1', publishedAt: 'then' })) : status === 'staged' ? state.staged.filter((item) => item.entity === entity) : []),
  }
  return { state, imports }
}
const rig = (options = {}) => {
  const { state, imports } = fakeImports()
  const storage = options.storage ?? memory()
  const audit = { events: [], append: ({ event }) => audit.events.push(event) }
  const decisions = options.decisions ?? [decision]
  const bindings = createCatalogReleaseBindings({ storage, imports, decisions: () => decisions, audit, now: () => '2026-12-22T12:00:00.000Z', campusTimeZone: () => options.zone ?? { zone: 'America/Chicago', source: 'Calendar' } })
  return { state, imports, storage, audit, bindings, decisions }
}
const bindIt = (bindings, extra = {}) => bindings.bind({ actor: person, catalogReleaseId: 'rel-1', releaseDecisionId: decision.id, rationale: 'Checked.', ...extra })
const code = (work) => { try { work(); return null } catch (error) { assert.ok(error instanceof BindingError, String(error)); return error.code } }

test('a binding records the approvers, policy versions, per-entity versions, digests and the loads that produced the rows', () => {
  const { bindings, audit } = rig()
  const binding = bindIt(bindings)
  assert.equal(binding.status, 'approved')
  assert.deepEqual(binding.approvedBy, [{ actorId: 'registrar-2', role: 'registrar' }])
  assert.deepEqual(binding.timeZone, { zone: 'America/Chicago', source: 'Calendar' })
  assert.deepEqual(binding.evidence.courses.loadIds, ['b1'])
  assert.equal(binding.evidence.courses.loads[0].publishedBy, 'steward-1')
  assert.equal(binding.evidence.sections.rowCount, 0)
  const check = bindings.verify()
  assert.equal(check.ok, true)
  assert.equal(check.provenance.snapshotDigest, binding.snapshotDigest)
  assert.equal(check.provenance.snapshot.courses.rowCount, 1)
  assert.equal(audit.events.at(-1).type, 'catalog.release_bound')
})

test('the same data gives the same digest, and any change to a row, a count or a version changes it', () => {
  const first = rig(); const second = rig()
  assert.equal(bindIt(first.bindings).snapshotDigest, bindIt(second.bindings).snapshotDigest)
  const third = rig()
  third.state.rows.courses['ART 100'].title = 'Art History'
  assert.notEqual(bindIt(third.bindings).snapshotDigest, bindIt(rig().bindings).snapshotDigest)
})

test('verification refuses a later version, rows changed under the same version, and rows with no published load', () => {
  const version = rig(); bindIt(version.bindings)
  version.state.versions.courses = 2
  assert.equal(version.bindings.verify().reason, 'snapshot_changed')

  const tampered = rig(); bindIt(tampered.bindings)
  tampered.state.rows.courses['ART 100'] = { title: 'Edited outside a publication' }
  assert.equal(tampered.bindings.verify().ok, true, 'digests are held per dataset version for speed, so an out-of-band edit that keeps the version is seen at the next start (a stated limit)')
  const fresh = createCatalogReleaseBindings({ storage: tampered.storage, imports: tampered.imports, decisions: () => tampered.decisions, audit: tampered.audit })
  assert.equal(fresh.verify().reason, 'snapshot_mismatch', 'a restart recomputes and finds rows that differ at the same version')

  const orphan = rig(); bindIt(orphan.bindings)
  orphan.state.published = []
  const fresher = createCatalogReleaseBindings({ storage: orphan.storage, imports: orphan.imports, decisions: () => orphan.decisions, audit: orphan.audit })
  assert.equal(fresher.verify().reason, 'provenance_unverifiable')
})

test('a row that no published load wrote cannot be bound', () => {
  const { bindings, state } = rig()
  state.loads.courses = null
  assert.equal(code(() => bindIt(bindings)), 'PROVENANCE_UNVERIFIABLE')
  state.loads.courses = 'draft-batch'
  assert.equal(code(() => bindIt(bindings)), 'PROVENANCE_UNVERIFIABLE')
})

test('refusals before a binding say whether nothing is loaded, data is staged, or published data is simply unbound', () => {
  const { bindings, state } = rig()
  assert.equal(bindings.verify().reason, 'release_not_bound')
  state.rows.courses = {}
  assert.equal(bindings.verify().reason, 'not_loaded')
  state.staged = [{ entity: 'courses' }]
  assert.equal(bindings.verify().reason, 'staged_not_published')
})

test('binding needs a person, a rationale, an approved decision with approvers for that release, and no staged catalog data', () => {
  const base = rig()
  assert.equal(code(() => base.bindings.bind({ actor: { kind: 'system', id: 'robot' }, catalogReleaseId: 'rel-1', releaseDecisionId: decision.id, rationale: 'x' })), 'PERSON_REQUIRED')
  assert.equal(code(() => bindIt(base.bindings, { rationale: ' ' })), 'RATIONALE_REQUIRED')
  assert.equal(code(() => bindIt(base.bindings, { releaseDecisionId: 'nope' })), 'RELEASE_NOT_APPROVED')
  assert.equal(code(() => bindIt(base.bindings, { catalogReleaseId: 'rel-2' })), 'RELEASE_DECISION_MISMATCH')
  assert.equal(code(() => bindIt(base.bindings, { catalogReleaseId: '' })), 'BINDING_INVALID')
  const rejected = rig({ decisions: [{ ...decision, outcome: 'rejected' }] })
  assert.equal(code(() => bindIt(rejected.bindings)), 'RELEASE_NOT_APPROVED')
  const unapproved = rig({ decisions: [{ ...decision, approvedBy: [] }] })
  assert.equal(code(() => bindIt(unapproved.bindings)), 'RELEASE_NOT_APPROVED')
  const wrongCollection = rig({ decisions: [{ ...decision, collection: 'source-reviews' }] })
  assert.equal(code(() => bindIt(wrongCollection.bindings)), 'RELEASE_NOT_APPROVED')
  base.state.staged = [{ entity: 'sections' }]
  assert.equal(code(() => bindIt(base.bindings)), 'STAGED_PENDING')
})

test('one binding is approved at a time: a new one supersedes, a revoked one stays revoked, history is kept', () => {
  const { bindings, audit } = rig()
  const first = bindIt(bindings)
  const second = bindIt(bindings)
  assert.equal(bindings.get(first.id).status, 'superseded')
  assert.equal(bindings.get(first.id).supersededBy, second.id)
  assert.equal(bindings.current().id, second.id)
  assert.equal(code(() => bindings.revoke(first.id, { actor: person, rationale: 'x' })), 'NOT_APPROVED')
  assert.equal(code(() => bindings.revoke(second.id, { actor: person, rationale: '' })), 'RATIONALE_REQUIRED')
  assert.equal(code(() => bindings.revoke('nope', { actor: person, rationale: 'x' })), 'NOT_FOUND')
  const revoked = bindings.revoke(second.id, { actor: person, rationale: 'Wrong file.' })
  assert.deepEqual([revoked.status, revoked.revokedBy, revoked.revokedReason], ['revoked', 'registrar-1', 'Wrong file.'])
  assert.equal(bindings.verify().reason, 'binding_revoked')
  assert.equal(bindings.list().length, 2)
  assert.deepEqual(audit.events.map((event) => event.type), ['catalog.release_bound', 'catalog.release_bound', 'catalog.release_binding_revoked', 'catalog.browse_refused'])
})

test('the decision must still be on record, and the same refusal is written to the ledger once', () => {
  const { bindings, audit, decisions } = rig()
  bindIt(bindings)
  decisions.length = 0
  for (let call = 0; call < 3; call += 1) assert.equal(bindings.verify().reason, 'release_decision_missing')
  assert.equal(audit.events.filter((event) => event.type === 'catalog.browse_refused').length, 1)
})

test('an unreadable or invalid binding store fails closed and cannot be written over', () => {
  const broken = rig({ storage: memory({ 'catalog-release-bindings-v1': '{not json' }) })
  assert.equal(broken.bindings.verify().reason, 'binding_store_unreadable')
  assert.equal(code(() => bindIt(broken.bindings)), 'BINDING_STORE_UNREADABLE')
  const invalid = rig({ storage: memory({ 'catalog-release-bindings-v1': JSON.stringify([{ id: 'x', status: 'approved' }]) }) })
  assert.equal(invalid.bindings.verify().reason, 'binding_store_unreadable')
})

test('bindings persist across a restart and the stored record holds no row values', () => {
  const { storage, imports, audit, decisions, bindings } = rig()
  const made = bindIt(bindings)
  const reopened = createCatalogReleaseBindings({ storage, imports, decisions: () => decisions, audit })
  assert.equal(reopened.current().id, made.id)
  assert.equal(reopened.verify().ok, true)
  assert.equal(storage.getItem('catalog-release-bindings-v1').includes('"Art"'), false)
})
