import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'

import { auditCheckpointPolicy } from './audit-checkpoint-policy.js'

const DATA = path.resolve('/srv/highered/data')
const FILE = path.resolve('/mnt/anchor/audit-checkpoints.jsonl')

test('in local mode a missing location warns and does not stop the start', () => {
  const policy = auditCheckpointPolicy({ env: {}, host: '127.0.0.1', dataDir: DATA })
  assert.equal(policy.local, true)
  assert.equal(policy.set, false)
  assert.deepEqual(policy.problems, [])
  assert.match(policy.warning, /PLATFORM_AUDIT_CHECKPOINT_FILE is not set/)
})

test('outside local mode a missing location stops the start, in production and off loopback', () => {
  for (const options of [{ env: { NODE_ENV: 'production' }, host: '127.0.0.1' }, { env: {}, host: '0.0.0.0' }]) {
    const policy = auditCheckpointPolicy({ ...options, dataDir: DATA })
    assert.equal(policy.local, false)
    assert.equal(policy.set, false)
    assert.equal(policy.problems.length, 1)
    assert.match(policy.problems[0], /PLATFORM_AUDIT_CHECKPOINT_FILE is required/)
    assert.equal(policy.warning, null)
  }
  const blank = auditCheckpointPolicy({ env: { NODE_ENV: 'production', PLATFORM_AUDIT_CHECKPOINT_FILE: '   ' }, dataDir: DATA })
  assert.equal(blank.problems.length, 1, 'a blank value counts as missing')
})

test('an absolute location outside the data directory is accepted in every mode', () => {
  for (const options of [{ env: {}, host: '127.0.0.1' }, { env: { NODE_ENV: 'production' }, host: '0.0.0.0' }]) {
    const policy = auditCheckpointPolicy({ ...options, env: { ...options.env, PLATFORM_AUDIT_CHECKPOINT_FILE: FILE }, dataDir: DATA })
    assert.deepEqual([policy.set, policy.file, policy.problems, policy.warning], [true, FILE, [], null])
  }
})

test('a relative location and one inside the data directory are refused', () => {
  const relative = auditCheckpointPolicy({ env: { PLATFORM_AUDIT_CHECKPOINT_FILE: 'anchor/cp.jsonl' }, dataDir: DATA })
  assert.match(relative.problems[0], /absolute path/)
  assert.equal(relative.file, null)
  for (const inside of [path.join(DATA, 'cp.jsonl'), path.join(DATA, 'ledger', 'cp.jsonl'), DATA]) {
    const policy = auditCheckpointPolicy({ env: { PLATFORM_AUDIT_CHECKPOINT_FILE: inside }, dataDir: DATA })
    assert.match(policy.problems[0], /inside the data directory/, inside)
  }
  const sibling = auditCheckpointPolicy({ env: { PLATFORM_AUDIT_CHECKPOINT_FILE: `${DATA}-anchor/cp.jsonl` }, dataDir: DATA })
  assert.deepEqual(sibling.problems, [], 'a sibling with the same prefix is outside')
})
