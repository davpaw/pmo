import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { StorageStartError, migratePlatformDatabase, openPlatformStorage } from './storage-select.js'
import { MIGRATIONS } from './postgres-storage.js'
import { watchStorage } from './storage-watch.js'

const STANDIN = new URL('./standin-driver.js', import.meta.url).href
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-start-'))
const URL_VALUE = 'postgres://app_user:s3cret-password@db.example.edu:5432/platform'
const withDatabase = (file) => ({ env: { HIGHERED_DATABASE_URL: URL_VALUE }, driver: STANDIN, config: { file }, timeoutMs: 20_000 })
// A driver that fails the way a real one can: with the connection string in its message.
const LEAKY_DRIVER = `data:text/javascript,${encodeURIComponent(`export default async ({ url }) => { throw new Error('connect failed for ' + url + ' (user app_user)') }`)}`

test('with HIGHERED_DATABASE_URL unset the server opens the file store, as before', () => {
  for (const env of [{}, { HIGHERED_DATABASE_URL: '' }, { HIGHERED_DATABASE_URL: '   ' }]) {
    const opened = openPlatformStorage({ env, root: tempDir() })
    assert.equal(opened.kind, 'file')
    opened.storage.records.setItem('probe-v1', 'x')
    assert.equal(opened.storage.records.getItem('probe-v1'), 'x')
    assert.equal(opened.storage.failed(), null)
    opened.close()
  }
})

test('with it set the server uses Postgres, once the database has been migrated', () => {
  const file = path.join(tempDir(), 'platform.db')
  const options = withDatabase(file)
  assert.deepEqual(migratePlatformDatabase(options), { applied: MIGRATIONS.map((item) => item.id), total: MIGRATIONS.length })
  const opened = openPlatformStorage({ ...options, root: tempDir() })
  assert.equal(opened.kind, 'postgres')
  opened.storage.records.setItem('probe-v1', 'kept')
  opened.close()
  const again = openPlatformStorage({ ...options, root: tempDir() })
  assert.equal(again.storage.records.getItem('probe-v1'), 'kept', 'what was stored is still there on the next start')
  again.close()
})

test('it refuses to start on a database that has not been migrated, and says what to run', () => {
  const options = withDatabase(path.join(tempDir(), 'platform.db'))
  assert.throws(() => openPlatformStorage({ ...options, root: tempDir() }), (error) => error instanceof StorageStartError && /has not been migrated/.test(error.message))
})

test('the migration is applied once: a second run changes nothing', () => {
  const options = withDatabase(path.join(tempDir(), 'platform.db'))
  assert.equal(migratePlatformDatabase(options).applied.length, MIGRATIONS.length)
  assert.deepEqual(migratePlatformDatabase(options), { applied: [], total: MIGRATIONS.length })
})

test('the migration needs the URL and a postgres address, and says so without echoing anything', () => {
  assert.throws(() => migratePlatformDatabase({ env: {} }), /not set/)
  const bad = 'mysql://root:hunter2@host/db'
  assert.throws(() => migratePlatformDatabase({ env: { HIGHERED_DATABASE_URL: bad } }), (error) => /postgres:\/\//.test(error.message) && !error.message.includes('hunter2'))
  assert.throws(() => openPlatformStorage({ env: { HIGHERED_DATABASE_URL: bad }, root: tempDir() }), (error) => !error.message.includes('hunter2'))
})

test('a failure to connect never carries the connection string, the password or the user name out in its message', () => {
  const attempts = [
    () => openPlatformStorage({ env: { HIGHERED_DATABASE_URL: URL_VALUE }, driver: LEAKY_DRIVER, root: tempDir(), timeoutMs: 20_000 }),
    () => migratePlatformDatabase({ env: { HIGHERED_DATABASE_URL: URL_VALUE }, driver: LEAKY_DRIVER, timeoutMs: 20_000 }),
  ]
  for (const attempt of attempts) {
    assert.throws(attempt, (error) => {
      assert.ok(error instanceof StorageStartError)
      assert.ok(error.message.includes('[connection string]'), error.message)
      for (const secret of ['s3cret-password', 'postgres://', 'db.example.edu']) assert.equal(error.message.includes(secret), false, secret)
      return true
    })
  }
})

const fakeStore = ({ failedUntil = Infinity, recovers = false } = {}) => {
  let clock = 0
  const store = {
    clock: () => clock,
    advance: (ms) => { clock += ms },
    recoverCalls: 0,
    failed: () => (clock < failedUntil && !store.healed ? new Error('disk') : null),
    recover() { store.recoverCalls += 1; if (recovers) store.healed = true; return recovers },
  }
  return store
}
const watch = (store, extra = {}) => {
  const gaveUp = []
  const logs = []
  const watcher = watchStorage({ storage: store, now: store.clock, onGiveUp: () => gaveUp.push(store.clock()), log: (line) => logs.push(line), graceMs: 60_000, setTimer: () => null, clearTimer: () => {}, ...extra })
  return { watcher, gaveUp, logs }
}

test('a store that stays failed past the grace period stops the server, once', () => {
  const store = fakeStore()
  const { watcher, gaveUp } = watch(store)
  watcher.check()
  assert.deepEqual(gaveUp, [])
  store.advance(59_000); watcher.check()
  assert.deepEqual(gaveUp, [])
  store.advance(2_000); watcher.check(); watcher.check()
  assert.equal(gaveUp.length, 1)
  assert.ok(store.recoverCalls >= 2, 'recovery was tried each time')
})

test('a store that recovers keeps the server running, and a healthy one is left alone', () => {
  const healthy = fakeStore({ failedUntil: 0 })
  const first = watch(healthy)
  healthy.advance(10 * 60_000); first.watcher.check()
  assert.deepEqual(first.gaveUp, [])
  assert.equal(healthy.recoverCalls, 0)

  const flaky = fakeStore({ recovers: true })
  const second = watch(flaky)
  second.watcher.check()
  flaky.advance(10 * 60_000); second.watcher.check()
  assert.deepEqual(second.gaveUp, [])
  assert.ok(second.logs.some((line) => /recovered/.test(line)))
})

test('watching needs a store that can say whether it failed', () => {
  assert.throws(() => watchStorage({ storage: {} }), TypeError)
})
