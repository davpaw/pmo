import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { createFileStorage, createPlatformStorage } from './file-storage.js'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { StorageStartError, openPlatformStorage } from './storage-select.js'
import { migratePilotFileStores } from './file-store-migration.js'
import { fileMigrationFixture } from './file-store-migration-fixture.js'
import { createHarness } from './test-harness.js'
import { createAuditLog } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'
import {
  RECORD_KEY_ENV, RETIRED_RECORD_KEYS_ENV, RecordKeyError, SEALED_PREFIX, applyRecordEncryption, createRecordKeyring, createSealedStorage, isSealed,
  keyringFromEnvironment, openSealedRecord, parseRecordKey, recordKeyPolicy, resealRecords, sealingStatus,
} from './record-encryption.js'

const STANDIN = new URL('./standin-driver.js', import.meta.url).href
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-records-'))
const newKey = (id) => ({ id, key: randomBytes(32) })
const keyText = ({ id, key }) => `${id}:${key.toString('base64')}`
const envWith = (active, retired = [], extra = {}) => ({ [RECORD_KEY_ENV]: keyText(active), ...(retired.length ? { [RETIRED_RECORD_KEYS_ENV]: retired.map(keyText).join(',') } : {}), ...extra })
const PRODUCTION = { NODE_ENV: 'production', HIGHERED_INSTITUTION_ID: 'record-test-college', HIGHERED_INSTITUTION_NAME: 'Record Test College' }
const RECORD = JSON.stringify([{ id: 'r1', studentId: 'S1000001', name: 'Ada Lovelace', gpa: 3.91 }])
const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true }).map((name) => path.join(dir, name)).filter((file) => fs.statSync(file).isFile())
const disk = (dir) => filesUnder(dir).map((file) => fs.readFileSync(file, 'utf8')).join('\n')

const postgres = (t) => {
  const connection = createSyncConnection({ driver: STANDIN, config: { file: path.join(tempDir(), 'platform.db') }, timeoutMs: 20_000 })
  t.after(() => connection.close())
  return { connection, storage: createPlatformPostgresStorage({ connection, migrate: true }) }
}

test('a record key is <id>:<32 bytes>; errors never contain the key, and the keyring describes itself by ids only', () => {
  const key = newKey('k2026a')
  assert.equal(parseRecordKey(keyText(key)).id, 'k2026a')
  assert.ok(parseRecordKey(`k2026a:${key.key.toString('base64url')}`).key.equals(key.key))
  const short = `k1:${randomBytes(16).toString('base64')}`
  assert.throws(() => parseRecordKey(short), (error) => error instanceof RecordKeyError && !error.message.includes(short.slice(3)))
  assert.throws(() => parseRecordKey(key.key.toString('base64')), /key id/)
  assert.throws(() => createRecordKeyring({ active: key, retired: [{ ...newKey('k2026a') }] }), /listed twice/)
  const keyring = keyringFromEnvironment(envWith(key, [newKey('k2025b')]))
  assert.deepEqual(JSON.parse(JSON.stringify(keyring)), { activeKeyId: 'k2026a', retiredKeyIds: ['k2025b'] })
  assert.ok(!JSON.stringify(keyring).includes(key.key.toString('base64')))
  assert.equal(keyringFromEnvironment({}), null)
  assert.throws(() => keyringFromEnvironment({ [RETIRED_RECORD_KEYS_ENV]: keyText(newKey('old')) }), /active key/)
})

