import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { createPlatformApi } from './api.js'
import { migratePilotFileStores } from './file-store-migration.js'
import { fileMigrationFixture } from './file-store-migration-fixture.js'

const DRIVER = new URL('./standin-driver.js', import.meta.url).href
const stores = ['ledger', 'records', 'policy']
const open = (t, root, { intercept = null } = {}) => {
  const real = createSyncConnection({ driver: DRIVER, config: { file: path.join(root, 'target.db') } })
  t.after(() => real.close())
  const connection = { query: (sql, params) => intercept ? intercept(sql, params, real) : real.query(sql, params) }
  return { destination: createPlatformPostgresStorage({ connection, migrate: true }), real }
}
const values = (destination) => Object.fromEntries(stores.map((store) => [store, Object.fromEntries(destination[store].keys().map((key) => [key, destination[store].getItem(key)]))]))
const sourceFiles = (root) => stores.flatMap((store) => fs.readdirSync(path.join(root, store)).map((name) => {
  const file = path.join(root, store, name)
  const stat = fs.statSync(file)
  return { store, name, raw: fs.readFileSync(file, 'utf8'), mtime: stat.mtimeMs, mode: stat.mode }
}))
const hasCode = (code) => (error) => error.code === code

test('dry run is the default, verifies the chain, reports store and proposal counts, and changes no source or target values', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const source = sourceFiles(sourceRoot)
  const { destination } = open(t, root)
  const report = migratePilotFileStores({ sourceRoot, destination })
  assert.equal(report.dryRun, true)
  assert.equal(report.audit.before.valid, true)
  assert.equal(report.audit.after, null)
  assert.equal(report.proposals.before, 1)
  assert.equal(report.proposals.after, null)
  for (const store of stores) {
    assert.equal(report.stores[store].sourceRows, source.filter((file) => file.store === store).length)
    assert.equal(report.stores[store].destinationRows, 0)
    assert.deepEqual(destination[store].keys(), [])
  }
  assert.deepEqual(sourceFiles(sourceRoot), source)
})

test('one atomic import preserves exact history and counts, survives a restart, and is a no-write idempotent rerun', async (t) => {
  const { root, sourceRoot, proposal } = await fileMigrationFixture(t)
  const source = sourceFiles(sourceRoot)
  let writes = 0
  const { destination, real } = open(t, root, { intercept: (sql, params, db) => { if (/INSERT INTO platform_kv/.test(sql)) writes++; return db.query(sql, params) } })
  const report = migratePilotFileStores({ sourceRoot, destination, dryRun: false })
  assert.equal(report.audit.after.valid, true)
  assert.deepEqual(report.audit.after, report.audit.before)
  assert.deepEqual(report.proposals, { before: 1, after: 1 })
  for (const store of stores) {
    assert.equal(report.stores[store].destinationRows, report.stores[store].sourceRows)
    assert.deepEqual(report.stores[store].records.source, report.stores[store].records.destination)
  }
  for (const file of source) assert.equal(destination[file.store].getItem(file.name.slice(0, -5)), file.raw)
  const before = values(destination)
  const count = writes
  assert.equal(migratePilotFileStores({ sourceRoot, destination, dryRun: false }).alreadyMigrated, true)
  assert.equal(writes, count)
  assert.deepEqual(values(destination), before)
  real.close()
  const restarted = open(t, root).destination
  const api = createPlatformApi({ storage: restarted, authenticator: { authenticate: () => null }, now: () => '2026-10-18T12:00:00.000Z' })
  assert.deepEqual(api.proposals.get(proposal.id), proposal)
  assert.equal(api.audit.verify().head, report.audit.before.head)
  api.audit.append({ event: { schemaVersion: '2026-10-17.event.v1', id: 'after-import', type: 'test.migrated', actor: { kind: 'system', id: 'migration-test' }, at: '2026-10-18T12:00:00.000Z', entityRefs: [], policyVersions: [], payload: {}, causedBy: null } })
  assert.equal(api.audit.verify().valid, true)
  assert.equal(api.audit.entries().length, report.audit.before.entries + 1)
  assert.deepEqual(sourceFiles(sourceRoot), source)
})

test('an occupied or partially copied destination is refused without overwriting it, including on dry run', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const { destination } = open(t, root)
  destination.records.setItem('existing', 'sensitive pre-existing value')
  const before = values(destination)
  for (const dryRun of [true, false]) assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun }), hasCode('DESTINATION_CONFLICT'))
  assert.deepEqual(values(destination), before)
})

test('an insertion failure rolls back all three stores', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const { destination } = open(t, root, { intercept: (sql, params, db) => {
    if (/INSERT INTO platform_kv/.test(sql) && params[0] === 'policy') throw new Error('simulated storage failure')
    return db.query(sql, params)
  } })
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }), /simulated storage failure/)
  for (const store of stores) assert.deepEqual(destination[store].keys(), [])
})

