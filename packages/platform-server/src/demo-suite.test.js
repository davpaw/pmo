import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEMO_BLANKED_SETTINGS, DEMO_PORTS, LOOPBACK, demoApiEnvironment, demoBlankedEnvironment, demoServerEnvironment, demoSuiteProblems, startDemoSuite } from './demo-suite.js'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const freePorts = async (count) => {
  const servers = await Promise.all(Array.from({ length: count }, () => new Promise((resolve) => { const s = net.createServer().listen(0, LOOPBACK, () => resolve(s)) })))
  const ports = servers.map((s) => s.address().port)
  await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))))
  return ports
}
const reachable = async (url) => { try { await fetch(url, { signal: AbortSignal.timeout(1500) }); return true } catch { return false } }

test('the demo stack refuses to start outside local mode, each time with a reason', () => {
  assert.deepEqual(demoSuiteProblems({}), [])
  assert.match(demoSuiteProblems({ NODE_ENV: 'production' }).join(), /production/)
  assert.match(demoSuiteProblems({ HIGHERED_DATABASE_URL: 'postgres://example/db' }).join(), /HIGHERED_DATABASE_URL/)
  assert.match(demoSuiteProblems({ PLATFORM_HOST: '0.0.0.0' }).join(), /PLATFORM_HOST is 0\.0\.0\.0/)
  assert.deepEqual(demoSuiteProblems({ PLATFORM_HOST: 'localhost' }), [])
  assert.match(demoSuiteProblems({ PLATFORM_OIDC_ISSUER: 'https://idp.example', PLATFORM_OIDC_AUDIENCE: 'x' }).join(), /Real identity provider settings.*PLATFORM_OIDC_ISSUER, PLATFORM_OIDC_AUDIENCE/)
  assert.equal(demoSuiteProblems({ NODE_ENV: 'production', HIGHERED_DATABASE_URL: 'x', PLATFORM_HOST: '10.0.0.5' }).length, 3)
})

test('the server settings are loopback, demonstration data and simulated sign-in, with no secret and one allowed origin', () => {
  const settings = demoServerEnvironment({ ports: DEMO_PORTS, dataDir: '/tmp/demo-data' })
  assert.equal(settings.PLATFORM_HOST, LOOPBACK)
  assert.equal(settings.PLATFORM_DEMONSTRATION_DATA, 'true')
  assert.equal(settings.PLATFORM_OIDC_STUB, 'true')
  assert.equal(settings.PLATFORM_DEMO_PUBLISH_ACCESS_POLICY, 'true', 'the launcher asks the server to seed the demonstration access policy')
  assert.equal(settings.PLATFORM_ORIGINS, `http://${LOOPBACK}:${DEMO_PORTS.suite}`)
  assert.equal(settings.PLATFORM_OIDC_REDIRECT_URI, `http://${LOOPBACK}:${DEMO_PORTS.suite}/v1/platform/auth/callback`)
  assert.notEqual(settings.NODE_ENV, 'production')
  for (const name of Object.keys(settings)) assert.doesNotMatch(name, /SECRET|TOKEN|PASSWORD|DATABASE|API_KEY/, `${name} must not carry a secret`)
})

test('a refused or blocked start spawns nothing and leaves no record', async () => {
  const run = path.join(ROOT, '.data', 'demo-suite', 'run.json')
  const before = fs.existsSync(run)
  await assert.rejects(startDemoSuite({ env: { NODE_ENV: 'production' } }), /did not start:\n- NODE_ENV is production/)
  const [free] = await freePorts(1)
  const blocker = await new Promise((resolve) => { const s = net.createServer().listen(0, LOOPBACK, () => resolve(s)) })
  const taken = blocker.address().port
  try {
    await assert.rejects(startDemoSuite({ ports: { api: taken, suite: free, showcase: free + 1 }, env: {} }), new RegExp(`Port ${taken} \\(api\\) is in use`))
  } finally { await new Promise((resolve) => blocker.close(resolve)) }
  assert.equal(fs.existsSync(run), before)
})

