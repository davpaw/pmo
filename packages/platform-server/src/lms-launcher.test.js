import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rosterOfClass } from './educator-classes.js'
import { LMS_ENV, describeLmsSettings, lmsSettingsFromEnvironment } from './lms-settings.js'

// Step 8.81.12: the platform launcher reads the LMS settings. These tests start the REAL scripts/serve-platform.mjs, with and without
// the settings, and call it. Every credential here is an obviously fake placeholder, and none may appear anywhere the server writes.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CLASS = 'bio-201-p2'
const FAKE_KEY = 'FAKE-LMS-APP-KEY-placeholder'
const FAKE_SECRET = 'FAKE-LMS-APP-SECRET-placeholder'
const LMS_HOST = 'lms.example.test'
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE', 'PLATFORM_AUDIT_CHECKPOINT_FILE', ...Object.values(LMS_ENV)]
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => (item.isDirectory() ? files(path.join(dir, item.name)) : [path.join(dir, item.name)]))

/** A stand-in Blackboard on a local port; the launcher's fetch is pointed at it so the https address never leaves the machine. */
const fakeBlackboard = async (students, { fail = false } = {}) => {
  const seen = []
  const authorized = (request) => request.headers.authorization === `Basic ${Buffer.from(`${FAKE_KEY}:${FAKE_SECRET}`).toString('base64')}`
  const server = http.createServer((request, response) => {
    seen.push(request.url)
    const send = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)) }
    if (fail) return send(500, { error: `denied for ${FAKE_KEY}` })
    if (request.url.endsWith('/oauth2/token')) return authorized(request) ? send(200, { access_token: 'fake-access-token-placeholder' }) : send(401, {})
    if (request.headers.authorization !== 'Bearer fake-access-token-placeholder') return send(401, {})
    if (request.url.endsWith('/gradebook/columns')) return send(200, { results: [{ id: '_1_1', externalId: 'course', name: 'Course grade' }] })
    if (request.url.includes('/gradebook/columns/')) return send(200, { results: students.map((id, index) => ({ externalId: id, text: ['A', 'B', 'C'][index % 3] })) })
    return send(404, {})
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { port: server.address().port, seen, close: () => new Promise((resolve) => server.close(resolve)) }
}

const startLauncher = async ({ lmsPort, extraEnv = {} } = {}) => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-lms-launch-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', HIGHERED_INSTITUTION_POLICY_FILE: '', ...extraEnv }
  // Neutralize .env.local, and send the one fake https address to the local stand-in. Nothing else is rewritten.
  const hook = `process.loadEnvFile=()=>{};const f=globalThis.fetch;globalThis.fetch=(u,i)=>{const s=String(u);return s.startsWith('https://${LMS_HOST}')?f(s.replace('https://${LMS_HOST}','http://127.0.0.1:${lmsPort ?? 1}'),i):f(u,i)}`
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(hook)}`, path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const end = Date.now() + 60_000
  while (!/^\s+educator-demo[^\S\r\n]+\S+[^\S\r\n]+\S+\r?\n/m.test(output)) {
    if (Date.now() > end || child.exitCode !== null) { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); throw new Error(`the launcher did not start: ${output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300)}`) }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const token = /^\s+educator-demo\s+\S+\s+(\S+)/m.exec(output)[1]
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const call = async (method, pathname, body) => {
    const response = await fetch(`http://127.0.0.1:${port}${pathname}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const text = await response.text()
    return { status: response.status, text, body: JSON.parse(text) }
  }
  return { call, dataDir, output: () => output, stop: async () => { child.kill('SIGTERM'); await exited } }
}

