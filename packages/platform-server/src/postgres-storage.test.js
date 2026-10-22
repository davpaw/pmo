import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { createAuditLog } from '@highered/demo-state'
import { createFileStorage, createPlatformStorage } from './file-storage.js'
import { MIGRATIONS, createPlatformPostgresStorage, migratePostgres } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { createPlatformStorageFromEnvironment } from './storage-select.js'

const STANDIN = new URL('./standin-driver.js', import.meta.url).href
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-pg-'))
const event = (id) => ({ schemaVersion: '2026-10-17.event.v1', id, type: 'test.happened', entityRefs: [], actor: { kind: 'system', id: 'x' }, at: '2026-10-18T12:00:00.000Z', causedBy: null, policyVersions: [], payload: {} })

const openDatabase = (file, options = {}) => {
  const connection = createSyncConnection({ driver: STANDIN, config: { file, ...options.config }, timeoutMs: 20_000 })
  const stores = createPlatformPostgresStorage({ connection, migrate: options.migrate ?? true, lockWaitMs: options.lockWaitMs })
  return { connection, stores }
}
const freshDatabase = (options) => openDatabase(path.join(tempDir(), 'platform.db'), options)

// The same behaviour is required of the file store and of Postgres.
const implementations = [
  ['file store', () => ({ storage: createFileStorage({ dir: tempDir() }), close() {} })],
  ['postgres', () => { const { connection, stores } = freshDatabase(); return { storage: stores.records, close: () => connection.close() } }],
]

for (const [name, make] of implementations) {
  test(`${name}: values round-trip, missing keys read as null, keys are listed and removed`, () => {
    const { storage, close } = make()
    try {
      assert.equal(storage.getItem('nothing'), null)
      storage.setItem('audit-v1', '[1,2,3]')
      storage.setItem('audit-v1', `it's "quoted"; DROP TABLE platform_kv; --`)
      storage.setItem('other-v1', 'x')
      assert.equal(storage.getItem('audit-v1'), `it's "quoted"; DROP TABLE platform_kv; --`)
      assert.deepEqual(storage.keys().filter((key) => key !== 'probe').sort(), ['audit-v1', 'other-v1'])
      storage.removeItem('other-v1')
      storage.removeItem('other-v1')
      assert.equal(storage.getItem('other-v1'), null)
    } finally { close() }
  })

  test(`${name}: a key can never name a path or reach SQL`, () => {
    const { storage, close } = make()
    try {
      for (const key of ['../escape', '..', 'a/b', "x'; DROP TABLE platform_kv; --", 'A-upper', '', 'x\u0000y', 'a'.repeat(200)]) {
        assert.throws(() => storage.setItem(key, 'x'), RangeError, key)
        assert.throws(() => storage.getItem(key), RangeError, key)
        assert.throws(() => storage.withLock(key, () => 1), RangeError, key)
      }
    } finally { close() }
  })

  test(`${name}: withLock returns the result and a nested request for the same key does not wait`, () => {
    const { storage, close } = make()
    try {
      const result = storage.withLock('audit-v1', () => storage.withLock('audit-v1', () => { storage.setItem('audit-v1', 'inside'); return 7 }))
      assert.equal(result, 7)
      assert.equal(storage.getItem('audit-v1'), 'inside')
    } finally { close() }
  })
}

test('postgres: three stores are separate and share one failure state', () => {
  const { connection, stores } = freshDatabase()
  try {
    stores.ledger.setItem('audit-v1', 'a')
    stores.records.setItem('consent-v1', 'c')
    stores.policy.setItem('policy-registry-v1', 'p')
    assert.deepEqual(stores.ledger.keys(), ['audit-v1'])
    assert.deepEqual(stores.records.keys(), ['consent-v1'])
    assert.deepEqual(stores.policy.keys(), ['policy-registry-v1'])
    assert.equal(stores.records.getItem('audit-v1'), null)
    assert.equal(stores.failed(), null)
    assert.equal(stores.kind, 'postgres')
  } finally { connection.close() }
})

test('postgres: values survive a restart', () => {
  const file = path.join(tempDir(), 'platform.db')
  const first = openDatabase(file)
  first.stores.records.setItem('consent-v1', '{"a":1}')
  first.connection.close()
  const second = openDatabase(file, { migrate: false })
  try {
    assert.equal(second.stores.records.getItem('consent-v1'), '{"a":1}')
  } finally { second.connection.close() }
})

