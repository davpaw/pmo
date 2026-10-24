import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * Starts the real server script and calls it, so what is tested is what is wired in scripts/serve-platform.mjs and not a
 * copy of it. The environment is set so nothing outside the test is touched: a data directory of its own, no database,
 * no sign-in provider, and the development tokens on.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE']

const startServer = async () => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-serve-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true' }
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const end = Date.now() + 30_000
  while (!/Development tokens/.test(output) || !/institution-admin\s+\S+/.test(output)) {
    if (Date.now() > end || child.exitCode !== null) { child.kill(); throw new Error(`the server did not start: ${output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300)}`) }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const token = /institution-admin\s+(\S+)/.exec(output)[1]
  const get = (pathname, query = {}) => fetch(`http://127.0.0.1:${port}${pathname}?${new URLSearchParams(query)}`, { headers: { authorization: `Bearer ${token}` } })
  return { get, port, stop: () => { child.kill('SIGTERM'); fs.rmSync(dataDir, { recursive: true, force: true }) } }
}

test('the operations reads are wired in the server script and answer from the demonstration timetable', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const free = await server.get('/v1/operations/space-availability', { day: 'Tu', start: '10:00', end: '11:30', minCapacity: '30' })
  assert.equal(free.status, 200)
  const body = await free.json()
  assert.equal(body.data.found, true)
  assert.ok(body.data.rooms.length > 0 && body.data.rooms.every((room) => room.capacity >= 30))
  assert.equal(body.data.basis, 'class timetable')
  assert.equal(JSON.stringify(body).includes('instructorId'), false)

  const none = await server.get('/v1/operations/space-availability')
  assert.equal(none.status, 200)
  assert.match((await none.json()).data.message, /Say a day/)

  const facility = await server.get('/v1/operations/facility-status')
  assert.equal(facility.status, 200)
  assert.equal((await facility.json()).data.found, false, 'the demonstration data has no building status')
})

test('the club directory is wired in the server script and answers instead of 501', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const response = await server.get('/v1/campus-life/club-directory', { q: 'robotics' })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).data.found, false, 'the demonstration data has no club directory')
})

test('the compliance reads are wired in the server script and answer instead of 501', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const policy = await server.get('/v1/compliance/policy', { q: 'certificate' })
  assert.equal(policy.status, 200)
  assert.equal((await policy.json()).workUnitId, 'highered.compliance.policy')
  const completion = await server.get('/v1/compliance/obligation', { view: 'completion' })
  assert.equal(completion.status, 200)
  const body = await completion.json()
  assert.equal(body.data.found, true, 'the administrator sees organisation-wide completion')
  assert.equal(JSON.stringify(body).includes('staffId'), false, 'counts only, no staff are named')
})

test('no read unit the server lists returns 501', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const listing = (await (await server.get('/v1/platform/work-units')).json()).workUnits
  const reads = listing.filter((unit) => unit.effect === 'read')
  assert.ok(reads.length >= 50)
  const planned = []
  for (const unit of reads) {
    const response = await server.get(unit.path, { day: 'Tu', start: '10:00', end: '11:00' })
    if (response.status === 501) planned.push(unit.id)
  }
  assert.deepEqual(planned, [], 'a read unit returned 501: it has no handler wired in scripts/serve-platform.mjs')
})
