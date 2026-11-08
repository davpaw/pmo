import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CLASSIFICATIONS, ENTITY_DESIGN_VERSION, FIELD_METADATA, LEVELS, LIFECYCLE_STATES, LIFECYCLE_TRANSITIONS, NOT_APPLICABLE, PMO_PRIVACY_ORDER,
  RECORD_ENVELOPE, SUPPLY_KINDS, VERSIONING_RULE, canTransition, conformanceFor, currentVersion, effectiveLevel, envelopeFor, expectsVocabulary,
  inferEntityTraits, modelEligible, pmoClassCeiling, pmoPrivacyClassFor, summarizeConformance, validateEntityDesign, validateField, versionAsOf, versionChange, voidRecord,
} from './entity-design.js'

const field = (extra = {}) => ({ id: 'student_id', type: 'string', label: 'Student id', description: 'The student\'s identifier in the SIS.', classification: 'identity', personalData: true, format: 'text', authority: 'registrar', retention: 'seven years after last enrolment', ...extra })
const entity = (extra = {}) => ({
  id: 'students', owner: 'registrar', source: 'student information system', supply: 'import', businessKeys: ['student_id'], holdsPersonalData: true, changesOverTime: true,
  lifecycle: { states: ['active', 'superseded'] },
  envelope: ['internalId', 'businessKeys', 'createdAt', 'updatedAt', 'sourceSystem', 'sourceRecordId', 'loadId', 'version', 'effectiveFrom', 'effectiveTo', 'lifecycle', 'supersedes'],
  fields: [field()], ...extra,
})

test('every envelope and field item names its level and a reason, and the levels are the three the standard allows', () => {
  for (const [name, item] of Object.entries(RECORD_ENVELOPE)) {
    assert.ok(item.reason.length > 20, name)
    assert.deepEqual(Object.keys(item.levels).sort(), [...SUPPLY_KINDS].sort(), name)
    for (const level of Object.values(item.levels)) assert.ok([...LEVELS, NOT_APPLICABLE].includes(level), `${name} ${level}`)
  }
  for (const [name, item] of Object.entries(FIELD_METADATA)) {
    assert.ok(LEVELS.includes(item.level), name)
    assert.ok(item.reason.length > 10, name)
  }
  assert.match(ENTITY_DESIGN_VERSION, /entity-design\.v1$/)
})

test('the first-adoption default: what is required for every stored entity, and what is raised only where an entity changes or holds personal data', () => {
  const plain = { supply: 'import', changesOverTime: false, holdsPersonalData: false }
  const required = envelopeFor(plain).filter((item) => item.level === 'required').map((item) => item.name).sort()
  assert.deepEqual(required, ['businessKeys', 'createdAt', 'internalId', 'lifecycle', 'loadId', 'sourceRecordId', 'sourceSystem', 'supersedes', 'updatedAt', 'version'])
  for (const name of ['effectiveFrom', 'effectiveTo']) {
    assert.equal(envelopeFor(plain).find((item) => item.name === name).level, 'recommended')
    assert.equal(envelopeFor({ ...plain, changesOverTime: true }).find((item) => item.name === name).level, 'required')
    assert.equal(envelopeFor({ ...plain, holdsPersonalData: true }).find((item) => item.name === name).level, 'required')
  }
  assert.equal(effectiveLevel(FIELD_METADATA.authority, plain), 'recommended')
  assert.equal(effectiveLevel(FIELD_METADATA.retention, { ...plain, holdsPersonalData: true }), 'required')
  assert.equal(effectiveLevel(FIELD_METADATA.description, plain), 'required')
})

test('an item that cannot exist for a kind of entity is not applicable and never required', () => {
  const derived = envelopeFor({ supply: 'derived' }).map((item) => item.name)
  assert.ok(!derived.includes('sourceRecordId'))
  assert.ok(!derived.includes('supersedes'))
  assert.ok(!derived.includes('effectiveFrom'))
  assert.equal(envelopeFor({ supply: 'later' }).length, 0)
  assert.ok(!envelopeFor({ supply: 'authored' }).some((item) => item.name === 'sourceRecordId' || item.name === 'loadId'))
  const result = validateEntityDesign(entity({ id: 'term_summaries', supply: 'derived', holdsPersonalData: false, changesOverTime: false, envelope: ['businessKeys', 'createdAt'], fields: [field({ id: 'gpa', type: 'number', classification: 'restricted', personalData: true })], businessKeys: ['gpa'] }))
  assert.equal(result.errors.filter((entry) => entry.path.endsWith('.envelope')).length, 0, JSON.stringify(result.errors))
})

