import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Step 8.23.32: the real scripts/serve-platform.mjs tells the platform ledger when a configured campus system fails.
// Each start gets its own data directory, no real identity provider and no .env.local.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_ROLE_MAP_JSON', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_DEMONSTRATION_DATA', 'PLATFORM_DEMO_PUBLISH_ACCESS_POLICY', 'NODE_ENV']
// The demonstration access policy lets the signed-in demonstration administrator read the parking availability unit.
const DEMO = { PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_DEMO_PUBLISH_ACCESS_POLICY: 'true', PLATFORM_OIDC_STUB: 'true', PLATFORM_OIDC_REDIRECT_URI: 'http://127.0.0.1:5180/v1/platform/auth/callback', PLATFORM_ORIGINS: 'http://127.0.0.1:5180' }
const credential = ['test', 'only', 'credential'].join('-')

const start = async (extraEnv) => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-integration-failure-'))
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
  const get = async (route) => { const response = await fetch(`http://127.0.0.1:${port}${route}`, { headers: { authorization: `Bearer ${token}` } }); return { status: response.status, body: await response.json().catch(() => null) } }
  return { get, stop }
}
const failures = async (server) => ((await server.get('/v1/platform/audit?limit=500')).body?.entries ?? []).map((entry) => entry.event).filter((event) => event.type === 'integration.failed')

test('a configured campus system that cannot be reached appends one integration failed event with the system and code only, and a repeat inside the quiet period appends none', async () => {
  const dead = await freePort()
  const server = await start({ ...DEMO, HIGHERED_PARKING_URL: `https://127.0.0.1:${dead}/counts`, HIGHERED_PARKING_TOKEN: credential, HIGHERED_PARKING_CONSENT: 'true' })
  assert.equal(server.refused, undefined, server.refused)
  try {
    assert.deepEqual(await failures(server), [])
    await server.get('/v1/parking/availability')
    const [event, ...more] = await failures(server)
    assert.equal(more.length, 0)
    assert.deepEqual(event.payload, { system: 'parking', title: 'Parking gate/sensor counts', code: 'connection_failed', kind: 'failed' })
    await server.get('/v1/parking/availability')
    assert.equal((await failures(server)).length, 1, 'the same outage is one fact in the quiet period')
    assert.equal(JSON.stringify(await failures(server)).includes(credential), false)
  } finally { await server.stop() }
})

test('with no connection configured the launcher starts and records nothing', async () => {
  const server = await start(DEMO)
  assert.equal(server.refused, undefined, server.refused)
  try {
    await server.get('/v1/parking/availability')
    assert.deepEqual(await failures(server), [])
  } finally { await server.stop() }
})