test('postgres: a failed write keeps the old value, is remembered, and recover proves the database writes again', () => {
  const file = path.join(tempDir(), 'platform.db')
  const real = createSyncConnection({ driver: STANDIN, config: { file } })
  let failWrites = false
  const flaky = {
    query: (sql, params) => {
      if (failWrites && /INSERT INTO platform_kv/.test(sql)) throw Object.assign(new Error('disk full'), { code: '53100' })
      return real.query(sql, params)
    },
    close: () => real.close(),
  }
  const stores = createPlatformPostgresStorage({ connection: flaky, migrate: true })
  try {
    stores.ledger.setItem('ledger-x', 'old')
    failWrites = true
    assert.throws(() => stores.ledger.setItem('ledger-x', 'new'), /disk full/)
    assert.equal(stores.ledger.getItem('ledger-x'), 'old')
    assert.equal(stores.ledger.failed.code, '53100')
    assert.equal(stores.failed().code, '53100')
    assert.equal(stores.recover(), false)
    assert.ok(stores.failed())
    failWrites = false
    assert.equal(stores.recover(), true)
    assert.equal(stores.failed(), null)
  } finally { stores.close() }
})

test('postgres: when the work inside withLock throws, its writes are rolled back', () => {
  const { connection, stores } = freshDatabase()
  try {
    stores.ledger.setItem('audit-v1', 'before')
    assert.throws(() => stores.ledger.withLock('audit-v1', () => { stores.ledger.setItem('audit-v1', 'half'); throw new Error('boom') }), /boom/)
    assert.equal(stores.ledger.getItem('audit-v1'), 'before')
    stores.ledger.withLock('audit-v1', () => stores.ledger.setItem('audit-v1', 'after'))
    assert.equal(stores.ledger.getItem('audit-v1'), 'after')
  } finally { connection.close() }
})

test('postgres: a second holder of the same lock waits a bounded time, then gives up', () => {
  const file = path.join(tempDir(), 'platform.db')
  const first = openDatabase(file)
  const second = openDatabase(file, { migrate: false, config: { busyMs: 150 }, lockWaitMs: 150 })
  try {
    first.stores.ledger.withLock('audit-v1', () => {
      assert.throws(() => second.stores.ledger.withLock('audit-v1', () => 1), /Timed out waiting for the audit-v1 lock/)
    })
    assert.equal(second.stores.ledger.withLock('audit-v1', () => 'free again'), 'free again')
  } finally { first.connection.close(); second.connection.close() }
})

test('postgres: the hash-chained audit log survives a restart and still detects tampering in the database', () => {
  const file = path.join(tempDir(), 'platform.db')
  const first = openDatabase(file)
  const log = createAuditLog({ storage: first.stores.ledger, key: 'audit-v1' })
  log.append({ event: event('e1') })
  log.append({ event: event('e2') })
  first.connection.close()

  const second = openDatabase(file, { migrate: false })
  try {
    const restarted = createAuditLog({ storage: second.stores.ledger, key: 'audit-v1' })
    assert.equal(restarted.verify().valid, true)
    assert.equal(restarted.entries().length, 2)
    restarted.append({ event: event('e3') })
    assert.equal(createAuditLog({ storage: second.stores.ledger, key: 'audit-v1' }).verify().valid, true)

    second.connection.query('UPDATE platform_kv SET value = replace(value, $1, $2) WHERE store = $3 AND key = $4', ['"e2"', '"forged"', 'ledger', 'audit-v1'])
    const tampered = createAuditLog({ storage: second.stores.ledger, key: 'audit-v1' }).verify()
    assert.equal(tampered.valid, false)
    assert.equal(tampered.firstBreak.seq, 2)
  } finally { second.connection.close() }
})

test('postgres: two processes appending to the audit chain at once cannot interleave an append', async () => {
  const file = path.join(tempDir(), 'platform.db')
  const seed = openDatabase(file)
  seed.connection.close()

  const each = 12
  const script = `
    const [demoState, adapter, bridge] = await Promise.all([
      import(${JSON.stringify(import.meta.resolve('@highered/demo-state'))}),
      import(${JSON.stringify(new URL('./postgres-storage.js', import.meta.url).href)}),
      import(${JSON.stringify(new URL('./sync-connection.js', import.meta.url).href)}),
    ])
    const [tag, file, count, driver] = process.argv.slice(1)
    const connection = bridge.createSyncConnection({ driver, config: { file }, timeoutMs: 30000 })
    const stores = adapter.createPlatformPostgresStorage({ connection })
    const log = demoState.createAuditLog({ storage: stores.ledger, key: 'audit-v1' })
    for (let i = 0; i < Number(count); i += 1) {
      log.append({ event: { schemaVersion: '2026-10-17.event.v1', id: tag + '-' + i, type: 'test.happened', entityRefs: [], actor: { kind: 'system', id: 'x' }, at: '2026-10-18T12:00:00.000Z', causedBy: null, policyVersions: [], payload: {} } })
    }
    connection.close()
  `
  const run = (tag) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', script, tag, file, String(each), STANDIN], { stdio: ['ignore', 'inherit', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer ${tag} exited ${code}: ${stderr}`))))
  })
  await Promise.all([run('a'), run('b')])

  const check = openDatabase(file, { migrate: false })
  try {
    const log = createAuditLog({ storage: check.stores.ledger, key: 'audit-v1' })
    assert.equal(log.entries().length, each * 2)
    assert.deepEqual(log.entries().map((entry) => entry.seq), Array.from({ length: each * 2 }, (_, index) => index + 1))
    assert.equal(log.verify().valid, true)
  } finally { check.connection.close() }
})

