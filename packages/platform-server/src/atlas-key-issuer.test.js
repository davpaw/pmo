import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createPlatformStorage } from './file-storage.js'
import { createAtlasKeys } from './atlas-keys.js'
import { issueToken } from './auth.js'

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

test('local issuer defaults to 30 days, accepts a bounded override and rejects invalid requests before writes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-validity-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const data = path.join(dir, 'data'), registryPath = path.join(data, 'records', 'atlas-admin-keys-v1.json')
  const issue = (name, args = []) => spawnSync(process.execPath, [script, '--local-demo', '--data-dir', data, '--out', path.join(dir, name), ...args], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'development', PLATFORM_HOST: '127.0.0.1' } })
  const checkDays = days => { const entry = JSON.parse(fs.readFileSync(registryPath)).entries.at(-1); const duration = Date.parse(entry.expiresAt) - Date.parse(entry.issuedAt); assert.ok(duration >= days * 86400000 && duration <= days * 86400000 + 1000); return entry }
  const first = issue('default.key'); assert.equal(first.status, 0); const entry = checkDays(30)
  assert.ok(first.stdout.includes(entry.expiresAt)); assert.match(first.stdout, /browser session limits are unchanged/)
  assert.equal(issue('week.key', ['--ttl-days', '7']).status, 0); checkDays(7)
  const before = fs.readFileSync(registryPath, 'utf8')
  for (const value of ['0', '91', '-1', '1.5', 'forever', '']) { const result = issue('invalid.key', ['--ttl-days', value]); assert.notEqual(result.status, 0); assert.equal(fs.existsSync(path.join(dir, 'invalid.key')), false); assert.equal(fs.readFileSync(registryPath, 'utf8'), before) }
  assert.notEqual(issue('missing.key', ['--ttl-days']).status, 0); assert.equal(fs.existsSync(path.join(dir, 'missing.key')), false)
  const generic = issueToken({ id: 'generic', roles: ['staff'] }).entry
  const duration = Date.parse(generic.expiresAt) - Date.parse(generic.issuedAt)
  assert.ok(duration >= 8 * 3600000 && duration <= 8 * 3600000 + 1000, 'general bearer tokens still default to eight hours')
})
