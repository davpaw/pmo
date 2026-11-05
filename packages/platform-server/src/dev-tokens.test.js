import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { issueToken } from './auth.js'
import { devTokenAuthenticator, devTokenPolicy } from './dev-tokens.js'
import { createHarness } from './test-harness.js'

const policy = (options) => devTokenPolicy(options)

test('local mode with no sign-in provider keeps the development tokens, as before', () => {
  assert.deepEqual(policy({ env: {}, host: '127.0.0.1' }), { local: true, on: true, problems: [] })
  for (const host of ['localhost', '::1', '[::1]', 'LOCALHOST']) assert.equal(policy({ env: { NODE_ENV: 'development' }, host }).on, true, host)
})

test('local mode with a provider turns them off unless PLATFORM_DEV_TOKENS=true asks for them', () => {
  assert.deepEqual(policy({ env: {}, host: '127.0.0.1', bearerProviderOn: true }), { local: true, on: false, problems: [] })
  assert.equal(policy({ env: { PLATFORM_DEV_TOKENS: 'true' }, host: '127.0.0.1', bearerProviderOn: true }).on, true)
  for (const value of ['1', 'yes', 'TRUE', 'false', '']) assert.equal(policy({ env: { PLATFORM_DEV_TOKENS: value }, host: '127.0.0.1', bearerProviderOn: true }).on, false, value)
})

test('outside local mode they are off, whatever the flag says, and the server is told not to start when it asks or has no provider', () => {
  const production = { NODE_ENV: 'production' }
  const withProvider = policy({ env: production, host: '127.0.0.1', bearerProviderOn: true })
  assert.deepEqual(withProvider, { local: false, on: false, problems: [] })
  const asked = policy({ env: { ...production, PLATFORM_DEV_TOKENS: 'true' }, host: '127.0.0.1', bearerProviderOn: true })
  assert.equal(asked.on, false)
  assert.match(asked.problems.join(' '), /PLATFORM_DEV_TOKENS=true is only for local mode/)
  const none = policy({ env: production, host: '127.0.0.1' })
  assert.equal(none.on, false)
  assert.match(none.problems.join(' '), /no sign-in provider/)
  // browser sign-in alone counts as a provider
  assert.deepEqual(policy({ env: production, host: '127.0.0.1', bearerProviderOn: false, anyProviderOn: true }).problems, [])
})

test('a server that listens beyond this machine is not local, even without the production flag', () => {
  for (const host of ['0.0.0.0', '192.168.1.5', 'platform.example.edu', '::', '']) {
    const open = policy({ env: {}, host, bearerProviderOn: true })
    assert.equal(open.local, false, host)
    assert.equal(open.on, false, host)
    assert.ok(policy({ env: { PLATFORM_DEV_TOKENS: 'true' }, host, bearerProviderOn: true }).problems.length > 0, host)
    assert.ok(policy({ env: {}, host }).problems.length > 0, `${host}: no provider`)
  }
})

const entry = issueToken({ id: 'someone', roles: ['institution-admin'], expiresAt: null, issuedAt: '2026-10-18T12:00:00.000Z' })
const attempt = async (devPolicy) => {
  const h = createHarness({ apiOptions: { authenticator: devTokenAuthenticator({ policy: devPolicy, entries: [entry.entry] }) } })
  return (await h.call(entry.token, 'GET', '/v1/platform/work-units')).status
}

test('with the production flag a valid development token is a 401; in local mode it is accepted', async () => {
  assert.equal(await attempt(policy({ env: { NODE_ENV: 'production' }, host: '127.0.0.1', bearerProviderOn: true })), 401)
  assert.equal(await attempt(policy({ env: {}, host: '0.0.0.0', bearerProviderOn: true })), 401)
  assert.equal(await attempt(policy({ env: { PLATFORM_DEV_TOKENS: 'true' }, host: '127.0.0.1', bearerProviderOn: true })), 200)
  assert.equal(await attempt(policy({ env: {}, host: '127.0.0.1' })), 200)
  assert.equal(await attempt(policy({ env: {}, host: '127.0.0.1', bearerProviderOn: true })), 401, 'with a provider and no flag, even locally')
})

// The real server script, so what is tested is what is wired and not a copy of it.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE', 'PLATFORM_DEV_TOKENS', 'NODE_ENV', 'PLATFORM_HOST']
const runScript = (extraEnv) => new Promise((resolve) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-devtok-'))
  const anchorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-devtok-anchor-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: '0', PLATFORM_DATA_DIR: dataDir, PLATFORM_AUDIT_HMAC_KEY: 'k'.repeat(40), PLATFORM_AUDIT_CHECKPOINT_FILE: path.join(anchorDir, 'checkpoints.jsonl'), ...extraEnv }
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const timer = setTimeout(() => child.kill('SIGKILL'), 20_000)
  child.on('exit', (code, signal) => { clearTimeout(timer); fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(anchorDir, { recursive: true, force: true }); resolve({ code, signal, output }) })
})

test('the server script refuses to start in production with the development-token flag, or with no sign-in provider, or listening beyond this machine without one', async () => {
  const asked = await runScript({ NODE_ENV: 'production', PLATFORM_DEV_TOKENS: 'true' })
  assert.equal(asked.code, 1, asked.output)
  assert.match(asked.output, /PLATFORM_DEV_TOKENS=true is only for local mode/)
  const none = await runScript({ NODE_ENV: 'production' })
  assert.equal(none.code, 1, none.output)
  assert.match(none.output, /no sign-in provider/)
  const open = await runScript({ PLATFORM_HOST: '0.0.0.0' })
  assert.equal(open.code, 1, open.output)
  assert.match(open.output, /not local mode/)
  for (const result of [asked, none, open]) assert.doesNotMatch(result.output, /Development tokens \(valid/, 'no token was printed')
})
