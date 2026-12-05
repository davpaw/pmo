import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { openPlatformStorage, migratePlatformDatabase } from './storage-select.js'
import { createPlatformStorage } from './file-storage.js'
import { INSTITUTION_BINDING_RECORD, bindInstitutionStore, institutionFromEnvironment } from './institution-binding.js'
const identity = { id: 'college-a', displayName: 'College A' }
const env = { HIGHERED_INSTITUTION_ID: identity.id, HIGHERED_INSTITUTION_NAME: identity.displayName }
const directory = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-institution-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }

test('production and non-loopback startup need both institution settings; an unconfigured local demo remains unbound', t => {
 assert.equal(institutionFromEnvironment(), null)
 for (const options of [{ env: { NODE_ENV: 'production' } }, { env: {}, host: '0.0.0.0' }, { env: { HIGHERED_INSTITUTION_ID: 'college-a' } }]) assert.throws(() => institutionFromEnvironment(options), error => error.code === 'INSTITUTION_IDENTITY_REQUIRED')
 const root = path.join(directory(t), 'not-created')
 assert.throws(() => openPlatformStorage({ env: { NODE_ENV: 'production' }, root }), /HIGHERED_INSTITUTION_ID/)
 assert.equal(fs.existsSync(root), false)
 const opened = openPlatformStorage({ env: {}, root })
 assert.equal(opened.institution, null); assert.equal(opened.storage.policy.getItem(INSTITUTION_BINDING_RECORD), null)
 opened.close()
})
test('file-store identity survives restart and rejects a different id, name or removed settings before resealing records', t => {
 const root = directory(t), opened = openPlatformStorage({ env, root })
 assert.equal(opened.institution.id, identity.id)
 opened.storage.records.setItem('private-fixture-v1', 'private fixture untouched by a failed start')
 const before = fs.readFileSync(path.join(root, 'policy', `${INSTITUTION_BINDING_RECORD}.json`), 'utf8')
 opened.close()
 const same = openPlatformStorage({ env, root }); assert.equal(same.storage.policy.getItem(INSTITUTION_BINDING_RECORD), before); same.close()
 for (const different of [{ ...env, HIGHERED_INSTITUTION_ID: 'college-b' }, { ...env, HIGHERED_INSTITUTION_NAME: 'Another College' }, {}]) {
  assert.throws(() => openPlatformStorage({ root, env: { ...different, HIGHERED_RECORD_KEY: `test:${randomBytes(32).toString('base64')}` } }), /different institution identity/)
  assert.equal(fs.readFileSync(path.join(root, 'policy', `${INSTITUTION_BINDING_RECORD}.json`), 'utf8'), before)
  assert.equal(fs.readFileSync(path.join(root, 'records', 'private-fixture-v1.json'), 'utf8'), 'private fixture untouched by a failed start')
 }
})
test('corrupt identity metadata and failed or uncertain storage never start empty or overwrite the binding', t => {
 for (const value of ['{broken', JSON.stringify({ version: 1, ...identity, boundAt: false }), JSON.stringify({ version: 1, ...identity, boundAt: 1234 }), JSON.stringify({ version: 2, ...identity, boundAt: '2026-12-05' })]) {
  const root = directory(t), storage = createPlatformStorage({ root }); storage.policy.setItem(INSTITUTION_BINDING_RECORD, value)
  assert.throws(() => openPlatformStorage({ env, root }), /binding is (unreadable|invalid)/)
  assert.equal(storage.policy.getItem(INSTITUTION_BINDING_RECORD), value)
 }
 for (const mode of ['read', 'write', 'acknowledgement']) {
  let value = null
  const storage = { failed: () => false, policy: { withLock: (_, run) => run(), getItem() { if (mode === 'read') throw Error('private driver detail'); return mode === 'acknowledgement' ? null : value }, setItem(_, next) { if (mode === 'write') throw Error('private driver detail'); value = next } } }
  assert.throws(() => bindInstitutionStore({ storage, identity }), error => error.code === 'INSTITUTION_STORAGE_UNAVAILABLE' && !error.message.includes('private driver detail'))
 }
})
test('Postgres startup uses the same durable identity record and refuses another college after restart', t => {
 const file = path.join(directory(t), 'postgres.json'), driver = new URL('./standin-driver.js', import.meta.url).href
 const database = { ...env, HIGHERED_DATABASE_URL: 'postgres://fixture@localhost/highered' }
 migratePlatformDatabase({ env: database, driver, config: { file } })
 const first = openPlatformStorage({ env: database, driver, config: { file } })
 const marker = first.storage.policy.getItem(INSTITUTION_BINDING_RECORD); first.close()
 const same = openPlatformStorage({ env: database, driver, config: { file } }); assert.equal(same.storage.policy.getItem(INSTITUTION_BINDING_RECORD), marker); same.close()
 assert.throws(() => openPlatformStorage({ env: { ...database, HIGHERED_INSTITUTION_ID: 'college-b' }, driver, config: { file } }), /different institution identity/)
 const after = openPlatformStorage({ env: database, driver, config: { file } }); assert.equal(after.storage.policy.getItem(INSTITUTION_BINDING_RECORD), marker); after.close()
})