test('read-back corruption triggers verification rollback rather than reporting a successful copy', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const { destination } = open(t, root, { intercept: (sql, params, db) => {
    if (/INSERT INTO platform_kv/.test(sql) && params[0] === 'records') return db.query(sql, [params[0], params[1], 'corrupted', params[3]])
    return db.query(sql, params)
  } })
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }), hasCode('VERIFICATION_FAILED'))
  for (const store of stores) assert.deepEqual(destination[store].keys(), [])
})

test('a source changed during the import rolls back the destination', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  let changed = false
  const { destination } = open(t, root, { intercept: (sql, params, db) => {
    if (!changed && /INSERT INTO platform_kv/.test(sql)) {
      changed = true
      fs.writeFileSync(path.join(sourceRoot, 'records', 'late-write.json'), '[]')
    }
    return db.query(sql, params)
  } })
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }), hasCode('SOURCE_CHANGED'))
  for (const store of stores) assert.deepEqual(destination[store].keys(), [])
})

test('a broken audit chain is refused before any values are inserted', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const file = path.join(sourceRoot, 'ledger', 'audit-v1.json')
  const entries = JSON.parse(fs.readFileSync(file, 'utf8'))
  entries[0].event.type = 'test.tampered'
  fs.writeFileSync(file, JSON.stringify(entries))
  const { destination } = open(t, root)
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }), hasCode('AUDIT_INVALID'))
  assert.deepEqual(destination.ledger.keys(), [])
})

test('signed audit history needs its original signer and signatures are preserved rather than regenerated', async (t) => {
  const { root, sourceRoot, signer } = await fileMigrationFixture(t, { signed: true })
  const { destination } = open(t, root)
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination }), hasCode('SIGNER_REQUIRED'))
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination, signer: { verify: () => false } }), hasCode('AUDIT_INVALID'))
  const report = migratePilotFileStores({ sourceRoot, destination, signer, dryRun: false })
  assert.equal(report.audit.after.signatures.checked, true)
  assert.ok(report.audit.after.signatures.signed > 0)
  assert.deepEqual(report.audit.before, report.audit.after)
})

for (const mode of ['lock', 'symlink', 'bad-name', 'bad-json', 'bad-encoding', 'duplicate-proposals']) {
  test(`unsafe source is refused: ${mode}`, async (t) => {
    const { root, sourceRoot } = await fileMigrationFixture(t)
    const { destination } = open(t, root)
    if (mode === 'lock') fs.writeFileSync(path.join(sourceRoot, 'ledger', 'audit-v1.json.lock'), '123')
    if (mode === 'symlink') fs.symlinkSync(path.join(sourceRoot, 'ledger', 'audit-v1.json'), path.join(sourceRoot, 'records', 'linked.json'))
    if (mode === 'bad-name') fs.writeFileSync(path.join(sourceRoot, 'records', 'Bad.json'), '[]')
    if (mode === 'bad-encoding') fs.writeFileSync(path.join(sourceRoot, 'records', 'damaged.json'), Buffer.from([255]))
    if (mode === 'bad-json') fs.writeFileSync(path.join(sourceRoot, 'ledger', 'events-v1.json'), '{')
    if (mode === 'duplicate-proposals') {
      const file = path.join(sourceRoot, 'records', 'proposals-v1.json')
      const list = JSON.parse(fs.readFileSync(file, 'utf8'))
      fs.writeFileSync(file, JSON.stringify([list[0], list[0]]))
    }
    assert.throws(() => migratePilotFileStores({ sourceRoot, destination, dryRun: false }))
    for (const store of stores) assert.deepEqual(destination[store].keys(), [])
  })
}

test('a nonexistent source is not created and missing or empty store directories are refused', async (t) => {
  const { root, sourceRoot } = await fileMigrationFixture(t)
  const { destination } = open(t, root)
  const missing = path.join(root, 'does-not-exist')
  assert.throws(() => migratePilotFileStores({ sourceRoot: missing, destination }), hasCode('SOURCE_UNREADABLE'))
  assert.equal(fs.existsSync(missing), false)
  for (const store of stores) for (const name of fs.readdirSync(path.join(sourceRoot, store))) fs.unlinkSync(path.join(sourceRoot, store, name))
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination }), hasCode('SOURCE_EMPTY'))
  fs.rmSync(path.join(sourceRoot, 'policy'), { recursive: true })
  assert.throws(() => migratePilotFileStores({ sourceRoot, destination }), hasCode('SOURCE_UNREADABLE'))
})
