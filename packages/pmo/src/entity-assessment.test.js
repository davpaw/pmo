import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEntitySnapshot } from './entities.js'
import { normalizeProposal, dependencyGraph, dependencyEdges, persistenceView, assessChange, isAssessmentCurrent, stableIdentity, CHECKLIST, ASSESSMENT_RULES_VERSION } from './entity-assessment.js'

const SHA = 'a'.repeat(64)
const ev = (id, symbol = 'SCHEMA') => ({ id, path: 'src/schema.js', line: 1, endLine: 2, symbol, sha256: SHA, revision: null, schemaVersion: null })
const field = (id, name = id, extra = {}) => ({ id, name, type: 'string', required: false, nullable: null, constraints: [], key: false, privacy: 'public-metadata', evidence: ['schema'], ...extra })
const entity = (id, name, extra = {}) => ({ id, name, aliases: [], variant: 'public schema', evidenceClass: 'schema', schemaOwner: 'registry', steward: 'operations', consumers: [], workspaces: [], supply: null, sourceSystem: null, privacy: 'public-metadata', coverage: 'complete', override: null, evidence: [ev('schema')], fields: [], relationships: [], ...extra })
const rel = (id, target, f, tf) => ({ id, target, field: f, targetField: tf, cardinality: 'many-to-one', evidence: ['schema'] })

const metadata = () => [
  entity('person', 'Person', { consumers: ['directory'], privacy: 'sensitive-schema', fields: [field('id', 'person_id', { key: true, required: true, constraints: ['unique'] }), field('name', 'display_name', { privacy: 'sensitive-schema' })] }),
  entity('enrollment', 'Enrollment', { fields: [field('id', 'enrollment_id', { key: true }), field('person', 'person_id')], relationships: [rel('r1', 'person', 'person', 'id')] }),
  entity('grade', 'Grade', { fields: [field('id', 'grade_id', { key: true }), field('enrollment', 'enrollment_id')], relationships: [rel('r1', 'enrollment', 'enrollment', 'id')] }),
  entity('note', 'Note', { coverage: 'not-recorded', evidenceClass: 'logical', steward: null, schemaOwner: null }),
]
const persistence = entities => ({
  status: 'current', identity: 'b'.repeat(64),
  document: {
    extension: 'persistence', version: 1, base: { metadataIdentity: 'c'.repeat(64) },
    variants: [{
      entityId: 'person', owner: 'registry', steward: 'operations', backend: 'sqlite', resource: 'people table',
      layers: [{ kind: 'physical-ddl', coverage: 'complete', evidence: ['ddl'], limitations: [] }, { kind: 'payload', coverage: 'partial', evidence: ['ser'], limitations: ['document column not described'] }],
      fields: [{ fieldId: 'id', layer: 'physical-ddl', required: true, nullable: false, missing: 'unknown', constraints: ['unique'], key: true, evidence: ['ddl'] }, { fieldId: 'name', layer: 'physical-ddl', required: false, nullable: true, missing: 'null', constraints: [], key: false, evidence: ['ddl'] }],
      indexes: [{ id: 'ix', name: 'people_id', columns: ['id'], unique: true, layer: 'physical-ddl', evidence: ['ddl'] }],
      migrations: [{ id: 'm1', order: 1, summary: 'create people', evidence: ['ddl'] }],
      serializers: [{ id: 'ser', role: 'serializer', symbol: 'toDocument', evidence: ['ser'] }],
      evidence: [ev('ddl', 'PEOPLE_DDL'), ev('ser', 'toDocument')],
    }],
    dependencies: [{ id: 'd1', from: 'person', to: 'enrollment', kind: 'reads', basis: 'hypothesis', fieldId: null, evidence: [] }],
    assessment: { rubricVersion: null, confidence: 'unknown', assumptions: [], unknowns: [] },
  },
  freshness: entities.length ? [{ entityId: 'person', stale: false, evidence: [{ id: 'ddl', verifiedCurrentContent: true }, { id: 'ser', verifiedCurrentContent: true }] }] : [],
})
const snapshot = ({ withPersistence = true, entities = metadata() } = {}) => validateEntitySnapshot({ version: 1, identity: SHA, entities, coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false }, ...(withPersistence ? { persistence: persistence(entities) } : {}) })
const add = (extra = {}) => ({ operation: 'add', entityId: 'person', field: 'preferred_name', purpose: 'Show the name a person chooses to be called', required: false, nullable: true, ...extra })

