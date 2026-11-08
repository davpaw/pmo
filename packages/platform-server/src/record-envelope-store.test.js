import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEnvelopeStore, EnvelopeError, MAX_VERSIONS_PER_RECORD, LEGACY_SOURCE } from './record-envelope-store.js'
import { createFileStorage } from './file-storage.js'

const AT = '2026-11-08T10:00:00.000Z'
const memory = () => {
  const map = new Map()
  const storage = { writes: 0, getItem: (key) => map.get(key) ?? null, setItem(key, value) { if (storage.failing) throw new Error('disk full'); storage.writes += 1; map.set(key, String(value)) }, removeItem: (key) => map.delete(key), map }
  return storage
}
const counter = () => { let n = 0; return () => `rec-${++n}` }
const make = (storage = memory(), extra = {}) => ({ storage, store: createEnvelopeStore({ storage, keyFor: (name) => `dataset-${name}-v1`, newId: counter(), now: () => AT, ...extra }) })
const ctx = (extra = {}) => ({ at: AT, sourceSystem: 'registrar export', loadId: 'load-1', ...extra })
const row = (name = 'Ana', extra = {}) => ({ student_id: 'S1', first_name: name, ...extra })
const days = (n) => new Date(Date.parse(AT) + n * 86400000).toISOString()

test('the first write gives a record its whole envelope, and the old reader sees the rows it always saw', () => {
  const { store } = make()
  const done = store.apply('students', [{ key: 'S1', values: row() }], ctx({ actor: { kind: 'person', id: 'steward-1' } }))
  assert.deepEqual([done.created, done.changed, done.unchanged, done.existed], [1, 0, 0, 0])
  const current = store.current('students', 'S1')
  assert.deepEqual({ ...current, values: undefined }, {
    internalId: 'rec-1', version: 1, lifecycle: 'active', createdAt: AT, updatedAt: AT, effectiveFrom: '2026-11-08', effectiveTo: null,
    sourceSystem: 'registrar export', sourceRecordId: 'S1', loadId: 'load-1', supersedes: null, values: undefined,
  })
  assert.deepEqual(store.view('students'), { entity: 'students', version: 1, updatedAt: AT, rows: { S1: row() } })
  assert.throws(() => store.apply('students', [{ key: 'S2', values: row() }], { at: AT }), (error) => error.code === 'SOURCE_REQUIRED')
})

test('a change adds a version, supersedes the old one and overwrites nothing', () => {
  const { store } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  const later = days(3)
  const done = store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: later, loadId: 'load-2', sourceSystem: 'registrar export 2' }))
  assert.deepEqual([done.created, done.changed, done.existed], [0, 1, 1])
  const [first, second] = store.history('students', 'S1')
  assert.equal(first.lifecycle, 'superseded')
  assert.equal(first.values.first_name, 'Ana', 'the old values are still there')
  assert.equal(first.effectiveTo, '2026-11-11')
  assert.equal(second.version, 2)
  assert.equal(second.supersedes, first.internalId)
  assert.equal(second.loadId, 'load-2')
  assert.equal(second.sourceSystem, 'registrar export 2')
  assert.equal(second.createdAt, later)
  assert.equal(store.view('students').rows.S1.first_name, 'Anna')
  assert.equal(store.view('students').version, 2)
})

test('sending the same values again is not a change: no version, no write', () => {
  const { store, storage } = make()
  store.apply('students', [{ key: 'S1', values: row() }], ctx())
  const writes = storage.writes
  const again = store.apply('students', [{ key: 'S1', values: { first_name: 'Ana', student_id: 'S1' } }], ctx({ at: days(1) }))
  assert.deepEqual([again.created, again.changed, again.unchanged, again.existed], [0, 0, 1, 1])
  assert.equal(storage.writes, writes)
  assert.equal(store.history('students', 'S1').length, 1)
  assert.equal(store.view('students').version, 1)
})

test('an as-of read answers from the version in effect, with the start inclusive and the end exclusive', () => {
  const { store } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx({ at: '2026-11-01T09:00:00.000Z' }))
  store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: '2026-11-05T09:00:00.000Z' }))
  assert.equal(store.asOf('students', 'S1', '2026-10-31'), null)
  assert.equal(store.asOf('students', 'S1', '2026-11-01').values.first_name, 'Ana')
  assert.equal(store.asOf('students', 'S1', '2026-11-04').values.first_name, 'Ana')
  assert.equal(store.asOf('students', 'S1', '2026-11-05').values.first_name, 'Anna')
  assert.equal(store.asOf('students', 'S1', '2027-01-01').values.first_name, 'Anna')
})