test('migrations are applied once, also when asked twice, and a missing schema is refused by default', () => {
  const file = path.join(tempDir(), 'platform.db')
  const connection = createSyncConnection({ driver: STANDIN, config: { file } })
  try {
    assert.throws(() => createPlatformPostgresStorage({ connection }), /has not been migrated/)
    assert.deepEqual(migratePostgres({ connection }), MIGRATIONS.map((migration) => migration.id))
    assert.deepEqual(migratePostgres({ connection }), [])
    assert.equal(createPlatformPostgresStorage({ connection }).kind, 'postgres')
  } finally { connection.close() }
})

test('the connection reports a driver that cannot load, and a database that does not answer', () => {
  const missing = createSyncConnection({ driver: new URL('./no-such-driver.js', import.meta.url).href })
  assert.throws(() => missing.query('SELECT 1'), /no-such-driver|Cannot find module/)
  missing.close()
  assert.throws(() => missing.query('SELECT 1'), /closed/)

  const slow = createSyncConnection({
    driver: `data:text/javascript,${encodeURIComponent('export default async () => ({ query: () => new Promise(() => {}), end: async () => {} })')}`,
    timeoutMs: 100,
  })
  assert.throws(() => slow.query('SELECT 1'), /did not answer/)
  assert.throws(() => slow.query('SELECT 1'), /did not answer/)
  slow.close()
})

test('selection: no database URL keeps the pilot file store; a URL selects Postgres', () => {
  const root = tempDir()
  const chosen = createPlatformStorageFromEnvironment({ env: {}, root })
  assert.equal(chosen.kind, 'file')
  chosen.ledger.setItem('audit-v1', 'x')
  assert.deepEqual(fs.readdirSync(path.join(root, 'ledger')), ['audit-v1.json'])
  assert.equal(createPlatformStorageFromEnvironment({ env: { HIGHERED_DATABASE_URL: '   ' }, root }).kind, 'file')
  assert.equal(createPlatformStorage({ root }).kind, 'file')

  const file = path.join(tempDir(), 'platform.db')
  const database = createPlatformStorageFromEnvironment({
    env: { HIGHERED_DATABASE_URL: 'postgres://app:s3cret@db.example.test:5432/highered' },
    driver: STANDIN,
    config: { file },
    migrate: true,
  })
  try {
    assert.equal(database.kind, 'postgres')
    database.records.setItem('consent-v1', 'c')
    assert.equal(database.records.getItem('consent-v1'), 'c')
    assert.doesNotMatch(JSON.stringify(Object.keys(database)), /s3cret/)
  } finally { database.close() }
})

test('selection: a bad URL is refused, and no error repeats the connection string', () => {
  const secret = 's3cretpassword'
  assert.throws(
    () => createPlatformStorageFromEnvironment({ env: { HIGHERED_DATABASE_URL: `mysql://app:${secret}@db/x` }, root: tempDir() }),
    (error) => /postgres:\/\//.test(error.message) && !error.message.includes(secret),
  )
  assert.throws(
    () => createPlatformStorageFromEnvironment({
      env: { HIGHERED_DATABASE_URL: `postgres://app:${secret}@db/x` },
      driver: new URL('./no-such-driver.js', import.meta.url).href,
      root: tempDir(),
    }),
    (error) => !error.message.includes(secret),
  )
})

test('the Postgres driver says plainly when the pg package is not installed', async (t) => {
  let installed = true
  try { await import('pg') } catch { installed = false }
  if (installed) return t.skip('pg is installed')
  const { default: connect } = await import('./pg-driver.js')
  await assert.rejects(() => connect({ url: 'postgres://app@db/x' }), /pg package is not installed/)
})