test('the fixture snapshot is a valid closed snapshot', () => {
  assert.doesNotThrow(() => snapshot())
})

test('proposals are closed, value-free and identified by content; errors never echo input', () => {
  const s = snapshot()
  const ok = normalizeProposal(add({ assumptions: ['b', 'a'] }), s)
  assert.equal(ok.ok, true)
  assert.equal(ok.proposal.identity, normalizeProposal(add({ assumptions: ['a', 'b'] }), s).proposal.identity, 'assumption order does not change identity')
  assert.notEqual(ok.proposal.identity, normalizeProposal(add({ assumptions: ['a'] }), s).proposal.identity)
  const cases = [
    [add({ default: 'VALUE_CANARY' }), 'proposal-shape'], [add({ operation: 'drop' }), 'operation'], [add({ entityId: 'ghost' }), 'entity'],
    [add({ field: 'person_id' }), 'field-exists'], [add({ operation: 'remove', field: 'ghost_field' }), 'field-missing'],
    [add({ operation: 'rename', field: 'display_name', newName: 'person_id' }), 'new-name'], [add({ field: 'drop table;' }), 'field'],
    [add({ purpose: 'mail private@example.invalid' }), 'purpose'], [add({ value: { anchor: 4 } }), 'value-rationale'], [add({ value: { anchor: 9 } }), 'value-anchor'],
    [add({ variants: ['person', 'ghost'] }), 'variants'], [add({ variants: ['enrollment'] }), 'variants'], [add({ required: 'yes' }), 'required'],
  ]
  for (const [input, code] of cases) {
    const result = normalizeProposal(input, s)
    assert.equal(result.ok, false, code); assert.ok(result.errors.includes(code), `${code}: ${result.errors}`)
    assert.doesNotMatch(JSON.stringify(result), /CANARY|example\.invalid|drop table/)
  }
  assert.equal(stableIdentity({ a: 1 }), stableIdentity({ a: 1 })); assert.notEqual(stableIdentity({ a: 1 }), stableIdentity({ a: 2 }))
})

test('dependency traversal: reverse and direct, transitive paths, rule ids, review-scope consumers and hypotheses', () => {
  const graph = dependencyGraph(snapshot(), 'person')
  const reverse = graph.rows.filter(r => r.direction === 'reverse')
  assert.deepEqual(reverse.map(r => [r.node, r.depth]), [['consumer:directory', 1], ['enrollment', 1], ['grade', 2]])
  const grade = reverse.find(r => r.node === 'grade')
  assert.equal(grade.transitive, true); assert.equal(grade.path.length, 2); assert.deepEqual(grade.rules, ['G1-declared-relationship'])
  assert.equal(reverse.find(r => r.node === 'consumer:directory').basis, 'review-scope', 'an entity-level consumer is review scope, not proof of field use')
  assert.equal(graph.rows.find(r => r.direction === 'direct' && r.node === 'enrollment').basis, 'hypothesis')
  assert.equal(graph.complete, false); assert.ok(graph.unknowns.some(u => /outside the declared metadata/.test(u)))
})

test('traversal is invariant to input order, reports cycles once, deduplicates diamonds and never claims coverage past its bound', () => {
  const base = metadata()
  const shuffled = [...base].reverse().map(e => ({ ...e, relationships: [...e.relationships].reverse(), consumers: [...e.consumers].reverse() }))
  assert.deepEqual(dependencyGraph(snapshot({ entities: shuffled }), 'person'), dependencyGraph(snapshot({ entities: base }), 'person'))
  const cyclic = metadata()
  cyclic[0].fields.push(field('grade', 'grade_ref')); cyclic[0].relationships.push(rel('loop', 'grade', 'grade', 'id'))
  const graph = dependencyGraph(snapshot({ entities: cyclic, withPersistence: false }), 'person')
  assert.equal(graph.cycles.length, 1); assert.equal(new Set(graph.rows.map(r => `${r.direction}:${r.node}`)).size, graph.rows.length)
  const diamond = metadata()
  diamond[2].fields.push(field('person', 'person_id')); diamond[2].relationships.push(rel('r2', 'person', 'person', 'id'))
  const dg = dependencyGraph(snapshot({ entities: diamond, withPersistence: false }), 'person')
  assert.deepEqual(dg.cycles, []); assert.equal(dg.rows.filter(r => r.direction === 'reverse' && r.node === 'grade').length, 1)
  assert.equal(dg.rows.find(r => r.direction === 'reverse' && r.node === 'grade').depth, 1, 'the shortest path wins')
  const bounded = dependencyGraph(snapshot(), 'person', { depth: 1 })
  assert.equal(bounded.overflow, true); assert.ok(!bounded.rows.some(r => r.node === 'grade')); assert.ok(bounded.unknowns.some(u => /bound/.test(u)))
  assert.ok(dependencyEdges(snapshot()).every((e, i, all) => !i || all[i - 1].id <= e.id))
})