test('a complete descriptor conforms, and each missing required item is named with its path', () => {
  assert.deepEqual(validateEntityDesign(entity()).errors, [])
  assert.equal(validateEntityDesign(entity()).ok, true)
  const bare = validateEntityDesign({ id: 'holds', supply: 'import', fields: [{ id: 'student_id', type: 'string' }] })
  assert.equal(bare.ok, false)
  const items = bare.errors.map((entry) => `${entry.path}:${entry.item}`)
  for (const expected of ['holds:owner', 'holds:source', 'holds:businessKeys', 'holds:holdsPersonalData', 'holds:changesOverTime', 'holds.envelope:internalId', 'holds.envelope:version', 'holds.fields.student_id:description', 'holds.fields.student_id:classification', 'holds.fields.student_id:personalData']) {
    assert.ok(items.includes(expected), expected)
  }
  assert.ok(bare.warnings.some((entry) => entry.item === 'lifecycle'))
})

test('classification, personal data and type are checked together', () => {
  assert.deepEqual(validateField(field({ classification: 'public', personalData: true }), {}).errors.map((entry) => entry.item), ['classification'])
  assert.ok(validateField(field({ classification: 'sensitive', personalData: false }), {}).errors.some((entry) => entry.item === 'personalData'))
  assert.ok(validateField(field({ classification: 'secret' }), {}).errors.some((entry) => entry.item === 'classification'))
  assert.ok(validateField(field({ type: 'blob' }), {}).errors.some((entry) => entry.item === 'type'))
  assert.equal(validateEntityDesign(entity({ holdsPersonalData: false })).errors.some((entry) => entry.item === 'holdsPersonalData'), true)
  assert.equal(validateEntityDesign(entity({ businessKeys: ['missing_column'] })).errors.some((entry) => entry.item === 'businessKeys'), true)
})

test('money and quantity need a unit, a code field needs a vocabulary, a date field is told its format', () => {
  const base = { classification: 'restricted', personalData: true, description: 'x', id: 'amount' }
  assert.ok(validateField({ ...base, type: 'money' }, {}).errors.some((entry) => entry.item === 'unit'))
  assert.equal(validateField({ ...base, type: 'money', unit: 'USD minor units' }, { holdsPersonalData: true }).errors.some((entry) => entry.item === 'unit'), false)
  assert.ok(validateField({ ...base, type: 'code' }, {}).errors.some((entry) => entry.item === 'vocabulary'))
  assert.ok(validateField({ ...base, type: 'date' }, {}).warnings.some((entry) => entry.item === 'format'))
  assert.equal(validateField({ ...base, type: 'number' }, {}).warnings.some((entry) => entry.item === 'format'), false)
})

test('lifecycle states have a meaning, the terminal ones lead nowhere, and a read returns only the active version', () => {
  for (const [name, state] of Object.entries(LIFECYCLE_STATES)) {
    assert.ok(state.meaning.length > 20, name)
    assert.equal(state.reads, name === 'active', name)
    if (state.terminal) assert.deepEqual(LIFECYCLE_TRANSITIONS[name], [], name)
  }
  assert.equal(canTransition('draft', 'active'), true)
  assert.equal(canTransition('active', 'superseded'), true)
  assert.equal(canTransition('superseded', 'active'), false)
  assert.equal(canTransition('voided', 'active'), false)
  assert.equal(canTransition('ended', 'active'), false)
})