for (const [name, open] of [['file store', () => ({ records: createFileStorage({ dir: tempDir() }) })], ['postgres', (t) => postgres(t).storage]]) {
  test(`${name}: a sealed record is unreadable in the store and reads back through the platform; a moved or changed value does not open`, (t) => {
    const stores = open(t)
    const keyring = createRecordKeyring({ active: newKey('k1') })
    const sealed = createSealedStorage(stores.records, keyring)
    sealed.setItem('students-v1', RECORD)
    const raw = stores.records.getItem('students-v1')
    assert.ok(raw.startsWith(`${SEALED_PREFIX}k1:`))
    assert.doesNotMatch(raw, /Ada|S1000001|3\.91/)
    assert.equal(sealed.getItem('students-v1'), RECORD)
    // Two writes of the same value differ (fresh nonce).
    sealed.setItem('copy-v1', RECORD)
    assert.notEqual(stores.records.getItem('copy-v1').split(':').at(-1), raw.split(':').at(-1))
    // Moved to another key: the additional data binds it to its own key.
    stores.records.setItem('other-v1', raw)
    assert.throws(() => sealed.getItem('other-v1'), (error) => error.code === 'RECORD_SEAL_BROKEN')
    // Changed: the tag fails.
    const parts = raw.split(':')
    parts[4] = Buffer.from(Buffer.from(parts[4], 'base64url').map((byte, i) => (i === 0 ? byte ^ 1 : byte))).toString('base64url')
    stores.records.setItem('tampered-v1', parts.join(':'))
    assert.throws(() => sealed.getItem('tampered-v1'), (error) => error.code === 'RECORD_SEAL_BROKEN')
    // A value in clear could have been written by anyone with access to the store, so it is refused.
    stores.records.setItem('planted-v1', RECORD)
    assert.throws(() => sealed.getItem('planted-v1'), (error) => error.code === 'RECORD_NOT_SEALED')
    // Without the key the value is unreadable.
    assert.throws(() => createSealedStorage(stores.records, createRecordKeyring({ active: newKey('k2') })).getItem('students-v1'), (error) => error.code === 'RECORD_KEY_UNKNOWN')
    assert.throws(() => createSealedStorage(stores.records, createRecordKeyring({ active: newKey('k1') })).getItem('students-v1'), (error) => error.code === 'RECORD_SEAL_BROKEN')
  })
}

test('the platform writes people\'s records sealed: nothing personal is readable in the data directory', async () => {
  const dir = tempDir()
  createHarness({ dir }) // seeds the caseload assignments in clear, as an existing pilot store would hold them
  const opened = openPlatformStorage({ env: envWith(newKey('k1')), root: dir })
  assert.equal(opened.encryption.encrypted, true)
  assert.ok(opened.encryption.sweep.sealed >= 1, 'the start-up sweep sealed the records that were in clear')
  const h = createHarness({ dir, assignments: [], apiOptions: { storage: opened.storage } })
  const response = await h.call('student-1', 'POST', '/v1/academics/academic-plan', { body: { goal: 'Change program', rationale: 'Review my plan', payload: { program: 'Computational Linguistics' } } })
  assert.equal(response.status, 202)
  assert.equal(h.api.proposals.get(response.body.proposal.id).steps[0].payload.program, 'Computational Linguistics')
  const recordFiles = filesUnder(path.join(dir, 'records')).filter((file) => !file.endsWith('probe.json'))
  assert.ok(recordFiles.length >= 2)
  for (const file of recordFiles) assert.ok(isSealed(fs.readFileSync(file, 'utf8')), path.basename(file))
  assert.doesNotMatch(disk(path.join(dir, 'records')), /Computational Linguistics|S1000001|advisor-1/)
  assert.deepEqual(sealingStatus(createPlatformStorage({ root: dir }).records).clear, 0)
})

test('rotating the key leaves every record readable, and a backup taken before the rotation restores with the retired key', () => {
  const dir = tempDir()
  const first = newKey('k2026a')
  const second = newKey('k2026b')
  const opened = openPlatformStorage({ env: envWith(first), root: dir })
  for (const name of ['students-v1', 'grades-v1', 'aid-v1']) opened.storage.records.setItem(name, `${RECORD}${name}`)
  const backup = tempDir()
  fs.cpSync(dir, backup, { recursive: true })

  // Rotate: the new key is active, the old one retired. Start re-seals everything under the new key.
  const rotated = openPlatformStorage({ env: envWith(second, [first]), root: dir })
  assert.equal(rotated.encryption.sweep.resealed, 3)
  assert.deepEqual(sealingStatus(createPlatformStorage({ root: dir }).records).byKey, { k2026b: 3 })
  for (const name of ['students-v1', 'grades-v1', 'aid-v1']) assert.equal(rotated.storage.records.getItem(name), `${RECORD}${name}`)
  // Once re-sealed, the old key is no longer needed for the live store.
  assert.equal(openPlatformStorage({ env: envWith(second), root: dir }).storage.records.getItem('aid-v1'), `${RECORD}aid-v1`)

  // Restore the backup over the live store: with the retired key kept, it opens and is re-sealed at start.
  fs.rmSync(dir, { recursive: true, force: true })
  fs.cpSync(backup, dir, { recursive: true })
  const before = disk(path.join(dir, 'records'))
  // Without the retired key the start is refused and nothing is overwritten.
  assert.throws(() => openPlatformStorage({ env: envWith(second), root: dir }), (error) => error instanceof StorageStartError && /k2026a/.test(error.message) && /nothing was overwritten/.test(error.message))
  assert.equal(disk(path.join(dir, 'records')), before)
  const restored = openPlatformStorage({ env: envWith(second, [first]), root: dir })
  assert.equal(restored.encryption.sweep.resealed, 3)
  for (const name of ['students-v1', 'grades-v1', 'aid-v1']) assert.equal(restored.storage.records.getItem(name), `${RECORD}${name}`)
})