test('every entity has a Persistence view, including not-recorded and unsupported extensions', () => {
  const s = snapshot()
  const person = persistenceView(s, 'person')
  assert.equal(person.recorded, true); assert.equal(person.backend, 'sqlite'); assert.equal(person.layers.length, 6)
  assert.equal(person.fields.find(f => f.fieldId === 'name').name, 'display_name')
  const note = persistenceView(s, 'note')
  assert.equal(note.recorded, false); assert.equal(note.backend, 'unknown'); assert.ok(note.layers.every(l => l.coverage === 'not-recorded'))
  for (const status of ['absent', 'unsupported-version', 'invalid', 'stale-base']) {
    const view = persistenceView({ ...s, persistence: status === 'absent' ? undefined : { status } }, 'person')
    assert.equal(view.status, status); assert.equal(view.recorded, false); assert.ok(view.statusText.length > 10)
  }
  assert.equal(persistenceView(s, 'ghost'), null)
})

test('a safe optional addition: scoped facts per layer, low risk, unrated value without a declaration, no-change alternative, review-only handoff', () => {
  const fetchBefore = globalThis.fetch
  globalThis.fetch = () => { throw Error('a provider or network call was made') }
  try {
    const result = assessChange(snapshot(), add())
    assert.equal(result.ok, true)
    assert.equal(result.facts[0].presence, 'absent-in-variant')
    assert.deepEqual(result.facts[0].layers.map(l => [l.kind, l.presence]), [['physical-ddl', 'absent-in-layer'], ['payload', 'unknown']], 'a complete column list says nothing about the serialized payload')
    assert.equal(result.factConfidence, 'high')
    assert.equal(result.rubric.value.rating, null, 'no numeric default for an undeclared value'); assert.equal(result.rubric.value.confidence, 'unknown')
    assert.ok(['S', 'M'].includes(result.rubric.effort.rating)); assert.ok(result.rubric.effort.rules.includes('E2-physical-migration'))
    assert.equal(result.rubric.risk.rating, 'medium', 'the entity is sensitive'); assert.ok(result.rubric.risk.rules.includes('R4-personal-or-sensitive')); assert.equal(result.rubric.risk.requiresReview, true)
    assert.equal(result.alternatives[0].id, 'no-change')
    assert.equal(result.planHandoff.reviewOnly, true); assert.match(result.planHandoff.summary, /Proposal only; not approved/)
    assert.deepEqual(result.checklist.map(c => c.id), CHECKLIST)
    assert.equal(result.rubric.version, ASSESSMENT_RULES_VERSION)
    assert.doesNotMatch(JSON.stringify(result), /\$|\bhours?\b|\bdays?\b|probability|%/)
  } finally { globalThis.fetch = fetchBefore }
})

test('removal with recorded dependents is high risk; a required addition needs a backfill; anchors 2 and 4 carry their rationale', () => {
  const removal = assessChange(snapshot(), { operation: 'remove', entityId: 'person', field: 'person_id', purpose: 'Retire the old identifier' })
  assert.equal(removal.rubric.risk.rating, 'high'); assert.ok(removal.rubric.risk.rules.includes('R1-breaking-with-dependents'))
  assert.equal(removal.checklist.find(c => c.id === 'relationships').status, 'affected')
  assert.equal(removal.checklist.find(c => c.id === 'indexes').status, 'affected')
  assert.equal(removal.alternatives[1].id, 'deprecate-first')
  const required = assessChange(snapshot(), add({ required: true, nullable: false }))
  assert.equal(required.checklist.find(c => c.id === 'backfill').status, 'affected'); assert.ok(required.rubric.risk.rules.includes('R3-required-on-existing'))
  const valued = assessChange(snapshot(), add({ value: { anchor: 4, rationale: 'Advisors re-ask every term', workflow: 'advising intake', beneficiaries: ['advisors', 'students'] } }))
  assert.equal(valued.rubric.value.rating, 4); assert.deepEqual(valued.rubric.value.rules, ['V2-between-anchors']); assert.equal(valued.rubric.value.confidence, 'medium')
  assert.deepEqual(valued.rubric.value.basis, ['stakeholder declaration (not verified)'])
})

