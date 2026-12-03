import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PMO_ENTITY_SOURCES as P, pmoFieldPresence } from '../../../src/contracts/pmo-entities.js'
import { producePmoEntityMetadata, produceGovernedPmoEntityMetadata } from './pmo-metadata.js'
import { reviewEntityDeclarations, PMO_DECLARATION_FORMAT } from './entity-declarations.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const sources = Object.fromEntries(Object.values(P).map(path => [path, readFileSync(new URL(path, `file://${root}`), 'utf8')]))
const baseline = producePmoEntityMetadata({ sources }).metadata
const students = baseline.entities.find(entity => entity.id === 'highered.students.csv')
const declaration = () => ({
  id: 'review.students', kind: 'enrichment', owner: 'registrar', steward: 'registrar', scope: 'HigherEd import metadata', version: '1.0.0',
  base: { entityId: students.id, identities: [...new Map(students.evidence.map(ev => [ev.path, ev.sha256]))].map(([path, sha256]) => ({ path, sha256 })) },
  provenance: structuredClone(students.evidence.find(ev => ev.id === 'template')),
  enrichment: { description: 'Reviewed import field definitions', privacy: 'sensitive-schema', fields: { student_id: { privacy: 'sensitive-schema', description: 'Import identifier' } } },
})
const run = (declarations = [], changes = {}) => produceGovernedPmoEntityMetadata({ sources, declarations, ...changes })

test('reviewed enrichment preserves structure, ownership, dictionary classification and immutable inputs', () => {
  const d = declaration(), before = structuredClone(d), result = run([d])
  const entity = result.metadata.entities.find(entity => entity.id === students.id)
  assert.deepEqual(entity.fields.map(({ privacy, ...field }) => field), students.fields.map(({ privacy, ...field }) => field))
  for (const key of ['schemaOwner', 'steward', 'relationships', 'evidence']) assert.deepEqual(entity[key], students[key])
  assert.equal(entity.fields[1].privacy, students.fields[1].privacy)
  assert.equal(entity.fields[0].privacy, 'sensitive-schema', 'a declaration may narrow the dictionary class')
  assert.equal(pmoFieldPresence(result.metadata, students.id, 'pronouns'), 'absent-in-variant')
  assert.equal(result.governance.declarations[0].status, 'current')
  assert.deepEqual(result.governance.declarations[0].review.base, d.base)
  assert.equal(PMO_DECLARATION_FORMAT, 1)
  assert.equal(typeof reviewEntityDeclarations, 'function')
  assert.deepEqual(d, before)
  assert.equal(run().metadata.entities.find(entity => entity.id === students.id).privacy, students.privacy, 'removal restores discovered metadata')
})

test('a declaration never widens the class the data dictionary records', () => {
  assert.equal(students.privacy, 'sensitive-schema')
  for (const widen of [d => { d.enrichment.privacy = 'public-metadata' }, d => { d.enrichment.fields.program_code = { privacy: 'public-metadata' } }]) {
    const d = declaration(); widen(d)
    const result = run([d])
    assert.equal(result.governance.declarations[0].status, 'unsupported')
    const entity = result.metadata.entities.find(entity => entity.id === students.id)
    assert.equal(entity.privacy, 'sensitive-schema'); assert.ok(!entity.fields.some(field => field.privacy === 'public-metadata' && field.id === 'program_code'), 'the refused declaration fails closed')
  }
})

test('structural replacements, unknown enrichment fields, versions and private payloads fail closed without echoing values', () => {
  const mutations = [
    d => { d.enrichment.type = 'number' }, d => { d.enrichment.required = false },
    d => { d.enrichment.key = true }, d => { d.enrichment.relationships = [] },
    d => { d.enrichment.schemaOwner = 'other' }, d => { d.enrichment.steward = 'other' },
    d => { d.enrichment.fields.student_id.type = 'number' }, d => { d.enrichment.fields.pronouns = { privacy: 'unknown' } },
    d => { d.version = '01.0.0' }, d => { d.version = 'latest' },
    d => { d.provenance.schemaVersion = '2.0.0' }, d => { d.enrichment.privacy = 'safe' },
    d => { d.enrichment.description = 'canary@example.invalid' }, d => { d.enrichment.description = 'private canary value' },
    d => { d.enrichment.description = 'default: canary' }, d => { d.enrichment.fields.student_id.example = 'CANARY-ROW' },
    d => { d.provenance.path = 'private/CANARY-PATH.json' }, d => { d.provenance.symbol = 'secret=CANARY' },
    d => { d.provenance.endLine = 999999 }, d => { d.provenance.revision = 'a'.repeat(40) },
    d => { d.provenance.symbol = 'Invented.schema' },
  ]
  for (const mutate of mutations) {
    const d = declaration(); mutate(d); const result = run([d])
    assert.equal(result.governance.declarations[0].status, 'unsupported')
    assert.equal(pmoFieldPresence(result.metadata, students.id, 'student_id'), 'unknown')
    assert.doesNotMatch(JSON.stringify(result), /CANARY|canary|private\/|default:/)
  }
})

