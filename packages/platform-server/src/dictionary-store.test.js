import test from 'node:test'
import assert from 'node:assert/strict'
import { createDictionaryStore, DictionaryStoreError } from './dictionary-store.js'

const attr = (name, type, extra = {}) => ({
  name,
  type,
  cardinality: 'one',
  description: `The ${name.replace(/_/g, ' ')} value.`,
  classification: 'public',
  personalData: false,
  authority: 'source system',
  retention: 'P7Y',
  ...extra,
})

const base = (id, extra = {}) => ({
  id,
  kind: 'delivered',
  module: 'people',
  workspace: 'student-services',
  title: id.replace(/_/g, ' '),
  description: `The ${id.replace(/_/g, ' ')} entity.`,
  status: 'approved',
  version: 1,
  owner: 'registrar',
  source: 'student information system',
  supply: 'import',
  holdsPersonalData: true,
  changesOverTime: true,
  ...extra,
})

const makeDictionary = () => ({
  version: 1,
  namespace: 'x_demo_',
  entities: [
    base('person', {
      businessKeys: ['person_id'],
      attributes: [
        attr('person_id', 'string'),
        attr('first_name', 'string', { maxLength: 50 }),
      ],
    }),
    base('student', {
      extends: 'person',
      attributes: [
        attr('status', 'code', { vocabulary: 'student-status', allowedValues: ['active', 'inactive'] }),
        { name: 'first_name', tightens: true, classification: 'public', personalData: false, maxLength: 50, retention: 'P7Y' },
      ],
    }),
  ],
  types: [],
  extensions: [],
})

const memory = () => {
  const map = new Map()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  }
}

test('the dictionary store loads a delivered layer, resolves effective attributes and answers basic queries', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage })
  const delivered = makeDictionary()
  const loaded = store.load(delivered, null, { namespace: 'x_demo_' })
  assert.equal(loaded.version, 1)
  assert.equal(store.current().entities.length, 2)
  const resolved = store.resolve('student')
  assert.equal(resolved.ok, true)
  assert.deepEqual(resolved.entity.attributes.map((item) => item.name), ['person_id', 'first_name', 'status'])
  assert.deepEqual(store.query('person').descendants, ['student'])
  assert.deepEqual(store.attributesByClassification('public').map((item) => item.entityId).slice(0, 3), ['person', 'person', 'student'])
})

test('a dictionary change becomes a new version and as-of reads stay stable across the timeline', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage, now: () => '2026-11-08T00:00:00.000Z' })
  const first = makeDictionary()
  store.load(first)
  const second = {
    ...first,
    entities: [...first.entities, base('x_demo_club', {
      kind: 'institution',
      module: 'campus-life',
      workspace: 'campus',
      businessKeys: ['x_demo_club_id'],
      attributes: [attr('x_demo_club_id', 'string'), attr('x_demo_club_name', 'string')],
    })],
  }
  store.load(second, null, { source: 'institution-layer', namespace: 'x_demo_' })
  assert.equal(store.current().version, '2026-11-08.data-dictionary.v1')
  assert.equal(store.history().length, 2)
  assert.equal(store.history()[1].version, 2)
  assert.equal(store.asOf('2026-11-08T00:00:00.000Z').entities.at(-1).id, 'x_demo_club')
})

test('a record is validated against its entity and carries the dictionary version it was written under', () => {
  const storage = memory()
  const store = createDictionaryStore({ storage })
  const dictionary = makeDictionary()
  store.load(dictionary)
  const written = store.writeRecord('student', { person_id: 'p1', first_name: 'Ada', status: 'active' })
  assert.equal(written.person_id, 'p1')
  assert.equal(written.first_name, 'Ada')
  assert.equal(written.status, 'active')
  assert.equal(written.__dictionaryVersion, '2026-11-08.data-dictionary.v1')
  assert.equal(written.__entityId, 'student')
  assert.equal(written.__source, 'record-write')
  assert.ok(typeof written.__writtenAt === 'string')
  assert.throws(() => store.writeRecord('student', { person_id: 'p1', first_name: 'Ada', status: 'unknown' }), (error) => error instanceof DictionaryStoreError && error.code === 'RECORD_INVALID')
  assert.throws(() => store.writeRecord('student', { person_id: 'p1', first_name: 'Ada', status: 'active', unlisted_field: 'private-value' }), (error) => {
    assert.equal(error.code, 'RECORD_INVALID')
    assert.match(error.message, /unlisted_field/)
    assert.doesNotMatch(error.message, /private-value/)
    assert.deepEqual(error.details.unknownFields, ['unlisted_field'])
    return true
  })
})

