import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { MIGRATIONS, createPlatformPostgresStorage, migratePostgres } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'

/**
 * The storage behaviour against a real Postgres. It runs only when HIGHERED_DATABASE_URL is set (for example
 * `node --env-file=.env.local --test src/postgres-real.test.js`) and is skipped otherwise, so the suite stays green
 * with no database. HIGHERED_TEST_DATABASE_URL, if set, is used instead (for example a direct address when the main one
 * is a pooler). Everything happens in a schema created for the run and dropped at the end; the database's own
 * tables are never touched.
 */
const URL_VALUE = String(process.env.HIGHERED_TEST_DATABASE_URL || process.env.HIGHERED_DATABASE_URL || '').trim()
const skip = URL_VALUE ? false : 'HIGHERED_DATABASE_URL is not set, so there is no real Postgres to run against'
const DRIVER = new URL('./pg-driver.js', import.meta.url).href

const openSchema = () => {
  const schema = `highered_test_${randomBytes(6).toString('hex')}`
  const connection = createSyncConnection({ driver: DRIVER, config: { url: URL_VALUE }, timeoutMs: 20_000 })
  connection.query(`CREATE SCHEMA ${schema}`)
  connection.query(`SET search_path TO ${schema}`)
  // A connection pooler that hands each statement to a different session would put the tables in the database's own
  // schema. Check the setting held, and if it did not, drop what was made and stop before any table is created.
  const held = connection.query('SELECT current_schema() AS schema').rows[0]?.schema
  if (held !== schema) {
    connection.query(`DROP SCHEMA ${schema} CASCADE`)
    connection.close()
    throw new Error('This connection does not keep session settings (a pooled address?). Set HIGHERED_TEST_DATABASE_URL to a direct address.')
  }
  return { schema, connection, drop: () => { try { connection.query(`DROP SCHEMA ${schema} CASCADE`) } finally { connection.close() } } }
}

test('real postgres: the migration applies once and a second run changes nothing', { skip }, () => {
  const db = openSchema()
  try {
    assert.deepEqual(migratePostgres({ connection: db.connection }), MIGRATIONS.map((item) => item.id))
    assert.deepEqual(migratePostgres({ connection: db.connection }), [])
  } finally { db.drop() }
})

test('real postgres: it refuses to start on a database that has not been migrated', { skip }, () => {
  const db = openSchema()
  try {
    assert.throws(() => createPlatformPostgresStorage({ connection: db.connection }), /has not been migrated/)
  } finally { db.drop() }
})

test('real postgres: values round-trip, are listed and removed, and a key can never reach SQL', { skip }, () => {
  const db = openSchema()
  try {
    const { records } = createPlatformPostgresStorage({ connection: db.connection, migrate: true })
    assert.equal(records.getItem('nothing'), null)
    records.setItem('audit-v1', `it's "quoted"; DROP TABLE platform_kv; --`)
    records.setItem('other-v1', 'x')
    assert.equal(records.getItem('audit-v1'), `it's "quoted"; DROP TABLE platform_kv; --`)
    assert.deepEqual(records.keys().sort(), ['audit-v1', 'other-v1'])
    records.removeItem('other-v1')
    assert.equal(records.getItem('other-v1'), null)
    for (const key of ['../escape', "x'; DROP TABLE platform_kv; --", 'A-upper', '']) assert.throws(() => records.getItem(key), RangeError)
    assert.equal(records.getItem('audit-v1') !== null, true, 'the table survived')
  } finally { db.drop() }
})

test('real postgres: a lock makes a read-modify-write exclusive and a thrown error rolls the write back', { skip }, () => {
  const db = openSchema()
  try {
    const { records } = createPlatformPostgresStorage({ connection: db.connection, migrate: true })
    records.setItem('counter-v1', '1')
    records.withLock('counter-v1', () => records.setItem('counter-v1', String(Number(records.getItem('counter-v1')) + 1)))
    assert.equal(records.getItem('counter-v1'), '2')
    assert.throws(() => records.withLock('counter-v1', () => { records.setItem('counter-v1', '99'); throw new Error('stop') }), /stop/)
    assert.equal(records.getItem('counter-v1'), '2', 'the failed change was rolled back')
  } finally { db.drop() }
})

