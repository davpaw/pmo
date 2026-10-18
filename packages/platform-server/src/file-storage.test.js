import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAuditLog } from '@highered/demo-state'
import { createFileStorage, createPlatformStorage } from './file-storage.js'

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-fs-'))

test('values persist across instances and missing keys read as null', () => {
  const dir = tempDir()
  const first = createFileStorage({ dir })
  assert.equal(first.getItem('nothing'), null)
  first.setItem('audit-v1', '[1,2,3]')
  assert.equal(createFileStorage({ dir }).getItem('audit-v1'), '[1,2,3]')
})

test('a key can never name a path outside the store', () => {
  const dir = tempDir()
  const storage = createFileStorage({ dir })
  for (const key of ['../escape', '..', 'a/b', '/etc/passwd', 'A-upper', '', 'x\u0000y', 'a'.repeat(200)]) {
    assert.throws(() => storage.setItem(key, 'x'), RangeError, key)
    assert.throws(() => storage.getItem(key), RangeError, key)
  }
  assert.deepEqual(fs.readdirSync(path.dirname(dir)).filter((name) => name === 'escape.json'), [])
})

test('files and directories are owner-only and no temp file is left behind', () => {
  const dir = tempDir()
  const storage = createFileStorage({ dir })
  storage.setItem('records-v1', '{}')
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700)
  assert.equal(fs.statSync(path.join(dir, 'records-v1.json')).mode & 0o777, 0o600)
  assert.deepEqual(fs.readdirSync(dir), ['records-v1.json'])
})

test('a failed write keeps the old value, leaves no temp file, and is remembered', () => {
  const dir = tempDir()
  let failNextRename = false
  const flaky = { ...fs, renameSync: (...args) => { if (failNextRename) throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); return fs.renameSync(...args) } }
  const storage = createFileStorage({ dir, fsImpl: flaky })
  storage.setItem('ledger-x', 'old')
  failNextRename = true
  assert.throws(() => storage.setItem('ledger-x', 'new'), /disk full/)
  assert.equal(storage.getItem('ledger-x'), 'old')
  assert.deepEqual(fs.readdirSync(dir), ['ledger-x.json'])
  assert.equal(storage.failed.code, 'ENOSPC')
})

test('ledger, records and policy are separate directories', () => {
  const root = tempDir()
  const stores = createPlatformStorage({ root })
  stores.ledger.setItem('audit-v1', 'a')
  stores.records.setItem('consent-v1', 'c')
  stores.policy.setItem('policy-registry-v1', 'p')
  assert.deepEqual(fs.readdirSync(path.join(root, 'ledger')), ['audit-v1.json'])
  assert.deepEqual(fs.readdirSync(path.join(root, 'records')), ['consent-v1.json'])
  assert.deepEqual(fs.readdirSync(path.join(root, 'policy')), ['policy-registry-v1.json'])
  assert.equal(stores.failed(), null)
})

test('the hash-chained audit log survives a restart and still detects tampering on disk', () => {
  const dir = tempDir()
  const event = (id) => ({ schemaVersion: '2026-10-17.event.v1', id, type: 'test.happened', entityRefs: [], actor: { kind: 'system', id: 'x' }, at: '2026-10-18T12:00:00.000Z', causedBy: null, policyVersions: [], payload: {} })
  const first = createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1' })
  first.append({ event: event('e1') })
  first.append({ event: event('e2') })
  const second = createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1' })
  assert.equal(second.verify().valid, true)
  assert.equal(second.entries().length, 2)
  second.append({ event: event('e3') })
  assert.equal(createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1' }).verify().valid, true)

  const file = path.join(dir, 'audit-v1.json')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"e2"', '"forged"'))
  const tampered = createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1' }).verify()
  assert.equal(tampered.valid, false)
  assert.equal(tampered.firstBreak.seq, 2)
})