test('rotation in Postgres re-seals row by row while both keys open, and a dry run changes nothing', (t) => {
  const { storage } = postgres(t)
  // A keyring with the old key retired opens both while the sweep runs.
  const oldKey = newKey('k1')
  const sealedOld = createSealedStorage(storage.records, createRecordKeyring({ active: oldKey }))
  for (let i = 0; i < 5; i += 1) sealedOld.setItem(`r${i}-v1`, `${RECORD}${i}`)
  const rotating = createRecordKeyring({ active: newKey('k2'), retired: [oldKey] })
  const dry = resealRecords(storage.records, rotating, { dryRun: true })
  assert.deepEqual({ resealed: dry.resealed, dryRun: dry.dryRun }, { resealed: 5, dryRun: true })
  assert.deepEqual(sealingStatus(storage.records).byKey, { k1: 5 })
  const view = createSealedStorage(storage.records, rotating)
  const partial = resealRecords({ ...storage.records, keys: () => ['r0-v1', 'r1-v1'] }, rotating)
  assert.equal(partial.resealed, 2)
  // Mid-rotation, every record opens: two under the new key, three under the retired one.
  for (let i = 0; i < 5; i += 1) assert.equal(view.getItem(`r${i}-v1`), `${RECORD}${i}`)
  assert.deepEqual(sealingStatus(storage.records).byKey, { k1: 3, k2: 2 })
  assert.equal(resealRecords(storage.records, rotating).resealed, 3)
  assert.deepEqual(sealingStatus(storage.records).byKey, { k2: 5 })
})

test('outside local mode the server does not start without a record key; local mode warns, unless records are already sealed', () => {
  assert.deepEqual(recordKeyPolicy({ env: PRODUCTION }).problems.length, 1)
  assert.equal(recordKeyPolicy({ env: {}, host: '0.0.0.0' }).problems.length, 1)
  assert.match(recordKeyPolicy({ env: {} }).warning, /in clear/)
  assert.throws(() => openPlatformStorage({ env: PRODUCTION, root: tempDir() }), (error) => error instanceof StorageStartError && error.message.includes(RECORD_KEY_ENV))
  assert.throws(() => openPlatformStorage({ env: { PLATFORM_HOST: '10.0.0.5' }, root: tempDir() }), StorageStartError)
  // Column keys (step 3.10.17) are their own requirement; this start uses a dictionary with no protected columns.
  const production = openPlatformStorage({ env: envWith(newKey('k1'), [], PRODUCTION), root: tempDir(), dictionary: { entities: [] } })
  assert.equal(production.encryption.encrypted, true)

  const dir = tempDir()
  const local = openPlatformStorage({ env: {}, root: dir })
  assert.equal(local.encryption.encrypted, false)
  assert.match(local.encryption.warning, /in clear/)
  openPlatformStorage({ env: envWith(newKey('k1')), root: dir }).storage.records.setItem('students-v1', RECORD)
  assert.throws(() => openPlatformStorage({ env: {}, root: dir }), (error) => error instanceof StorageStartError && /sealed record/.test(error.message))
  // A malformed key stops the start without echoing it.
  const bad = `k1:${'A'.repeat(20)}`
  assert.throws(() => openPlatformStorage({ env: { [RECORD_KEY_ENV]: bad }, root: tempDir() }), (error) => error instanceof StorageStartError && !error.message.includes('A'.repeat(20)))
  // Opening the stores as stored (the migration) skips the policy and the sweep.
  assert.equal(openPlatformStorage({ env: PRODUCTION, root: tempDir(), recordEncryption: false }).encryption, null)
})

