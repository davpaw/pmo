import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEMO_PORTS, LOOPBACK, demoServerEnvironment, demoSuiteProblems, startDemoSuite } from './demo-suite.js'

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
    const jar = new Map()
    const cookies = () => [...jar.values()].join('; ')
    const login = await fetch(`${stack.urls.suite}/v1/platform/auth/login?login_hint=student&returnTo=/`, { redirect: 'manual' })
    keep(login, jar)
    assert.equal(login.status, 302)
    const authorized = await fetch(login.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
    assert.equal(authorized.status, 302)
    const callback = await fetch(authorized.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
    keep(callback, jar)
    assert.equal(callback.status, 302)
    const session = await fetch(`${stack.urls.suite}/v1/platform/auth/session`, { headers: { cookie: cookies() } })
    assert.equal(session.status, 200)
    const body = await session.json()
    assert.deepEqual(body.actor.roles, ['student'])
    assert.equal(body.actor.person.status, 'matched')
  } finally {
    await stack.stop(); stopped = true
  }
  assert.ok(stopped)
  for (const url of [stack.urls.api, stack.urls.suite, stack.urls.showcase]) assert.equal(await reachable(url), false, `${url} must be closed after stop`)
  assert.equal(fs.existsSync(path.join(ROOT, '.data', 'demo-suite', 'run.json')), false)
})
