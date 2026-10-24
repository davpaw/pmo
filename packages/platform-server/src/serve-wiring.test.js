import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SESSION_COOKIE } from './sign-in.js'

/**
 * Starts the real server script and calls it, so what is tested is what is wired in scripts/serve-platform.mjs and not a
 * copy of it. The environment is set so nothing outside the test is touched: a data directory of its own, no database,
 * no sign-in provider, and the development tokens on.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE']

const startServer = async (extraEnv = {}) => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-serve-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', ...extraEnv }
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
  return { get, port, token, stop: () => { child.kill('SIGTERM'); fs.rmSync(dataDir, { recursive: true, force: true }) } }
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

const unescape = (value) => value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>')
const cookiePair = (response) => response.headers.getSetCookie().map((line) => line.split(';')[0]).filter((pair) => !/=$/.test(pair))

/** Sign in as a person over real HTTP: the platform's login, the chooser page, the person's link, the callback, then the session. */
const signInOverHttp = async (server, login) => {
  const origin = `http://127.0.0.1:${server.port}`
  const begun = await fetch(`${origin}/v1/platform/auth/login?returnTo=/workspace`, { redirect: 'manual' })
  assert.equal(begun.status, 302)
  const loginCookies = cookiePair(begun)
  const chooser = await fetch(begun.headers.get('location'), { redirect: 'manual' })
  assert.equal(chooser.status, 200)
  assert.match(chooser.headers.get('content-type'), /^text\/html/)
  const html = await chooser.text()
  assert.match(html, /Choose an account/)
  const link = [...html.matchAll(/href="([^"]+)"/g)].map((match) => unescape(match[1])).find((item) => new URL(item).searchParams.get('login_hint') === login)
  assert.ok(link, `the chooser lists ${login}`)
  const chosen = await fetch(link, { redirect: 'manual' })
  assert.equal(chosen.status, 302)
  const callback = new URL(chosen.headers.get('location'))
  assert.equal(callback.origin, origin)
  const done = await fetch(`${origin}${callback.pathname}${callback.search}`, { redirect: 'manual', headers: { cookie: loginCookies.join('; ') } })
  const session = done.headers.getSetCookie().map((line) => line.split(';')[0]).filter((pair) => pair.startsWith(`${SESSION_COOKIE}=`) && !pair.endsWith('='))
  const me = session.length ? await fetch(`${origin}/v1/platform/work-units`, { headers: { cookie: session.join('; ') } }) : null
  return { status: done.status, session, me }
}

test('over real HTTP the simulated Google sign-in shows the chooser, signs a person in with their roles, and refuses the people who must be refused', async (t) => {
  const server = await startServer({ PLATFORM_OIDC_STUB: 'true' })
  t.after(server.stop)
  const origin = `http://127.0.0.1:${server.port}`
  const discovery = await (await fetch(`${origin}/v1/platform/stub-idp/.well-known/openid-configuration`)).json()
  assert.equal(discovery.issuer, 'https://accounts.google.com')
  assert.deepEqual(discovery.id_token_signing_alg_values_supported, ['RS256'])

  const registrar = await signInOverHttp(server, 'registrar')
  assert.equal(registrar.session.length, 1, 'a session cookie is set')
  assert.equal(registrar.me.status, 200, 'the session is accepted by the API')
  const who = await (await fetch(`${origin}/v1/platform/auth/session`, { headers: { cookie: registrar.session.join('; ') } })).json()
  assert.deepEqual(who.actor, { id: 'E90002', roles: ['registrar'] })

  const student = await signInOverHttp(server, 'student')
  const asStudent = await (await fetch(`${origin}/v1/platform/auth/session`, { headers: { cookie: student.session.join('; ') } })).json()
  assert.deepEqual(asStudent.actor, { id: 'S1000001', roles: ['student'] })

  for (const login of ['unverified', 'visitor', 'spoofed', 'norole']) {
    const refused = await signInOverHttp(server, login)
    assert.deepEqual(refused.session, [], `${login} gets no session`)
    assert.equal(refused.me, null)
  }
})