test('one start brings up the server, ui-suite and the showcase; a person signs in through the suite origin; stop frees every port', { timeout: 150000 }, async () => {
  const [api, suite, showcase] = await freePorts(3)
  const stack = await startDemoSuite({ ports: { api, suite, showcase }, env: {}, reset: true })
  let stopped = false
  try {
    assert.equal((await fetch(`${stack.urls.api}/v1/platform/health`)).status, 200)
    assert.equal((await fetch(`${stack.urls.suite}/v1/platform/health`)).status, 200, 'the suite reaches the server through its own origin')
    assert.equal((await fetch(stack.urls.showcase)).status, 200)
    assert.equal((await fetch(`${stack.urls.suite}/`)).status, 200)

    // The simulated provider, driven the way a browser drives it, entirely through the suite origin.
    const keep = (response, jar) => { for (const line of response.headers.getSetCookie()) { const pair = line.split(';')[0]; if (!pair.endsWith('=')) jar.set(pair.split('=')[0], pair) } }
    const signIn = async (who) => {
      const jar = new Map()
      const cookies = () => [...jar.values()].join('; ')
      const login = await fetch(`${stack.urls.suite}/v1/platform/auth/login?login_hint=${who}&returnTo=/`, { redirect: 'manual' })
      keep(login, jar)
      assert.equal(login.status, 302)
      const authorized = await fetch(login.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
      assert.equal(authorized.status, 302)
      const callback = await fetch(authorized.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
      keep(callback, jar)
      assert.equal(callback.status, 302)
      const session = await fetch(`${stack.urls.suite}/v1/platform/auth/session`, { headers: { cookie: cookies() } })
      assert.equal(session.status, 200)
      return { body: await session.json(), cookies }
    }
    const { body } = await signIn('student')
    assert.deepEqual(body.actor.roles, ['student'])
    assert.equal(body.actor.person.status, 'matched')
    // Step 7.10.61: the demonstration access policy is seeded, so every persona has scopes instead of an empty list.
    assert.ok(body.scopes.length > 0, 'the student has scopes')
    for (const who of ['advisor', 'registrar', 'admin']) assert.ok((await signIn(who)).body.scopes.length > 0, `${who} has scopes`)
    const admin = await signIn('admin')
    const policy = await (await fetch(`${stack.urls.suite}/v1/platform/access-policy`, { headers: { cookie: admin.cookies() } })).json()
    assert.equal(policy.published.length, 1)
    assert.match(policy.published[0].policy.title, /^Demonstration access policy/)
    assert.equal(policy.published[0].reviews.length, 1)
    assert.notEqual(policy.published[0].reviews[0].actorId, policy.published[0].authorId)
  } finally {
    await stack.stop(); stopped = true
  }
  assert.ok(stopped)
  for (const url of [stack.urls.api, stack.urls.suite, stack.urls.showcase]) assert.equal(await reachable(url), false, `${url} must be closed after stop`)
  assert.equal(fs.existsSync(path.join(ROOT, '.data', 'demo-suite', 'run.json')), false)
})

test('a real-data setting kept in .env.local cannot reach the demo server, and the model settings still can', () => {
  const blanked = demoBlankedEnvironment()
  const given = demoApiEnvironment({ base: { PATH: '/usr/bin' }, ports: DEMO_PORTS, dataDir: '/tmp/demo-data' })
  assert.equal(given.HIGHERED_DATABASE_URL, '')
  assert.equal(given.PLATFORM_OIDC_ISSUER, '')
  assert.equal(given.PLATFORM_DEMONSTRATION_DATA, 'true')
  assert.equal(given.PATH, '/usr/bin')
  assert.ok(DEMO_BLANKED_SETTINGS.includes('HIGHERED_DATABASE_URL'))
  assert.ok(DEMO_BLANKED_SETTINGS.includes('PLATFORM_OIDC_ISSUER'))
  assert.ok(Object.values(blanked).every((value) => value === ''), 'every one is passed empty')
  for (const name of ['HIGHERED_AI_AIROUTER_TOKEN', 'HIGHERED_AI_AIROUTER_BASE_URL', 'HIGHERED_AI_ORDER', 'PLATFORM_AGENT_MODE', 'PLATFORM_AGENT_RECORDINGS']) assert.ok(!(name in blanked), `${name} must still reach the server`)
  // The mechanism the launcher relies on, run for real: a file in the working directory does not override an empty variable.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-env-'))
  try {
    fs.writeFileSync(path.join(dir, '.env.local'), 'HIGHERED_DATABASE_URL=postgres://example/db\nPLATFORM_OIDC_ISSUER=https://idp.example\nHIGHERED_AI_ORDER=airouter\n')
    const env = { PATH: process.env.PATH, ...blanked }
    const out = spawnSync(process.execPath, ['-e', "process.loadEnvFile('.env.local'); console.log(JSON.stringify([process.env.HIGHERED_DATABASE_URL, process.env.PLATFORM_OIDC_ISSUER, process.env.HIGHERED_AI_ORDER]))"], { cwd: dir, env, encoding: 'utf8' })
    assert.deepEqual(JSON.parse(out.stdout), ['', '', 'airouter'])
    // Without the blanking the database URL would win, which is the failure the owner saw.
    const bare = spawnSync(process.execPath, ['-e', "process.loadEnvFile('.env.local'); console.log(process.env.HIGHERED_DATABASE_URL)"], { cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8' })
    assert.equal(bare.stdout.trim(), 'postgres://example/db')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  assert.match(demoSuiteProblems({ HIGHERED_DATABASE_URL: 'postgres://example/db' }).join(), /HIGHERED_DATABASE_URL/, 'the guard on the shell is unchanged')
})