test('an entity with no recorded structure leaves effort and risk unrated and asks the owner', () => {
  const result = assessChange(snapshot(), { operation: 'add', entityId: 'note', field: 'body', purpose: 'Free text note' })
  assert.equal(result.factConfidence, 'unknown'); assert.equal(result.facts[0].presence, 'unknown')
  assert.equal(result.rubric.effort.rating, null); assert.equal(result.rubric.risk.rating, null)
  assert.ok(result.ownerQuestions.some(q => /Who owns/.test(q))); assert.ok(result.ownerQuestions.some(q => /Where is this entity stored/.test(q)))
  assert.ok(result.unknowns.some(u => /^migration:/.test(u)))
})

test('an optional self-described attribute stays a proposal: privacy review, no inference, no production claim', () => {
  const result = assessChange(snapshot(), add({ field: 'pronouns', purpose: 'Let a person optionally describe their pronouns', personal: true }))
  assert.equal(result.facts[0].presence, 'absent-in-variant', 'absence is scoped to this complete variant')
  assert.equal(result.checklist.find(c => c.id === 'consent').status, 'review'); assert.equal(result.checklist.find(c => c.id === 'retention').status, 'review')
  assert.ok(result.ownerQuestions.some(q => /voluntary/.test(q)))
  assert.doesNotMatch(JSON.stringify(result), /gender|production support|\bapproved\b(?! schema work)/i)
})

test('assessments are recomputed and invalidated when the snapshot, persistence, proposal or assumptions change', () => {
  const s = snapshot(), input = add()
  const result = assessChange(s, input)
  assert.equal(isAssessmentCurrent(result, s, input), true)
  assert.equal(isAssessmentCurrent(result, s, add({ assumptions: ['readers ignore unknown keys'] })), false)
  assert.equal(isAssessmentCurrent(result, { ...s, identity: 'd'.repeat(64) }, input), false)
  assert.equal(isAssessmentCurrent(result, { ...s, persistence: { status: 'absent' } }, input), false)
  assert.deepEqual(assessChange(s, input), result, 'pure: the same inputs give the same result')
  const without = assessChange(snapshot({ withPersistence: false }), input)
  assert.equal(without.factConfidence, 'medium'); assert.equal(without.rubric.effort.confidence, 'low')
  assert.ok(without.unknowns.some(u => /Persistence dependencies are not recorded/.test(u)))
})

test('the inspector offers Persistence and Assess change for every entity, with semantic tables, focus handling and no writer or model call', async () => {
  const { readFileSync } = await import('node:fs')
  const viewer = readFileSync(new URL('./entities/viewer.jsx', import.meta.url), 'utf8')
  assert.match(viewer, /<PersistencePanel key=\{`persistence:\$\{selected\.id\}`\} snapshot=\{snapshot\} entityId=\{selected\.id\}/, 'rendered for whichever entity is selected')
  assert.match(viewer, /<summary>Persistence<\/summary>/); assert.match(viewer, /<summary>Assess change<\/summary>/)
  assert.match(viewer, /<caption>Dependency table/); assert.match(viewer, /<caption>Relative value, effort and risk/); assert.match(viewer, /scope="row"/)
  assert.match(viewer, /role="alert" tabIndex=\{-1\} ref=\{errors\}/); assert.match(viewer, /ref=\{heading\} tabIndex=\{-1\}/)
  assert.match(viewer, /not rated \(unknown is not zero\)/); assert.match(viewer, /Nothing here writes the plan/)
  const module = readFileSync(new URL('./entity-assessment.js', import.meta.url), 'utf8')
  assert.doesNotMatch(module, /fetch\(|XMLHttpRequest|import\(['"]node:|writeFile|\/api\//, 'pure: no network, file or API access')
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.entities \*/, 'the new controls sit inside .entities and inherit reduced motion')
})
