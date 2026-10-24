import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { buildAllowlist } from './allowlist.js'
import { createProcessManager } from './processes.js'
import { createLauncherServer } from './server.js'

const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const until = async (check, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const value = await check(); if (value) return value; await new Promise((r) => setTimeout(r, 25)) } throw new Error('timed out') }

// A raw request, so Host and Origin can be set to anything (fetch will not let a test lie about them).
const request = (port, { method = 'GET', path = '/', headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path, headers, setHost: false }, (res) => {
    let body = ''
    res.on('data', (chunk) => { body += chunk })
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body, json: () => JSON.parse(body) }))
  })
  req.on('error', reject)
  req.end()
})

const start = async () => {
  const appPort = await freePort()
  const entries = buildAllowlist({ catalog: { modules: [
    { id: 'demo', title: 'Demo', kind: 'app', dev: { command: 'npm run dev:demo', port: appPort, base: '/demo/' } },
    { id: 'odd', title: 'Odd', kind: 'app', dev: { command: 'node evil.js', port: null } },
  ] } })
  const spawned = []
  const manager = createProcessManager({
    entries, root: process.cwd(), killGraceMs: 1500,
    launch: (entry) => { spawned.push(entry.launch); return { file: process.execPath, args: ['-e', `require('net').createServer().listen(${appPort}, '127.0.0.1'); setInterval(() => {}, 1000)`] } },
  })
  const launcher = createLauncherServer({ manager, entries, token: 'k'.repeat(32) })
  const port = await launcher.listen(0)
  const host = `127.0.0.1:${port}`
  const auth = { host, 'x-launcher-token': launcher.token }
  const post = { ...auth, origin: `http://${host}` }
  return { launcher, manager, port, host, auth, post, spawned, close: async () => { manager.stopAllNow(); await launcher.close() } }
}

test('it listens on 127.0.0.1 only', async (t) => {
  const s = await start()
  t.after(s.close)
  assert.equal(s.launcher.server.address().address, '127.0.0.1')
})

test('the page and its files are served with a strict policy and no inline code', async (t) => {
  const s = await start()
  t.after(s.close)
  const page = await request(s.port, { headers: { host: s.host } })
  assert.equal(page.status, 200)
  assert.match(page.headers['content-security-policy'], /script-src 'self'/)
  assert.doesNotMatch(page.headers['content-security-policy'], /unsafe-inline/)
  assert.doesNotMatch(page.body, /<script>|onclick=|style=/)
  assert.equal(page.headers['access-control-allow-origin'], undefined)
  assert.equal((await request(s.port, { path: '/launcher.js', headers: { host: s.host } })).status, 200)
  assert.equal((await request(s.port, { path: '/launcher.css', headers: { host: s.host } })).status, 200)
})

test('the list shows each module with its state, address and whether it can start; the command is never sent to the page', async (t) => {
  const s = await start()
  t.after(s.close)
  const list = (await request(s.port, { path: '/api/modules', headers: s.auth })).json().modules
  assert.deepEqual(list.map((item) => [item.id, item.state, item.startable]), [['demo', 'stopped', true], ['odd', 'stopped', false]])
  assert.match(list[0].url, /^http:\/\/localhost:\d+\/demo\/$/)
  assert.equal(JSON.stringify(list).includes('npm'), false)
})

test('start, running, log and stop work through the page, and the command comes from the allowlist', async (t) => {
  const s = await start()
  t.after(s.close)
  const started = await request(s.port, { method: 'POST', path: '/api/modules/demo/start', headers: s.post })
  assert.equal(started.status, 200)
  assert.deepEqual(s.spawned, [{ file: 'npm', args: ['run', 'dev:demo'] }])
  await until(async () => (await request(s.port, { path: '/api/modules/demo/status', headers: s.auth })).json().state === 'running')
  assert.equal((await request(s.port, { path: '/api/modules/demo/log', headers: s.auth })).status, 200)
  const again = await request(s.port, { method: 'POST', path: '/api/modules/demo/start', headers: s.post })
  assert.equal(again.status, 409)
  const stopped = await request(s.port, { method: 'POST', path: '/api/modules/demo/stop', headers: s.post })
  assert.equal(stopped.json().state, 'stopped')
})

test('a foreign Host, a foreign or missing Origin on a change, or a bad token is refused and starts nothing', async (t) => {
  const s = await start()
  t.after(s.close)
  const attempts = [
    { method: 'POST', path: '/api/modules/demo/start', headers: { ...s.post, host: 'evil.example.com' }, status: 403 },
    { method: 'POST', path: '/api/modules/demo/start', headers: { ...s.post, origin: 'https://evil.example.com' }, status: 403 },
    { method: 'POST', path: '/api/modules/demo/start', headers: s.auth, status: 403 },
    { method: 'POST', path: '/api/modules/demo/start', headers: { ...s.post, 'x-launcher-token': 'wrong' }, status: 401 },
    { method: 'POST', path: '/api/modules/demo/start', headers: { host: s.host, origin: `http://${s.host}` }, status: 401 },
    { method: 'GET', path: '/api/modules', headers: { host: s.host }, status: 401 },
  ]
  for (const { status, ...attempt } of attempts) assert.equal((await request(s.port, attempt)).status, status, JSON.stringify(attempt.headers))
  assert.deepEqual(s.spawned, [])
  assert.deepEqual(s.manager.startedHere(), [])
})

test('a request cannot name a command: only a known module id and a fixed action are routed', async (t) => {
  const s = await start()
  t.after(s.close)
  for (const path of ['/api/modules/odd/start', '/api/modules/rm%20-rf/start', '/api/modules/..%2F..%2Fetc/start', '/api/modules/demo/exec', '/api/modules/demo%00/start', '/api/command']) {
    const response = await request(s.port, { method: 'POST', path, headers: s.post })
    assert.ok([403, 404].includes(response.status), `${path} -> ${response.status}`)
  }
  assert.deepEqual(s.spawned, [])
  assert.equal((await request(s.port, { method: 'GET', path: '/api/modules/demo/start', headers: s.auth })).status, 405)
  // Extra text in the address is ignored: what runs is still the allowlisted command for that id.
  assert.equal((await request(s.port, { method: 'POST', path: '/api/modules/demo/start?cmd=ls&args=--host', headers: s.post })).status, 200)
  assert.deepEqual(s.spawned, [{ file: 'npm', args: ['run', 'dev:demo'] }])
  assert.equal((await request(s.port, { method: 'POST', path: '/api/modules', headers: s.post })).status, 405)
})