test('dictionary revisions are value-free audited facts with entity versions, actor and policy versions', () => {
  const storage = memory()
  const events = []
  const store = createDictionaryStore({ storage, audit: { append: ({ event }) => events.push(event) }, now: () => '2026-11-28T12:00:00.000Z' })
  store.load(makeDictionary(), null, { source: 'dictionary-load' })
  const first = events[0]
  assert.equal(first.type, 'dictionary.changed')
  assert.deepEqual(first.entityRefs.map((item) => item.id), ['person', 'student'])
  assert.equal(first.payload.dictionaryVersion, 1)
  assert.equal(first.payload.entityVersions[0].version, 1)
  assert.equal(first.actor.kind, 'system')
  assert.ok(first.policyVersions.some((item) => item.id === 'dictionary.institution.change'))
  assert.doesNotMatch(JSON.stringify(first), /private-value|Ada|first_name/)

  const institution = makeDictionary()
  institution.entities.push(base('x_demo_club', { kind: 'institution', businessKeys: ['x_demo_club_id'], attributes: [attr('x_demo_club_id', 'string')] }))
  store.load(institution, null, { source: 'institution-layer', actor: { kind: 'person', id: 'steward-1' }, policyVersions: [{ id: 'dictionary.institution.change', version: 1 }] })
  assert.equal(events.length, 2)
  assert.deepEqual(events[1].actor, { kind: 'person', id: 'steward-1' })
  assert.equal(events[1].payload.previousVersion, 1)
  assert.equal(events[1].payload.dictionaryVersion, 2)
  assert.ok(events[1].entityRefs.some((item) => item.id === 'x_demo_club'))
  assert.doesNotMatch(JSON.stringify(events[1]), /private-value|Ada|first_name/)
})

test('the store keeps an entity\'s physical layout and refuses a layout that does not map its attributes (step 3.10.15)', () => {
  const store = createDictionaryStore({ storage: memory() })
  const withLayout = makeDictionary()
  const person = withLayout.entities.find((entity) => entity.id === 'person')
  person.storage = { relational: { table: 'people', columns: [{ attribute: 'person_id', sqlType: 'varchar(20)' }] } }
  store.load(withLayout, null, { namespace: 'x_demo_' })
  assert.equal(store.current().entities.find((entity) => entity.id === 'person').storage.relational.table, 'people')
  assert.equal(store.resolve('person').entity.storage.relational.table, 'people')

  const broken = makeDictionary()
  broken.entities.find((entity) => entity.id === 'person').storage = { csv: { columns: [{ attribute: 'not_an_attribute', column: 'x' }] } }
  assert.throws(() => store.load(broken, null, { namespace: 'x_demo_' }), (error) => error instanceof DictionaryStoreError && error.code === 'DICTIONARY_INVALID' && error.details?.errors?.some((item) => item.code === 'csv_unknown_attribute'))
})

test('the store refuses an unprotected restricted personal attribute and an unmask role the platform does not know (step 3.10.16)', () => {
  const store = createDictionaryStore({ storage: memory() })
  const secured = (protection) => {
    const dictionary = makeDictionary()
    const person = dictionary.entities.find((entity) => entity.id === 'person')
    person.holdsPersonalData = true
    person.security = { encryptionAtRest: { required: true, keyRef: 'vault://demo/at-rest/people' } }
    person.attributes.push(attr('birth_date', 'date', { cardinality: 'optional', classification: 'restricted', personalData: true, ...(protection ? { protection } : {}) }))
    return dictionary
  }
  const refusedWith = (dictionary, code) => assert.throws(() => store.load(dictionary, null, { namespace: 'x_demo_' }), (error) => error.code === 'DICTIONARY_INVALID' && error.details.errors.some((item) => item.code === code))
  refusedWith(secured(null), 'unprotected')
  refusedWith(secured({ kind: 'mask', mask: { rule: 'year-only', unmaskedFor: ['janitor'] } }), 'unknown_role')
  store.load(secured({ kind: 'mask', mask: { rule: 'year-only', unmaskedFor: ['registrar'] } }), null, { namespace: 'x_demo_' })
  const attribute = store.resolve('person').entity.attributes.find((item) => item.name === 'birth_date')
  assert.equal(attribute.protection.mask.rule, 'year-only')
  assert.deepEqual(store.validateDefinition(secured({ kind: 'mask', mask: { rule: 'full', unmaskedFor: ['janitor'] } }).entities[0]).errors.map((item) => item.code), ['unknown_role'])
})

test('a college\'s layer is refused a personal-data attribute with no protection and takes one with a mask; the delivered layer loads as it is (guardrail G-038)', () => {
  const extension = (extra) => ({ extensions: [{ id: 'x_demo_student_ext', target: 'student', attributes: [attr('x_demo_contact_email', 'email', { classification: 'identity', personalData: true, cardinality: 'optional', ...extra })] }] })
  const store = createDictionaryStore({ storage: memory() })
  store.load(makeDictionary(), null, { namespace: 'x_demo_' })
  assert.throws(() => store.appendLayer(extension({})), (error) => error instanceof DictionaryStoreError && error.code === 'DICTIONARY_INVALID' && JSON.stringify(error.details ?? error.message).includes('unprotected'))
  assert.equal(store.current().extensions?.length ?? 0, 0, 'the refused layer was not stored')
  assert.ok(store.appendLayer(extension({ protection: { kind: 'mask', mask: { rule: 'partial-email' } } })).version >= 2)
})
