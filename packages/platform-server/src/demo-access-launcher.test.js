import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DEMO_ACCESS_POLICY_TITLE } from './demo-access-policy.js'

// Step 7.10.61: the real scripts/serve-platform.mjs publishes the demonstration policy only in local demonstration mode.
// Each start gets its own data directory, no real identity provider and no .env.local.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_ROLE_MAP_JSON', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_DEMONSTRATION_DATA', 'PLATFORM_DEMO_PUBLISH_ACCESS_POLICY', 'NODE_ENV']

const start = async (extraEnv) => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-demo-policy-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', HIGHERED_INSTITUTION_POLICY_FILE: '', ...extraEnv }
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const stop = async () => { child.kill('SIGTERM'); await exited; fs.rmSync(dataDir, { recursive: true, force: true }) }
  const end = Date.now() + 40_000
  while (!/^\s+admin-demo[^\S\r\n]+\S+[^\S\r\n]+\S+\r?\n/m.test(output)) {
    if (Date.now() > end || child.exitCode !== null) { const text = output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300); await stop(); return { refused: text } }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const token = /^\s+admin-demo\s+\S+\s+(\S+)/m.exec(output)[1]
  const policy = async () => (await (await fetch(`http://127.0.0.1:${port}/v1/platform/access-policy`, { headers: { authorization: `Bearer ${token}` } })).json())
  return { policy, stop, output: () => output.replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]') }
}

test('demonstration data with the launcher flag seeds one labelled policy; the same start without the flag publishes none', async () => {
  const seeded = await start({ PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true', PLATFORM_OIDC_REDIRECT_URI: 'http://127.0.0.1:5180/v1/platform/auth/callback', PLATFORM_ORIGINS: 'http://127.0.0.1:5180' })
  assert.equal(seeded.refused, undefined, seeded.refused)
  try {
    const list = await seeded.policy()
    assert.equal(list.published.length, 1)
    assert.equal(list.published[0].policy.title, DEMO_ACCESS_POLICY_TITLE)
    assert.match(seeded.output(), /Demonstration access policy published/)
  } finally { await seeded.stop() }
  const plain = await start({ PLATFORM_DEMONSTRATION_DATA: 'true' })
  assert.equal(plain.refused, undefined, plain.refused)
  try {
    const list = await plain.policy()
    assert.deepEqual([list.drafts.length, list.published.length], [0, 0])
  } finally { await plain.stop() }
})

test('the flag alone does not publish: without demonstration data, or without the simulated provider, a start publishes nothing', async () => {
  for (const env of [
    { PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true', PLATFORM_OIDC_REDIRECT_URI: 'http://127.0.0.1:5180/v1/platform/auth/callback', PLATFORM_ORIGINS: 'http://127.0.0.1:5180' },
    { PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true' },
  ]) {
    const server = await start(env)
    assert.equal(server.refused, undefined, server.refused)
    try {
      const list = await server.policy()
      assert.deepEqual([list.drafts.length, list.published.length], [0, 0], JSON.stringify(Object.keys(env)))
      assert.doesNotMatch(server.output(), /Demonstration access policy published/)
    } finally { await server.stop() }
  }
})

test('a start with a database or in production is refused with demonstration data and the flag, and publishes nothing', async () => {
  const database = await start({ PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true', HIGHERED_DATABASE_URL: 'postgres://invalid.example.test:1/none' })
  assert.ok(database.refused !== undefined, 'the server did not come up')
  assert.doesNotMatch(database.refused, /Demonstration access policy published/)
  const production = await start({ PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true', NODE_ENV: 'production' })
  assert.ok(production.refused !== undefined, 'the server did not come up')
  assert.doesNotMatch(production.refused, /Demonstration access policy published/)
})