test('a change creates a new version, keeps the old one and overwrites nothing', () => {
  assert.match(VERSIONING_RULE.statement, /new version/)
  const current = Object.freeze({ internalId: 'r1', businessKeys: { student_id: 'S1' }, status: 'active', version: 1, lifecycle: 'active', supersedes: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', effectiveFrom: '2026-01-01', effectiveTo: null })
  const { superseded, next } = versionChange(current, { status: 'graduated' }, { newId: 'r2', at: '2026-05-20T10:00:00Z' })
  assert.equal(current.status, 'active')
  assert.equal(current.lifecycle, 'active')
  assert.equal(superseded.internalId, 'r1')
  assert.equal(superseded.lifecycle, 'superseded')
  assert.equal(superseded.status, 'active')
  assert.equal(superseded.effectiveTo, '2026-05-20')
  assert.deepEqual([next.internalId, next.version, next.supersedes, next.lifecycle, next.status, next.effectiveFrom, next.effectiveTo], ['r2', 2, 'r1', 'active', 'graduated', '2026-05-20', null])
  const history = [superseded, next]
  assert.equal(currentVersion(history).internalId, 'r2')
  assert.equal(versionAsOf(history, '2026-03-01').internalId, 'r1')
  assert.equal(versionAsOf(history, '2026-06-01').internalId, 'r2')
  assert.equal(versionAsOf(history, '2025-12-31'), null)
})

test('a change refuses what would overwrite or rewrite history', () => {
  const current = { internalId: 'r1', version: 1, lifecycle: 'active', supersedes: null, effectiveFrom: '2026-02-01', status: 'a' }
  const context = { newId: 'r2', at: '2026-05-20T10:00:00Z' }
  assert.throws(() => versionChange({ ...current, lifecycle: 'superseded' }, { status: 'b' }, context), /Only an active version/)
  assert.throws(() => versionChange(current, { version: 9 }, context), /envelope item/)
  assert.throws(() => versionChange(current, { lifecycle: 'draft' }, context), /envelope item/)
  assert.throws(() => versionChange(current, {}, { ...context, newId: 'r1' }), /own internal id/)
  assert.throws(() => versionChange(current, {}, { at: context.at }), /new internal id/)
  assert.throws(() => versionChange(current, {}, { ...context, effectiveFrom: '2026-01-01' }), /before the version it replaces/)
})

test('an entry made in error is voided, kept, and never returned by a read', () => {
  const voided = voidRecord({ internalId: 'r1', version: 1, lifecycle: 'active', effectiveFrom: '2026-01-01' }, { at: '2026-02-01T00:00:00Z' })
  assert.equal(voided.lifecycle, 'voided')
  assert.equal(currentVersion([voided]), null)
  assert.equal(versionAsOf([voided], '2026-01-15'), null)
  assert.throws(() => voidRecord(voided, { at: '2026-03-01T00:00:00Z' }), /cannot be voided/)
})

test('the mapping to the PMO privacy classes never widens what the entity browser may show', () => {
  assert.deepEqual(PMO_PRIVACY_ORDER, ['unknown', 'sensitive-schema', 'public-metadata'])
  // The ceiling is what the standard permits at most.
  assert.equal(pmoClassCeiling('public'), 'public-metadata')
  assert.equal(pmoClassCeiling('identity'), 'public-metadata')
  assert.equal(pmoClassCeiling('sensitive'), 'sensitive-schema')
  assert.equal(pmoClassCeiling('restricted'), 'sensitive-schema')
  assert.equal(pmoClassCeiling(undefined), 'unknown')
  assert.equal(pmoClassCeiling('secret'), 'unknown')
  // A field with no declared class today is unknown, so the standard alone never grants visibility.
  for (const classification of [...CLASSIFICATIONS, undefined, 'secret']) assert.equal(pmoPrivacyClassFor(classification), 'unknown', String(classification))
  // For every classification and every declared class, the result is never less restrictive than either input.
  const rank = (value) => PMO_PRIVACY_ORDER.indexOf(value)
  for (const classification of [...CLASSIFICATIONS, undefined, 'secret']) {
    for (const declared of [...PMO_PRIVACY_ORDER, undefined, 'something-else']) {
      const result = pmoPrivacyClassFor(classification, declared)
      const declaredRank = PMO_PRIVACY_ORDER.includes(declared) ? rank(declared) : 0
      assert.ok(rank(result) <= rank(pmoClassCeiling(classification)), `${classification}/${declared}`)
      assert.ok(rank(result) <= declaredRank, `${classification}/${declared}`)
    }
  }
  assert.equal(pmoPrivacyClassFor('public', 'public-metadata'), 'public-metadata')
  assert.equal(pmoPrivacyClassFor('identity', 'public-metadata'), 'public-metadata')
  assert.equal(pmoPrivacyClassFor('public', 'sensitive-schema'), 'sensitive-schema')
  assert.equal(pmoPrivacyClassFor('restricted', 'public-metadata'), 'sensitive-schema')
  assert.equal(pmoPrivacyClassFor('public', 'unknown'), 'unknown')
  assert.equal(pmoPrivacyClassFor('secret', 'public-metadata'), 'unknown')
})

test('only a public field with no personal data may enter a model context', () => {
  assert.equal(modelEligible({ classification: 'public', personalData: false }), true)
  for (const classification of ['identity', 'sensitive', 'restricted']) assert.equal(modelEligible({ classification, personalData: false }), false)
  assert.equal(modelEligible({ classification: 'public', personalData: true }), false)
  assert.equal(modelEligible({ classification: 'public' }), false)
  assert.equal(modelEligible(null), false)
})

test('traits are inferred from a template entity for the baseline only, and a vocabulary is expected for status, kind and type columns', () => {
  assert.deepEqual(inferEntityTraits({ columns: [{ id: 'term_code' }, { id: 'name' }, { id: 'start_date' }, { id: 'end_date' }] }), { holdsPersonalData: false, changesOverTime: false })
  assert.equal(inferEntityTraits({ columns: [{ id: 'staff_id' }, { id: 'name' }] }).holdsPersonalData, true)
  assert.equal(inferEntityTraits({ columns: [{ id: 'section_code' }, { id: 'instructor_id' }] }).holdsPersonalData, true)
  assert.deepEqual(inferEntityTraits({ columns: [{ id: 'program_code' }, { id: 'title' }] }), { holdsPersonalData: false, changesOverTime: false })
  assert.equal(inferEntityTraits({ columns: [{ id: 'student_id' }, { id: 'status' }] }).changesOverTime, true)
  for (const id of ['status', 'hold_type', 'award_type', 'card_status', 'kind', 'delivery_mode']) assert.equal(expectsVocabulary(id), true, id)
  for (const id of ['amount', 'student_id', 'term_code', 'title']) assert.equal(expectsVocabulary(id), false, id)
})

test('conformance for a template entity names every missing required item, and the platform providing the envelope removes it from the list', () => {
  const template = { key: ['student_id'], title: 'Holds', columns: [{ id: 'student_id', type: 'string', required: true }, { id: 'status', type: 'string' }, { id: 'amount', type: 'number', min: 0 }] }
  const supply = { kind: 'import', source: 'student information system', owner: 'registrar' }
  const before = conformanceFor({ id: 'holds', entity: template, supply })
  assert.equal(before.conforming, false)
  assert.ok(before.envelope.requiredMissing.includes('internalId'))
  assert.ok(before.envelope.requiredMissing.includes('effectiveFrom'))
  assert.deepEqual(before.columns[0].missing.sort(), ['authority', 'classification', 'description', 'personalData', 'retention'])
  assert.equal(before.columns[1].expectsVocabulary, true)
  assert.equal(before.columns[1].hasVocabulary, false)
  assert.equal(before.columns[2].moneyAsDecimal, true)
  assert.equal(before.columns[2].hasConstraint, true)
  const all = envelopeFor({ supply: 'import', changesOverTime: true, holdsPersonalData: true }).map((item) => item.name)
  const after = conformanceFor({ id: 'holds', entity: template, supply, provided: all })
  assert.deepEqual(after.envelope.requiredMissing, [])
  const noSupply = conformanceFor({ id: 'x', entity: template })
  assert.deepEqual(['owner', 'source', 'supply'].filter((item) => noSupply.declarationsMissing.includes(item)), ['owner', 'source', 'supply'])
})

test('the summary counts entities, columns, constraints, vocabularies and money', () => {
  const template = { key: ['a'], columns: [{ id: 'student_id', type: 'string' }, { id: 'status', type: 'string', oneOf: ['x'] }, { id: 'kind', type: 'string' }, { id: 'amount', type: 'number' }] }
  const summary = summarizeConformance([conformanceFor({ id: 'e', entity: template, supply: { kind: 'import', source: 's', owner: 'o' } })])
  assert.equal(summary.entities, 1)
  assert.equal(summary.conformingEntities, 0)
  assert.equal(summary.columns, 4)
  assert.equal(summary.columnsWithConstraint, 1)
  assert.equal(summary.vocabularyExpected, 2)
  assert.equal(summary.vocabularyExpectedWithVocabulary, 1)
  assert.equal(summary.moneyAsDecimal, 1)
  assert.ok(summary.missingByFieldItem.description >= 3)
  assert.ok(summary.missingByEnvelopeItem.internalId >= 1)
})
