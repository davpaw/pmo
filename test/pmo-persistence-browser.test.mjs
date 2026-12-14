// Step 6.1.53: the real HigherEd producer -> fixed binding -> generic reader -> entity HTTP -> browser client and the
// provider-free Persistence inspector / Assess change model. No provider, database, record, schema or plan write.
// Run: node --test test/pmo-persistence-browser.test.mjs test/pmo-persistence-agent.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { scanHigherEdEntities } from '../packages/pmo/src/node/highered-entities.js'
import { scanEntities } from '../packages/pmo/src/node/entity-scan.js'
import { createEntityMiddleware, createEntityService } from '../packages/pmo/src/node/entity-http.js'
import { createEntityClient, validateEntitySnapshot } from '../packages/pmo/src/entities.js'
import { persistedFieldPresence } from '../packages/pmo/src/entity-persistence.js'
import { assessChange, persistenceView, isAssessmentCurrent } from '../packages/pmo/src/entity-assessment.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const status = () => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root, encoding: 'utf8' })
const digest = path => createHash('sha256').update(readFileSync(new URL(`../${path}`, import.meta.url))).digest('hex')
const before = { status: status(), plan: digest('packages/pmo/data/plan.json') }
const snapshot = scanHigherEdEntities({ root, now: () => '2026-12-03T00:00:00.000Z' })
const students = 'highered.students.csv'
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const close = server => new Promise(resolve => server.close(resolve))

test('the real producer is bound at scan time: persistence current, every variant fresh, the snapshot valid', () => {
  assert.equal(snapshot.persistence.status, 'current')
  assert.equal(snapshot.persistence.document.version, 1)
  assert.equal(snapshot.persistence.document.variants.length, 24)
  assert.ok(snapshot.persistence.freshness.every(entry => entry.stale === false && entry.evidence.every(ev => ev.verifiedCurrentContent)))
  assert.ok(!snapshot.warnings.some(warning => /persistence/i.test(warning)))
  assert.doesNotThrow(() => validateEntitySnapshot(snapshot))
  const later = scanHigherEdEntities({ root, now: () => '2026-12-03T00:00:01.000Z' })
  assert.equal(later.identity, snapshot.identity, 'unchanged sources keep one snapshot identity, persistence included')
})

test('layers never vouch for each other: pronouns is absent only in the complete import and logical layers', () => {
  const presence = layer => persistedFieldPresence(snapshot, students, layer, 'pronouns')
  assert.deepEqual(['import', 'logical', 'payload', 'physical-ddl'].map(presence), ['absent-in-layer', 'absent-in-layer', 'unknown', 'unknown'])
  assert.equal(persistedFieldPresence(snapshot, students, 'payload', 'email'), 'present')
  assert.equal(persistedFieldPresence(snapshot, students, 'physical-ddl', 'email'), 'unknown')
  assert.equal(persistedFieldPresence(snapshot, 'highered.students.demo', 'payload', 'pronouns'), 'unknown', 'no persistence for the demo variant')
  const view = persistenceView(snapshot, students)
  assert.equal(view.status, 'current')
  assert.match(JSON.stringify(view), /platform_kv/)
  assert.match(JSON.stringify(view), /prove no field present or absent/)
})

test('a document bound to other metadata is stale-base and contributes no facts', () => {
  const document = structuredClone(snapshot.persistence.document)
  document.base.metadataIdentity = 'f'.repeat(64)
  const metadata = { version: 1, entities: snapshot.entities.map(({ identity, stale, conflict, ...entity }) => ({ ...entity, evidence: entity.evidence.map(({ verifiedCurrentContent, verifiedRevision, ...ev }) => ev) })), coverage: { unsupported: 1, skipped: 0, unresolved: 0, truncated: false } }
  const stale = scanEntities({ root, now: () => '2026-12-03T00:00:00.000Z', publicMetadata: metadata, persistence: document })
  assert.equal(stale.persistence.status, 'stale-base')
  assert.equal(persistedFieldPresence(stale, students, 'import', 'pronouns'), 'unknown')
})

test('over HTTP the browser client receives persistence, and Assess change works for every entity without a provider', async t => {
  let scans = 0
  const service = createEntityService({ scan: () => { scans++; return structuredClone(snapshot) } })
  const middleware = createEntityMiddleware({ service })
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end() }))
  await listen(server); t.after(() => close(server))
  const client = createEntityClient({ fetchImpl: (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options) })
  await client.load(true)
  const received = client.state.snapshot
  assert.equal(received.persistence.status, 'current')
  assert.ok(scans >= 1)
  const outcomes = []
  for (const entity of received.entities) {
    const proposal = { operation: 'add', entityId: entity.id, field: 'assessment_probe', purpose: 'Check the assessment for every entity', personal: false, required: false, nullable: true, type: 'string' }
    const result = assessChange(received, proposal)
    assert.equal(result.ok, true, entity.id)
    assert.equal(isAssessmentCurrent(result, received, proposal), true)
    assert.equal(isAssessmentCurrent(result, { ...received, persistence: { status: 'absent' } }, proposal), false, 'a persistence change invalidates the assessment')
    outcomes.push([entity.id, result.persistence.recorded, result.ownerQuestions.some(q => /Where is this entity stored/.test(q))])
    assert.equal(result.rubric.value.rating, null, 'value is never rated without an owner anchor')
    assert.equal(result.planHandoff.reviewOnly, true)
    assert.match(result.planHandoff.summary, /Proposal only; not approved schema work/)
    assert.doesNotMatch(JSON.stringify(result), /\$\s?\d|\b\d+\s*(?:hours?|days?|weeks?)\b/i, 'no cost or time')
  }
  const csv = outcomes.filter(([id]) => id.endsWith('.csv'))
  assert.equal(csv.length, 24); assert.ok(csv.every(([, recorded, asks]) => recorded === true && !asks))
  const others = outcomes.filter(([id]) => !id.endsWith('.csv'))
  assert.ok(others.length > 0 && others.every(([, recorded, asks]) => recorded === false && asks), 'other variants stay unrecorded and ask where they are stored')
})

test('the imported inspector is the upstream one and the scan wrote nothing', () => {
  const viewer = readFileSync(new URL('../packages/pmo/src/entities/viewer.jsx', import.meta.url), 'utf8')
  for (const name of ['PersistencePanel', 'AssessChange']) assert.match(viewer, new RegExp(`function ${name}|const ${name}`))
  assert.match(viewer, /entity-assessment\.js/)
  assert.equal(status(), before.status, 'no file was created or changed')
  assert.equal(digest('packages/pmo/data/plan.json'), before.plan)
})
