import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { scanHigherEdEntities } from '../packages/pmo/src/node/highered-entities.js'
import { createEntityClient, entityEvidenceLink, fieldPresence, validateEntitySnapshot, visibleEntities } from '../packages/pmo/src/entities.js'
import { scanEntities, contentIdentity } from '../packages/pmo/src/node/entity-scan.js'
import { createEntityMiddleware, createEntityService } from '../packages/pmo/src/node/entity-http.js'
import { NAV, parseRoute, pageTitle } from '../packages/pmo/src/views.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const date = '2026-11-08T00:00:00.000Z'
// Independently enumerated from the approved CSV definitions in templates.js.
// Transfer credits (#1503) and program requirements (#1504) extend the original 24.
const IMPORT_IDS = [
  'terms', 'programs', 'courses', 'sections', 'staff', 'students', 'enrollments', 'aid_awards',
  'grades', 'class_assignments', 'class_grades', 'charges', 'role_assignments', 'compliance_obligations',
  'holds', 'advising_relationships', 'transcript_requests', 'release_consents', 'id_credentials',
  'payment_plans', 'refunds', 'aid_verifications', 'sap_reviews', 'program_requirements',
  'transfer_credits', 'compliance_attestations',
].map(id => `highered.${id}.csv`).sort()
let snapshot
test('fixed producer binds all real public metadata with pinned citations and distinct ownership', () => {
  snapshot = scanHigherEdEntities({ root, now: () => date })
  assert.equal(snapshot.entities.length, 37)
  assert.deepEqual(snapshot.entities.filter(e => e.evidenceClass === 'import').map(e => e.id).sort(), IMPORT_IDS)
  const students = snapshot.entities.find(e => e.id === 'highered.students.csv')
  assert.equal(students.schemaOwner, '@highered/customer-onboarding')
  assert.equal(students.steward, 'registrar')
  assert.equal(students.fields.length, 7)
  assert.equal(fieldPresence(snapshot, students, 'pronouns'), 'absent-in-variant')
  assert.equal(fieldPresence(snapshot, snapshot.entities.find(e => e.id === 'highered.students.demo'), 'pronouns'), 'unknown')
  assert.ok(students.consumers.length && students.workspaces.length)
  assert.equal(students.relationships.length, 2)
  assert.equal(snapshot.governance.declarations.length, snapshot.entities.length)
  assert.equal(snapshot.governance.deployment, 'unverified')
  for (const entity of snapshot.entities) for (const ev of entity.evidence) {
    const source = readFileSync(new URL(`../${ev.path}`, import.meta.url))
    assert.equal(createHash('sha256').update(source).digest('hex'), ev.sha256)
    assert.ok(ev.line > 0 && ev.endLine <= source.toString().split('\n').length)
    assert.equal(ev.verifiedCurrentContent, true)
    assert.equal(ev.verifiedRevision, true)
    assert.match(entityEvidenceLink('davpaw/HigherEd', ev), /^https:\/\/github.com\/davpaw\/HigherEd\/blob\/[a-f0-9]{40}\//)
  }
})
test('new registrar imports preserve their reviewed fields, ownership and references', () => {
  const oracles = [
    { id: 'highered.program_requirements.csv', fields: ['program_code', 'requirement_code', 'kind', 'credits_needed', 'courses_needed'], target: 'highered.programs.csv', field: 'program_code' },
    { id: 'highered.transfer_credits.csv', fields: ['student_id', 'transfer_id', 'institution', 'credits', 'status', 'received_date'], target: 'highered.students.csv', field: 'student_id' },
  ]
  for (const oracle of oracles) {
    const entity = snapshot.entities.find(item => item.id === oracle.id)
    assert.equal(entity.schemaOwner, '@highered/customer-onboarding', oracle.id)
    assert.equal(entity.steward, 'registrar', oracle.id)
    assert.equal(entity.evidenceClass, 'import', oracle.id)
    assert.deepEqual(entity.fields.map(field => field.id), oracle.fields, oracle.id)
    assert.deepEqual(entity.relationships.map(link => [link.target, link.field, link.targetField]), [[oracle.target, oracle.field, oracle.field]], oracle.id)
  }
})
test('closed binding rejects foreign roots and unsafe response/evidence context', () => {
  assert.throws(() => scanHigherEdEntities({ root: '/tmp' }), /binding/)
  assert.throws(() => validateEntitySnapshot({ ...snapshot, rows: [] }))
  const ev = snapshot.entities[0].evidence[0]
  assert.equal(entityEvidenceLink('davpaw/HigherEd', { ...ev, path: '../private.js' }), null)
  assert.equal(entityEvidenceLink('foreign.example/x/y', ev), null)
  assert.equal(entityEvidenceLink('davpaw/HigherEd', { ...ev, verifiedRevision: false }), null)
})
test('fixed-time binding is deterministic and drift/conflict cannot support authoritative absence', () => {
  assert.deepEqual(scanHigherEdEntities({ root, now: () => date }), snapshot)
  const entities = structuredClone(snapshot.entities)
  for (const entity of entities) {
    delete entity.identity; delete entity.stale; delete entity.conflict
    for (const evidence of entity.evidence) { delete evidence.verifiedCurrentContent; delete evidence.verifiedRevision }
  }
  const metadata = { version: 1, entities, coverage: snapshot.coverage }
  const base = entities.find(e => e.id === 'highered.students.csv')
  const variant = structuredClone(base)
  variant.id = 'highered.students.reviewed'
  variant.variant = 'reviewed conflict fixture'
  variant.override = { baseEntity: base.id, baseIdentity: contentIdentity(base), owner: base.schemaOwner, version: '1', evidence: [base.evidence[0].id] }
  entities.push(variant)
  const conflict = scanEntities({ root, now: () => date, publicMetadata: metadata })
  const separate = conflict.entities.find(e => e.id === variant.id)
  assert.equal(separate.conflict, true)
  assert.equal(fieldPresence(conflict, separate, 'pronouns'), 'unknown')
  assert.equal(fieldPresence(conflict, conflict.entities.find(e => e.id === base.id), 'pronouns'), 'absent-in-variant')
  base.evidence[0].sha256 = '0'.repeat(64)
  const drift = scanEntities({ root, now: () => date, publicMetadata: metadata })
  assert.equal(drift.entities.find(e => e.id === base.id).stale, true)
  assert.equal(drift.entities.find(e => e.id === variant.id).stale, true)
  assert.equal(fieldPresence(drift, drift.entities.find(e => e.id === base.id), 'pronouns'), 'unknown')
  for (const privatePatch of [{ rows: [] }, { example: 'private canary' }, { default: 'private canary' }]) {
    const unsafe = structuredClone(snapshot)
    Object.assign(unsafe.entities[0].fields[0], privatePatch)
    assert.throws(() => validateEntitySnapshot(unsafe))
  }
})
test('entity route preserves PMO navigation and filterable source roles', () => {
  assert.equal(pageTitle(parseRoute('#/entities')), 'Entities')
  assert.ok(NAV.some(([key]) => key === 'architecture'))
  assert.ok(NAV.some(([key]) => key === 'roadmap'))
  const state = { query: 'student_id', schemaOwner: '', supply: '', evidenceClass: '', coverage: '', consumer: '', workspace: '' }
  assert.ok(visibleEntities(snapshot, state).some(e => e.id === 'highered.students.csv'))
  assert.equal(visibleEntities(snapshot, { ...state, schemaOwner: 'unknown-owner' }).length, 0)
  const main = readFileSync(new URL('../packages/pmo/src/main.js', import.meta.url), 'utf8')
  assert.match(main, /route.name === 'entities' && unmountEntities/)
  assert.match(main, /repository: 'davpaw\/HigherEd'/)
})
test('model-free refresh retains stale last-valid results, clears removed ids, and static artifact keeps date', async () => {
  let result = snapshot, fail = false, calls = 0
  const client = createEntityClient({ fetchImpl: async () => { calls++; if (fail) throw Error('unavailable'); return { ok: true, json: async () => ({ snapshot: result }) } } })
  await client.load()
  client.update({ selected: 'highered.students.csv', query: 'student' })
  fail = true
  await assert.rejects(client.load(true))
  assert.equal(client.state.snapshot.stale, true)
  assert.equal(client.state.selected, 'highered.students.csv')
  assert.equal(client.state.query, 'student')
  fail = false
  // An emptied snapshot carries no persistence document: the scanner never binds one to entities it does not have.
  result = { ...snapshot, entities: [], physical: [], security: [], coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false }, persistence: undefined }
  await client.load(true)
  assert.equal(client.state.selected, null)
  assert.equal(calls, 3)
  const artifact = scanHigherEdEntities({ root, now: () => date, mode: 'static' })
  const staticClient = createEntityClient({ fetchImpl: async path => ({ ok: path === '/data/entities.json', json: async () => artifact }) })
  await staticClient.load()
  assert.equal(staticClient.state.snapshot.generatedAt, date)
  assert.equal(staticClient.state.snapshot.governance.generatedAt, date)
  assert.equal(staticClient.state.snapshot.mode, 'static')
  assert.equal(staticClient.state.snapshot.stale, true)
  await assert.rejects(staticClient.load(true))
  assert.equal(staticClient.state.snapshot.generatedAt, date)
})
test('HTTP metadata endpoint accepts only local bodyless fixed requests and refreshes producer', async () => {
  let scans = 0
  const middleware = createEntityMiddleware({ service: createEntityService({ scan: () => { scans++; return snapshot } }) })
  const request = async patch => {
    let body
    const req = { url: '/api/pmo/entities', method: 'GET', socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost:5199' }, ...patch }
    const res = { statusCode: 200, setHeader() {}, end(value) { body = JSON.parse(value) } }
    await middleware(req, res, () => assert.fail('unexpected next'))
    return { status: res.statusCode, body }
  }
  assert.equal((await request({})).status, 200)
  assert.equal((await request({ method: 'POST' })).status, 200)
  assert.equal(scans, 2)
  assert.equal((await request({ url: '/api/pmo/entities?root=private' })).status, 400)
  assert.equal((await request({ socket: { remoteAddress: '10.0.0.1' } })).status, 403)
  assert.equal((await request({ headers: { host: 'localhost:5199', origin: 'https://foreign.example' } })).status, 403)
  assert.equal((await request({ method: 'POST', headers: { host: 'localhost:5199', 'content-length': '2' } })).status, 400)
})