test('missing, changed and absent bases quarantine authority; source identity is distinct from source version and deployment', () => {
  for (const mutate of [d => { d.base.identities = [] }, d => { d.base.identities[0].sha256 = 'a'.repeat(64) }, d => { d.base.entityId = 'missing.csv' }]) {
    const d = declaration(); mutate(d); const result = run([d])
    assert.equal(result.governance.declarations[0].status, 'stale-base')
  }
  const d = declaration()
  const changed = { ...sources, [P.supply]: `${sources[P.supply]}\n// source identity changed\n` }
  assert.equal(run([d], { sources: changed }).governance.declarations[0].status, 'stale-base')
  const changedTemplate = { ...sources, [P.templates]: `${sources[P.templates]}\n// reviewed base moved\n` }
  assert.equal(run([d], { sources: changedTemplate }).governance.declarations[0].status, 'stale-base')
  const result = run([], { generatedAt: '2026-11-07T00:00:00.000Z', mode: 'static', identities: { [P.templates]: 'dirty' } })
  assert.equal(result.governance.deployment, 'unverified')
  const identity = result.governance.entities.find(entity => entity.entityId === students.id).sources.find(source => source.path === P.templates)
  assert.equal(identity.sourceVersion, null); assert.equal(identity.revision, null); assert.equal(identity.worktreeIdentity, 'dirty')
  assert.match(identity.contentDigest, /^[a-f0-9]{64}$/)
  assert.throws(() => run([], { generatedAt: 'yesterday' }))
})

test('competing and duplicate declarations never use last writer wins, regardless of input order', () => {
  const a = declaration(), b = declaration(); b.id = 'review.other'; b.enrichment.description = 'Another reviewed description'
  for (const declarations of [[a, b], [b, a], [a, a]]) {
    const result = run(declarations)
    assert.equal(pmoFieldPresence(result.metadata, students.id, 'student_id'), 'unknown')
    assert.ok(result.governance.declarations.filter(d => d.index !== null).every(d => d.status === 'conflict'))
    assert.equal(result.governance.entities.find(entity => entity.entityId === students.id).enrichment.length, 0)
  }
})

test('optional pronouns is a separate reviewed metadata fixture, never a Students import column', () => {
  // Test-only public syntax; the real generator and CSV templates remain unchanged.
  const fixtureSources = { ...sources, [P.demo]: sources[P.demo].replace('students.push({', 'students.push({ pronouns: null,') }
  const fixture = producePmoEntityMetadata({ sources: fixtureSources }).metadata
  const demo = fixture.entities.find(entity => entity.id === 'highered.students.demo')
  const d = declaration(); d.kind = 'variant'; delete d.enrichment
  d.owner = '@customer/student-metadata'; d.steward = 'customer registrar'; d.scope = 'Reviewed test metadata only'
  d.provenance = structuredClone(demo.evidence[0])
  d.variant = { ...structuredClone(demo), id: 'customer.students.pronouns', variant: 'Independent reviewed optional pronouns test metadata', schemaOwner: d.owner, steward: d.steward }
  d.variant.fields.find(field => field.name === 'pronouns').required = false
  const result = run([d], { sources: fixtureSources })
  assert.equal(pmoFieldPresence(result.metadata, d.variant.id, 'pronouns'), 'present')
  assert.equal(pmoFieldPresence(result.metadata, students.id, 'pronouns'), 'absent-in-variant')
  assert.equal(result.metadata.entities.find(entity => entity.id === d.variant.id).fields[0].required, false)
  assert.deepEqual(result.metadata.entities.find(entity => entity.id === students.id).fields, students.fields)
  assert.equal(result.governance.declarations[0].review.scope, d.scope)
  const duplicate = structuredClone(d); duplicate.id = 'review.duplicate'
  assert.equal(pmoFieldPresence(run([d, duplicate], { sources: fixtureSources }).metadata, d.variant.id, 'pronouns'), 'unknown')
  d.base.identities = []
  assert.equal(pmoFieldPresence(run([d], { sources: fixtureSources }).metadata, d.variant.id, 'pronouns'), 'unknown')
})

test('unsupported module settings are visible but never interpreted as a schema', () => {
  const overlay = { config: { '@highered/student-records': { settings: { entitySchemas: { pronouns: 'CANARY-ROW' } } } } }
  const before = structuredClone(overlay), result = run([], { overlay })
  assert.ok(result.governance.declarations.some(d => d.status === 'unsupported-module-settings'))
  assert.equal(pmoFieldPresence(result.metadata, students.id, 'student_id'), 'unknown')
  assert.doesNotMatch(JSON.stringify(result), /CANARY-ROW/)
  assert.deepEqual(overlay, before)
})