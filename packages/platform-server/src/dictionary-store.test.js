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
})
