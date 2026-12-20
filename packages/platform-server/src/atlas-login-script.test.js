import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Step 6.1.103: the dev-mode Atlas login script. It never prints the key, backs the old file up, keeps owner-only permissions and refuses outside local mode.
const script = fileURLToPath(new URL('../../../scripts/atlas-login.sh', import.meta.url))
const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), 'atlas-login-'))
  const dataDir = join(root, 'data'), keyFile = join(root, 'keys', 'atlas-admin.key'), clip = join(root, 'clip')
  mkdirSync(dataDir, { recursive: true })
  return { root, dataDir, keyFile, clip, dir: join(root, 'keys') }
}
const run = (box, args = [], env = {}) => spawnSync('bash', [script, '--data-dir', box.dataDir, ...args], {
  encoding: 'utf8', env: { ...process.env, ATLAS_KEY_FILE: box.keyFile, ATLAS_CLIPBOARD_CMD: `cat > ${box.clip}`, ...env },
})

test('it issues a key, writes it owner-only, copies it and never prints it', () => {
  const box = sandbox(), out = run(box)
  assert.equal(out.status, 0, out.stderr)
  const key = readFileSync(box.keyFile, 'utf8').trim()
  assert.ok(key.length >= 32)
  assert.equal(statSync(box.keyFile).mode & 0o777, 0o600)
  assert.equal(readFileSync(box.clip, 'utf8').trim(), key)
  assert.ok(!out.stdout.includes(key) && !out.stderr.includes(key), 'the key is never printed')
  assert.match(out.stdout, /clipboard/)
})

test('an existing key file is moved to an owner-only backup, never overwritten', () => {
  const box = sandbox()
  mkdirSync(box.dir, { recursive: true })
  writeFileSync(box.keyFile, 'old-key-value-old-key-value-old-key-value\n', { mode: 0o644 })
  const out = run(box)
  assert.equal(out.status, 0, out.stderr)
  const backups = readdirSync(box.dir).filter((name) => name.endsWith('.bak'))
  assert.equal(backups.length, 1)
  assert.equal(readFileSync(join(box.dir, backups[0]), 'utf8').trim(), 'old-key-value-old-key-value-old-key-value')
  assert.equal(statSync(join(box.dir, backups[0])).mode & 0o777, 0o600)
  assert.notEqual(readFileSync(box.keyFile, 'utf8').trim(), 'old-key-value-old-key-value-old-key-value')
})

test('it refuses in production, off loopback, without a data directory and for a bad lifetime, and puts the old key back', () => {
  const box = sandbox()
  assert.match(run(box, [], { NODE_ENV: 'production' }).stderr, /local demo only/)
  assert.match(run(box, [], { PLATFORM_HOST: '0.0.0.0' }).stderr, /loopback/)
  assert.match(spawnSync('bash', [script, '--data-dir', join(box.root, 'missing')], { encoding: 'utf8', env: { ...process.env, ATLAS_KEY_FILE: box.keyFile } }).stderr, /No demo data directory/)
  mkdirSync(box.dir, { recursive: true }); writeFileSync(box.keyFile, 'keep-this-key-keep-this-key-keep-this-key\n')
  const bad = run(box, ['--ttl-days', '91'])
  assert.notEqual(bad.status, 0)
  assert.equal(readFileSync(box.keyFile, 'utf8').trim(), 'keep-this-key-keep-this-key-keep-this-key', 'the earlier key file is put back')
  assert.ok(!existsSync(box.clip))
})