test('real postgres: the three stores share a table and stay separate', { skip }, () => {
  const db = openSchema()
  try {
    const stores = createPlatformPostgresStorage({ connection: db.connection, migrate: true })
    stores.ledger.setItem('same-v1', 'ledger')
    stores.records.setItem('same-v1', 'records')
    stores.policy.setItem('same-v1', 'policy')
    assert.deepEqual([stores.ledger, stores.records, stores.policy].map((store) => store.getItem('same-v1')), ['ledger', 'records', 'policy'])
    assert.equal(stores.failed(), null)
  } finally { db.drop() }
})

// File-store cutover is exercised on a private schema, never on the deployment's tables.
test('real postgres: pilot history migrates once, verifies counts and hash chain, and restores approved proposals', { skip }, async (t) => {
  const { fileMigrationFixture } = await import('./file-store-migration-fixture.js')
  const { migratePilotFileStores } = await import('./file-store-migration.js')
  const { createPlatformApi } = await import('./api.js')
  const { sourceRoot, proposal, signer } = await fileMigrationFixture(t, { signed: true })
  const db = openSchema()
  try {
    const destination = createPlatformPostgresStorage({ connection: db.connection, migrate: true })
    const dry = migratePilotFileStores({ sourceRoot, destination, signer })
    assert.equal(dry.audit.before.valid, true)
    assert.deepEqual(destination.ledger.keys(), [])
    const report = migratePilotFileStores({ sourceRoot, destination, signer, dryRun: false })
    assert.deepEqual(report.audit.before, report.audit.after)
    assert.deepEqual(report.proposals, { before: 1, after: 1 })
    for (const store of ['ledger', 'records', 'policy']) assert.equal(report.stores[store].sourceRows, report.stores[store].destinationRows)
    const versions = () => db.connection.query('SELECT store, key, version FROM platform_kv ORDER BY store, key').rows
    const before = versions()
    assert.equal(migratePilotFileStores({ sourceRoot, destination, signer, dryRun: false }).alreadyMigrated, true)
    assert.deepEqual(versions(), before)
    const api = createPlatformApi({ storage: destination, authenticator: { authenticate: () => null }, auditSigner: signer, now: () => '2026-10-18T12:00:00.000Z' })
    assert.deepEqual(api.proposals.get(proposal.id), proposal)
    assert.equal(api.audit.verify().head, report.audit.before.head)
  } finally { db.drop() }
})

test('real postgres: a failed file-store import rolls all stores back and releases its table lock', { skip }, async (t) => {
  const { fileMigrationFixture } = await import('./file-store-migration-fixture.js')
  const { migratePilotFileStores } = await import('./file-store-migration.js')
  const { sourceRoot } = await fileMigrationFixture(t)
  const db = openSchema()
  try {
    const connection = { query: (sql, params) => {
      if (/INSERT INTO platform_kv/.test(sql) && params[0] === 'policy') throw new Error('test write failure')
      return db.connection.query(sql, params)
    } }
    const destination = createPlatformPostgresStorage({ connection, migrate: true })
    assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }), /test write failure/)
    for (const store of ['ledger', 'records', 'policy']) assert.deepEqual(destination[store].keys(), [])
    const working = createPlatformPostgresStorage({ connection: db.connection })
    assert.equal(migratePilotFileStores({ sourceRoot, destination: working, dryRun: false }).audit.after.valid, true)
  } finally { db.drop() }
})

test('real postgres: the import table lock also blocks ordinary writes from another connection', { skip }, () => {
  const db = openSchema()
  const other = createSyncConnection({ driver: DRIVER, config: { url: URL_VALUE }, timeoutMs: 20_000 })
  try {
    const destination = createPlatformPostgresStorage({ connection: db.connection, migrate: true })
    other.query(`SET search_path TO ${db.schema}`)
    other.query("SET lock_timeout = '100ms'")
    const competing = createPlatformPostgresStorage({ connection: other })
    destination.withMigrationTransaction(() => {
      assert.throws(() => competing.records.setItem('concurrent-write', 'blocked'), (error) => error.code === '55P03')
      assert.equal(destination.records.getItem('concurrent-write'), null)
    })
    competing.records.setItem('concurrent-write', 'after the import transaction')
    assert.equal(destination.records.getItem('concurrent-write'), 'after the import transaction')
  } finally { other.close(); db.drop() }
})