test('applyRecordEncryption seals the ledger with the record key, leaves the policy store as it was and keeps the failure state', () => {
  const dir = tempDir()
  const storage = createPlatformStorage({ root: dir })
  storage.ledger.setItem('audit-v1', '[]')
  const result = applyRecordEncryption(storage, { env: envWith(newKey('k1')) })
  assert.equal(result.encrypted, true)
  assert.ok(isSealed(fs.readFileSync(path.join(dir, 'ledger', 'audit-v1.json'), 'utf8')), 'the ledger is sealed on disk')
  assert.equal(storage.ledger.getItem('audit-v1'), '[]', 'and opens to the plain value')
  assert.equal(storage.records.sealing.activeKeyId, 'k1')
  assert.equal(storage.failed(), null)
  assert.equal(storage.recover(), true)
  assert.ok(!storage.records.keys().includes('probe'))
})

test('the file-store migration copies sealed records unchanged and verifies their history with the record keys', async (t) => {
  const { sourceRoot } = await fileMigrationFixture(t)
  const key = newKey('k1')
  openPlatformStorage({ env: envWith(key), root: sourceRoot }) // the pilot store was encrypted before the move
  const keyring = keyringFromEnvironment(envWith(key))
  const { storage: destination } = postgres(t)
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: true }), (error) => error.code === 'RECORD_KEY_REQUIRED')
  const report = migratePilotFileStores({ sourceRoot, destination, dryRun: false, keyring })
  assert.equal(report.proposals.after, report.proposals.before)
  assert.ok(report.proposals.before >= 1)
  const raw = destination.records.getItem('proposals-v1')
  assert.ok(isSealed(raw))
  assert.equal(raw, fs.readFileSync(path.join(sourceRoot, 'records', 'proposals-v1.json'), 'utf8'))
  assert.ok(Array.isArray(JSON.parse(openSealedRecord(keyring, 'records', 'proposals-v1', raw))))
})

const ledgerEvent = (type) => createEvent({ type, entityRefs: [{ type: 'person', id: 'student-1' }], actor: { kind: 'person', id: 'student-1' }, at: '2026-10-19T12:00:00.000Z', payload: {} })

test('the sealed audit ledger keeps its chain: entries written before and after sealing verify together, and no identifier is readable on disk (7.10.54)', () => {
  const dir = tempDir()
  const key = newKey('k1')
  const before = createPlatformStorage({ root: dir })
  const log = createAuditLog({ storage: before.ledger, key: 'audit-v1' })
  log.append({ event: ledgerEvent('consent.granted') })
  assert.ok(fs.readFileSync(path.join(dir, 'ledger', 'audit-v1.json'), 'utf8').includes('student-1'), 'written in clear before sealing')
  const opened = openPlatformStorage({ env: envWith(key), root: dir })
  const sealedLog = createAuditLog({ storage: opened.storage.ledger, key: 'audit-v1' })
  sealedLog.append({ event: ledgerEvent('consent.revoked') })
  assert.equal(sealedLog.verify().valid, true)
  assert.equal(JSON.parse(opened.storage.ledger.getItem('audit-v1')).length, 2)
  for (const file of fs.readdirSync(path.join(dir, 'ledger'))) {
    const raw = fs.readFileSync(path.join(dir, 'ledger', file), 'utf8')
    assert.ok(isSealed(raw) && !raw.includes('student-1'), file)
  }
  opened.close()
  const again = openPlatformStorage({ env: envWith(key), root: dir })
  assert.equal(createAuditLog({ storage: again.storage.ledger, key: 'audit-v1' }).verify().valid, true)
  again.close()
})

test('a ledger sealed under a key that is not configured stops the start and names the key; nothing is overwritten (7.10.54)', () => {
  const dir = tempDir()
  openPlatformStorage({ env: envWith(newKey('k2026a')), root: dir }).storage.ledger.setItem('audit-v1', '[]')
  const file = path.join(dir, 'ledger', 'audit-v1.json')
  const stored = fs.readFileSync(file, 'utf8')
  assert.throws(() => openPlatformStorage({ env: envWith(newKey('k2026b')), root: dir }), (error) => error instanceof StorageStartError && /k2026a/.test(error.message) && /audit ledger/.test(error.message))
  assert.equal(fs.readFileSync(file, 'utf8'), stored)
  assert.throws(() => openPlatformStorage({ env: {}, root: dir }), (error) => error instanceof StorageStartError && /RECORD_KEY|sealed/.test(error.message))
})
