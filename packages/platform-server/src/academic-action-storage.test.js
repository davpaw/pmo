import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openPlatformStorage, migratePlatformDatabase } from './storage-select.js'
const keys = ['registration-actions-v1', 'academics-actions-v1', 'catalog-actions-v1']

for (const kind of ['file', 'postgres-standin']) test(`${kind}: academic record keys stay segregated and durable across storage restart`, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-academic-storage-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const options = kind === 'file' ? { env: {}, root } : {
    root, env: { HIGHERED_DATABASE_URL: 'postgres://test@localhost/offline' },
    driver: new URL('./standin-driver.js', import.meta.url).href, config: { file: path.join(root, 'standin.db') },
  }
  if (kind !== 'file') migratePlatformDatabase(options)
  let opened = openPlatformStorage(options)
  t.after(() => opened.close())
  // Mechanism test only: opaque adapter values are synthetic, not owner-domain decisions.
  for (const key of keys) {
    opened.storage.records.withLock(key, () => opened.storage.records.setItem(key, JSON.stringify({ synthetic: key })))
    assert.equal(opened.storage.ledger.getItem(key), null)
    assert.equal(opened.storage.policy.getItem(key), null)
  }
  opened.close()
  opened = openPlatformStorage(options)
  for (const key of keys) {
    assert.deepEqual(JSON.parse(opened.storage.records.getItem(key)), { synthetic: key })
    assert.equal(opened.storage.ledger.getItem(key), null)
    assert.equal(opened.storage.policy.getItem(key), null)
  }
})