test('a change on the same day leaves the old version a zero-length interval: it answers no as-of read but stays in the history', () => {
  const { store } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx({ at: '2026-11-08T08:00:00.000Z' }))
  store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: '2026-11-08T17:00:00.000Z' }))
  assert.equal(store.asOf('students', 'S1', '2026-11-08').values.first_name, 'Anna')
  assert.equal(store.history('students', 'S1').length, 2)
  assert.equal(store.history('students', 'S1')[0].createdAt, '2026-11-08T08:00:00.000Z')
})

test('a change cannot take effect before the version it replaces', () => {
  const { store, storage } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx({ at: days(5) }))
  const writes = storage.writes
  assert.throws(() => store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(1) })), /before the version it replaces/)
  assert.equal(storage.writes, writes)
  assert.equal(store.view('students').rows.S1.first_name, 'Ana')
})

test('a voided record is kept, never read, and a later write continues its numbering', () => {
  const { store } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  const voided = store.void('students', 'S1', { at: days(1), actor: { kind: 'person', id: 'admin-1' } })
  assert.equal(voided.action, 'voided')
  assert.equal(store.current('students', 'S1'), null)
  assert.equal('S1' in store.view('students').rows, false)
  assert.equal(store.asOf('students', 'S1', '2026-11-09'), null)
  const kept = store.history('students', 'S1')
  assert.deepEqual([kept.length, kept[0].lifecycle, kept[0].values.first_name], [1, 'voided', 'Ana'])
  assert.throws(() => store.void('students', 'S1', { at: days(2) }), (error) => error.code === 'NOT_FOUND')
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx({ at: days(3) }))
  const again = store.current('students', 'S1')
  assert.deepEqual([again.version, again.supersedes], [2, kept[0].internalId])
  assert.equal(store.stats('students').voided, 1)
})

test('a lost update is refused, not merged: nothing is written when the version read is stale', () => {
  const { store, storage } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(1) }))
  const writes = storage.writes
  assert.throws(() => store.apply('students', [{ key: 'S1', values: row('Annie'), expectedVersion: 1 }], ctx({ at: days(2) })), (error) => error instanceof EnvelopeError && error.code === 'VERSION_CONFLICT' && error.details.actual === 2)
  assert.throws(() => store.void('students', 'S1', { at: days(2), expectedVersion: 1 }), (error) => error.code === 'VERSION_CONFLICT')
  assert.equal(storage.writes, writes)
  assert.equal(store.view('students').rows.S1.first_name, 'Anna')
  assert.equal(store.apply('students', [{ key: 'S1', values: row('Annie'), expectedVersion: 2 }], ctx({ at: days(2) })).changed, 1)
})

test('a conflict in the middle of a batch writes none of the batch', () => {
  const { store, storage } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }, { key: 'S2', values: row('Ben', { student_id: 'S2' }) }], ctx())
  const writes = storage.writes
  assert.throws(() => store.apply('students', [{ key: 'S1', values: row('Anna') }, { key: 'S2', values: row('Bo'), expectedVersion: 9 }], ctx({ at: days(1) })), (error) => error.code === 'VERSION_CONFLICT')
  assert.equal(storage.writes, writes)
  assert.equal(store.view('students').rows.S1.first_name, 'Ana')
})

test('two writers on one storage: the second works from what the first wrote and a stale read is refused', () => {
  const storage = memory()
  const locks = []
  storage.withLock = (key, work) => { locks.push(key); return work() }
  const a = make(storage).store
  const b = createEnvelopeStore({ storage, keyFor: (name) => `dataset-${name}-v1`, newId: () => `b-${Math.random()}`, now: () => AT })
  a.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  a.view('students') // a now holds version 1
  b.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(1) }))
  assert.throws(() => a.apply('students', [{ key: 'S1', values: row('Annie'), expectedVersion: 1 }], ctx({ at: days(2) })), (error) => error.code === 'VERSION_CONFLICT')
  a.apply('students', [{ key: 'S1', values: row('Annie') }], ctx({ at: days(2) }))
  assert.deepEqual(a.history('students', 'S1').map((item) => item.values.first_name), ['Ana', 'Anna', 'Annie'])
  assert.ok(locks.length >= 3 && locks.every((key) => key === 'dataset-students-v1'))
})