/** Nothing the launcher printed, returned or wrote may hold a credential value (or the base64 of them). */
const assertNoCredential = (launcher, responses) => {
  const needles = [FAKE_KEY, FAKE_SECRET, Buffer.from(`${FAKE_KEY}:${FAKE_SECRET}`).toString('base64'), 'fake-access-token-placeholder']
  const haystacks = [['launcher output', launcher.output()], ...responses.map((text, index) => [`response ${index}`, text]), ...files(launcher.dataDir).map((file) => [`file ${path.relative(launcher.dataDir, file)}`, fs.readFileSync(file, 'utf8')])]
  for (const [where, text] of haystacks) for (const needle of needles) assert.ok(!text.includes(needle), `${where} holds a credential value`)
}

test('settings are read by name: absent, partial, unusable and complete, and no description holds a value', () => {
  const none = lmsSettingsFromEnvironment({})
  assert.deepEqual(none.lmsGrades, {}); assert.equal(none.state.connected, false); assert.equal(none.state.configured, false)
  assert.match(describeLmsSettings(none.state), /not connected \(HIGHERED_LMS_URL, HIGHERED_LMS_APP_KEY, HIGHERED_LMS_APP_SECRET not set\)/)
  const partial = lmsSettingsFromEnvironment({ HIGHERED_LMS_URL: `https://${LMS_HOST}`, HIGHERED_LMS_APP_KEY: FAKE_KEY })
  assert.deepEqual(partial.lmsGrades, {}); assert.deepEqual(partial.state.missing, ['HIGHERED_LMS_APP_SECRET'])
  assert.ok(!describeLmsSettings(partial.state).includes(FAKE_KEY))
  for (const url of ['http://lms.example.test', `https://user:${FAKE_SECRET}@${LMS_HOST}`, `https://${LMS_HOST}/?k=${FAKE_KEY}`, 'not a url']) {
    const bad = lmsSettingsFromEnvironment({ HIGHERED_LMS_URL: url, HIGHERED_LMS_APP_KEY: FAKE_KEY, HIGHERED_LMS_APP_SECRET: FAKE_SECRET })
    assert.deepEqual(bad.lmsGrades, {}); assert.deepEqual(bad.state.invalid, ['HIGHERED_LMS_URL'])
    const line = describeLmsSettings(bad.state)
    assert.ok(!line.includes(FAKE_KEY) && !line.includes(FAKE_SECRET) && !line.includes('user:'), 'the line shows names only')
  }
  const full = lmsSettingsFromEnvironment({ HIGHERED_LMS_URL: `https://${LMS_HOST}/`, HIGHERED_LMS_APP_KEY: FAKE_KEY, HIGHERED_LMS_APP_SECRET: FAKE_SECRET })
  assert.equal(full.state.connected, true); assert.equal(full.state.host, LMS_HOST)
  const line = describeLmsSettings(full.state)
  assert.ok(line.includes(LMS_HOST) && !line.includes(FAKE_KEY) && !line.includes(FAKE_SECRET))
})

test('the real launcher with the LMS settings builds the adapter, and the import runs against it', async (t) => {
  const students = rosterOfClass('educator-1', CLASS).roster.map((student) => student.id)
  const lms = await fakeBlackboard(students)
  t.after(lms.close)
  const launcher = await startLauncher({ lmsPort: lms.port, extraEnv: { HIGHERED_LMS_URL: `https://${LMS_HOST}`, HIGHERED_LMS_APP_KEY: FAKE_KEY, HIGHERED_LMS_APP_SECRET: FAKE_SECRET } })
  t.after(async () => { await launcher.stop(); fs.rmSync(launcher.dataDir, { recursive: true, force: true }) })
  assert.match(launcher.output(), new RegExp(`Learning management system: Blackboard import connected at ${LMS_HOST}`))
  const before = await launcher.call('GET', '/v1/platform/educator/lms')
  assert.equal(before.status, 200)
  assert.equal(before.body.configured, true)
  assert.deepEqual(before.body.sources.api, { system: 'Blackboard', host: LMS_HOST })
  assert.equal(before.body.lastRun, null)
  const staged = await launcher.call('POST', `/v1/platform/educator/lms/${CLASS}/api`, {})
  assert.equal(staged.status, 200)
  assert.equal(staged.body.via, 'api')
  assert.equal(staged.body.rows.length, students.length)
  assert.ok(lms.seen.some((url) => url.endsWith('/oauth2/token')), 'the adapter reached the stand-in LMS')
  const after = await launcher.call('GET', '/v1/platform/educator/lms')
  assert.equal(after.body.lastRun.outcome, 'staged'); assert.equal(after.body.lastRun.via, 'api'); assert.equal(after.body.lastRun.rows, students.length)
  assert.equal(Number.isNaN(Date.parse(after.body.lastRun.at)), false)
  assertNoCredential(launcher, [before.text, staged.text, after.text])
})

