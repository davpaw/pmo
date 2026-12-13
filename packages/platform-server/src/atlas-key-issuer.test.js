import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createPlatformStorage } from './file-storage.js'
import { createAtlasKeys } from './atlas-keys.js'

const script = fileURLToPath(new URL('../scripts/atlas-key.mjs', import.meta.url))
test('local issuer writes only a private file, refuses overwrite/production and rotates prior keys', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-issuer-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const first = path.join(dir, 'private', 'first.key'), second = path.join(dir, 'private', 'second.key')
  const issue = (out, env = {}) => spawnSync(process.execPath, [script, '--local-demo', '--data-dir', path.join(dir, 'data'), '--out', out], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'development', PLATFORM_HOST: '127.0.0.1', ...env } })
  assert.notEqual(issue(first, { NODE_ENV: 'production' }).status, 0)
  assert.equal(fs.existsSync(first), false)
  assert.notEqual(issue(first, { PLATFORM_HOST: '0.0.0.0' }).status, 0)
  const result = issue(first)
  assert.equal(result.status, 0)
  const key = fs.readFileSync(first, 'utf8').trim()
  assert.equal(fs.statSync(first).mode & 0o777, 0o600)
  assert.ok(!result.stdout.includes(key) && !result.stderr.includes(key))
  const registry = createAtlasKeys({ storage: createPlatformStorage({ root: path.join(dir, 'data') }).records })
  assert.equal(registry.authenticate({ authorization: `Bearer ${key}` }).id, 'E90007')
  assert.notEqual(issue(first).status, 0)
  assert.equal(fs.readFileSync(first, 'utf8').trim(), key)
  assert.equal(issue(second).status, 0)
  assert.equal(registry.authenticate({ authorization: `Bearer ${key}` }), null)
  const raw = fs.readFileSync(path.join(dir, 'data', 'records', 'atlas-admin-keys-v1.json'), 'utf8')
  assert.ok(!raw.includes(key) && !raw.includes(fs.readFileSync(second, 'utf8').trim()))
})