test('a document written before this step reads as it is, gains the envelope on the first write, and loses nothing', () => {
  const storage = memory()
  const legacy = { entity: 'students', version: 3, updatedAt: '2026-10-01T08:00:00.000Z', rows: { S1: row('Ana'), S2: row('Ben', { student_id: 'S2' }) } }
  storage.map.set('dataset-students-v1', JSON.stringify(legacy))
  const { store } = make(storage)
  assert.deepEqual(store.view('students'), legacy, 'read through the old interface before any write')
  const before = store.current('students', 'S1')
  assert.deepEqual([before.version, before.sourceSystem, before.migrated, before.internalId], [1, LEGACY_SOURCE, false, null])
  assert.equal(store.stats('students').enveloped, false)
  assert.equal(storage.writes, 0, 'reading wrote nothing')

  store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: '2026-11-08T09:00:00.000Z' }))
  const doc = JSON.parse(storage.map.get('dataset-students-v1'))
  assert.equal(doc.version, 4)
  assert.deepEqual(Object.keys(doc.rows).sort(), ['S1', 'S2'])
  assert.deepEqual(doc.rows.S2, legacy.rows.S2, 'the untouched row is byte for byte what it was')
  const untouched = store.current('students', 'S2')
  assert.deepEqual([untouched.version, untouched.sourceSystem, untouched.sourceRecordId, untouched.loadId.startsWith('migration:'), untouched.effectiveFrom], [1, LEGACY_SOURCE, 'S2', true, '2026-10-01'])
  assert.equal(untouched.createdAt, legacy.updatedAt)
  const [v1, v2] = store.history('students', 'S1')
  assert.deepEqual([v1.values.first_name, v1.sourceSystem, v2.values.first_name, v2.supersedes === v1.internalId], ['Ana', LEGACY_SOURCE, 'Anna', true])
})

test('migration is idempotent: a second pass, or a restart, gives every row the same internal id', () => {
  const storage = memory()
  storage.map.set('dataset-students-v1', JSON.stringify({ entity: 'students', version: 1, updatedAt: AT, rows: { S1: row() } }))
  const { store } = make(storage)
  store.apply('students', [{ key: 'S2', values: row('Ben', { student_id: 'S2' }) }], ctx())
  const id = store.current('students', 'S1').internalId
  store.reload()
  const again = createEnvelopeStore({ storage, keyFor: (name) => `dataset-${name}-v1`, newId: counter(), now: () => AT })
  again.apply('students', [{ key: 'S2', values: row('Ben', { student_id: 'S2' }) }], ctx({ at: days(1) }))
  assert.equal(again.current('students', 'S1').internalId, id)
  assert.equal(again.stats('students').current, 2)
})

test('every version survives a restart, on real files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'envelope-'))
  const open = () => createEnvelopeStore({ storage: createFileStorage({ dir }), keyFor: (name) => `dataset-${name}-v1`, newId: counter(), now: () => AT })
  const first = open()
  first.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  first.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(2) }))
  first.void('students', 'S1', { at: days(3) })
  const second = open()
  assert.deepEqual(second.history('students', 'S1').map((item) => [item.version, item.lifecycle, item.values.first_name]), [[1, 'superseded', 'Ana'], [2, 'voided', 'Anna']])
  assert.equal(second.current('students', 'S1'), null)
  assert.equal(second.view('students').version, 3)
})

test('a failed write leaves the held data and the stored data as they were, and the next write works', () => {
  const { store, storage } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  const stored = storage.map.get('dataset-students-v1')
  storage.failing = true
  assert.throws(() => store.apply('students', [{ key: 'S1', values: row('Anna') }, { key: 'S2', values: row('Ben', { student_id: 'S2' }) }], ctx({ at: days(1) })), /disk full/)
  assert.throws(() => store.void('students', 'S1', { at: days(1) }), /disk full/)
  storage.failing = false
  assert.equal(storage.map.get('dataset-students-v1'), stored)
  assert.deepEqual(store.view('students').rows, { S1: row('Ana') })
  assert.equal(store.history('students', 'S1').length, 1)
  assert.equal(store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(1) })).changed, 1)
})

test('an unreadable document stops the store rather than starting empty', () => {
  const storage = memory()
  storage.map.set('dataset-students-v1', '{not json')
  assert.throws(() => make(storage).store.view('students'), (error) => error.code === 'STORE_UNREADABLE')
})