test('the real launcher with a failing LMS stages nothing, says so plainly, and leaks no credential', async (t) => {
  const lms = await fakeBlackboard([], { fail: true })
  t.after(lms.close)
  const launcher = await startLauncher({ lmsPort: lms.port, extraEnv: { HIGHERED_LMS_URL: `https://${LMS_HOST}`, HIGHERED_LMS_APP_KEY: FAKE_KEY, HIGHERED_LMS_APP_SECRET: FAKE_SECRET } })
  t.after(async () => { await launcher.stop(); fs.rmSync(launcher.dataDir, { recursive: true, force: true }) })
  const failed = await launcher.call('POST', `/v1/platform/educator/lms/${CLASS}/api`, {})
  assert.equal(failed.status, 502); assert.equal(failed.body.error.code, 'LMS_READ_FAILED')
  const status = await launcher.call('GET', '/v1/platform/educator/lms')
  assert.equal(status.body.lastRun.outcome, 'failed'); assert.equal(status.body.lastRun.rows, 0)
  assertNoCredential(launcher, [failed.text, status.text])
})

test('the real launcher without the settings says no LMS is connected, and nothing fails', async (t) => {
  const launcher = await startLauncher()
  t.after(async () => { await launcher.stop(); fs.rmSync(launcher.dataDir, { recursive: true, force: true }) })
  assert.match(launcher.output(), /Learning management system: not connected \(HIGHERED_LMS_URL, HIGHERED_LMS_APP_KEY, HIGHERED_LMS_APP_SECRET not set\)/)
  const status = await launcher.call('GET', '/v1/platform/educator/lms')
  assert.equal(status.status, 200)
  assert.equal(status.body.configured, false)
  assert.deepEqual(status.body.sources, { api: null, file: false })
  assert.deepEqual(status.body.notConnected, { missing: [], invalid: [] })
  assert.equal(status.body.lastRun, null)
  const staged = await launcher.call('POST', `/v1/platform/educator/lms/${CLASS}/api`, {})
  assert.equal(staged.status, 409); assert.equal(staged.body.error.code, 'LMS_NOT_CONFIGURED')
  assertNoCredential(launcher, [status.text, staged.text])
})

test('the real launcher with only some settings names the missing ones, never a value', async (t) => {
  const launcher = await startLauncher({ extraEnv: { HIGHERED_LMS_URL: `https://${LMS_HOST}`, HIGHERED_LMS_APP_KEY: FAKE_KEY } })
  t.after(async () => { await launcher.stop(); fs.rmSync(launcher.dataDir, { recursive: true, force: true }) })
  assert.match(launcher.output(), /not connected \(not set: HIGHERED_LMS_APP_SECRET\)/)
  const status = await launcher.call('GET', '/v1/platform/educator/lms')
  assert.equal(status.body.configured, false)
  assert.deepEqual(status.body.notConnected.missing, ['HIGHERED_LMS_APP_SECRET'])
  assert.equal((await launcher.call('POST', `/v1/platform/educator/lms/${CLASS}/api`, {})).status, 409)
  assertNoCredential(launcher, [status.text])
})