test('history is bounded: the oldest versions fold into a tombstone note and the current and latest superseded versions are kept', () => {
  const { store } = make()
  const total = MAX_VERSIONS_PER_RECORD + 6
  for (let index = 0; index < total; index += 1) {
    store.apply('students', [{ key: 'S1', values: row(`Name${index}`) }], ctx({ at: days(index) }))
  }
  const kept = store.history('students', 'S1')
  const note = kept[0]
  assert.equal(note.compacted, true)
  assert.equal(note.fromVersion, 1)
  assert.ok(note.count >= total - MAX_VERSIONS_PER_RECORD, 'at least the versions over the bound were folded')
  const versions = kept.filter((item) => item.lifecycle)
  assert.equal(kept.length <= MAX_VERSIONS_PER_RECORD + 1, true)
  assert.equal(store.current('students', 'S1').version, total)
  assert.equal(versions.at(-2).version, total - 1, 'the latest superseded version is kept')
  assert.equal(versions.at(-2).values.first_name, `Name${total - 2}`)
  assert.equal(note.count + versions.length, total, 'every version is either kept or counted in the note')
  assert.equal(store.asOf('students', 'S1', days(total - 1).slice(0, 10)).version, total)
  assert.equal(store.asOf('students', 'S1', days(0).slice(0, 10)), null, 'a folded version no longer answers')
  assert.equal(store.stats('students').compactedNotes, 1)
})

test('audit entries name the collection, the internal record id and the version, never a business key or a value', () => {
  const entries = []
  const { store } = make(memory(), { audit: { append: (entry) => entries.push(entry) } })
  const secret = { student_id: 'KEY-90210', first_name: 'SECRET-VALUE-77', email: 'private@college.edu' }
  store.apply('students', [{ key: 'KEY-90210', values: secret }], ctx({ actor: { kind: 'person', id: 'steward-1' } }))
  store.apply('students', [{ key: 'KEY-90210', values: { ...secret, first_name: 'ANOTHER-SECRET' } }], ctx({ at: days(1), actor: { kind: 'person', id: 'steward-1' } }))
  store.void('students', 'KEY-90210', { at: days(2), actor: { kind: 'person', id: 'admin-1' } })
  assert.equal(entries.length, 3)
  assert.deepEqual(entries.map((entry) => entry.event.payload.changes[0].action), ['created', 'changed', 'voided'])
  assert.deepEqual(entries.map((entry) => entry.event.payload.changes[0].version), [1, 2, 2])
  assert.ok(entries.every((entry) => entry.event.payload.changes[0].recordId.startsWith('rec-')))
  assert.deepEqual(entries.map((entry) => entry.event.actor), [{ kind: 'person', id: 'steward-1' }, { kind: 'person', id: 'steward-1' }, { kind: 'person', id: 'admin-1' }])
  assert.doesNotMatch(JSON.stringify(entries), /KEY-90210|SECRET-VALUE|ANOTHER-SECRET|private@college/)
})

test('a large batch is audited by one bounded entry that says how many changes it left out', () => {
  const entries = []
  const { store } = make(memory(), { audit: { append: (entry) => entries.push(entry) } })
  store.apply('students', Array.from({ length: 250 }, (_, index) => ({ key: `S${index}`, values: row(`N${index}`) })), ctx())
  assert.equal(entries.length, 1)
  assert.equal(entries[0].event.payload.changes.length, 200)
  assert.equal(entries[0].event.payload.truncated, 50)
})

test('what a read returns is a copy: changing it changes nothing the store holds', () => {
  const { store } = make()
  store.apply('students', [{ key: 'S1', values: row('Ana') }], ctx())
  store.apply('students', [{ key: 'S1', values: row('Anna') }], ctx({ at: days(1) }))
  const current = store.current('students', 'S1')
  current.values.first_name = 'Tampered'
  current.version = 99
  store.history('students', 'S1')[0].values.first_name = 'Tampered'
  store.asOf('students', 'S1', '2026-11-08').values.first_name = 'Tampered'
  assert.equal(store.current('students', 'S1').values.first_name, 'Anna')
  assert.equal(store.current('students', 'S1').version, 2)
  assert.equal(store.history('students', 'S1')[0].values.first_name, 'Ana')
})

test('one record is written once in a batch, and a reserved or empty business key is refused', () => {
  const { store, storage } = make()
  const writes = storage.writes
  assert.throws(() => store.apply('students', [{ key: 'S1', values: row('Ana') }, { key: 'S1', values: row('Anna') }], ctx()), (error) => error.code === 'DUPLICATE_KEY')
  for (const key of ['__proto__', 'constructor', 'prototype', '']) {
    assert.throws(() => store.apply('students', [{ key, values: row() }], ctx()), (error) => error.code === 'KEY_INVALID', JSON.stringify(key))
  }
  assert.equal(storage.writes, writes)
  assert.equal(Object.keys(store.view('students').rows).length, 0)
  assert.equal({}.polluted, undefined)
})
