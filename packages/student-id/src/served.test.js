import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** Starts the real server script and publishes over HTTP, so the wiring in scripts/serve-platform.mjs is what is tested. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE']

const startServer = async () => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-served-id-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true' }
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const end = Date.now() + 30_000
  while (!/reviewer-1\s+\S+\s+\S+/.test(output) || !/Development tokens/.test(output) || !/exec-demo\s+\S+\s+\S+/.test(output)) {
    if (Date.now() > end || child.exitCode !== null) { child.kill(); throw new Error(`the server did not start: ${output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300)}`) }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  // Explicit synthetic institutional approval belongs to this test, never to server startup.
  const fixturePolicy = JSON.parse(fs.readFileSync(path.join(root, 'packages/platform-server/src/access-policy.test-fixture.json'), 'utf8'))
  const fixtureToken = id => output.match(new RegExp(`^\\s+${id}\\s+\\S+\\s+(\\S+)`, 'm'))?.[1]
  const accessCall = async (token, endpoint, body) => {
    const response = await fetch(`http://127.0.0.1:${port}/v1/platform/access-policy${endpoint}`, {method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body)})
    const value = await response.json();assert.ok(response.ok, JSON.stringify(value));return value
  }
  const author = fixtureToken('admin-demo'), reviewer = fixtureToken('reviewer-1')
  const {draft} = await accessCall(author, '/drafts', {policy:fixturePolicy,changeNote:'Install explicit synthetic policy for this served-read test.'})
  await accessCall(reviewer, `/drafts/${draft.id}/review`, {expectedRevision:draft.revision,rationale:'Independently reviewed this synthetic served-read fixture.'})
  await accessCall(author, `/drafts/${draft.id}/publish`, {expectedRevision:draft.revision})
  const tokens = Object.fromEntries([...output.matchAll(/^\s+(\S+-(?:demo|full))\s+\S+\s+(\S+)\s*$/gm)].map((match) => [match[1], match[2]]))
  const call = (actorId, method, pathname, { query = {}, body } = {}) => fetch(`http://127.0.0.1:${port}${pathname}?${new URLSearchParams(query)}`, {
    method, headers: { authorization: `Bearer ${tokens[actorId]}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  }).then(async (response) => ({ status: response.status, body: await response.json() }))
  return { call, stop: () => { child.kill('SIGTERM'); fs.rmSync(dataDir, { recursive: true, force: true }) } }
}

test('over real HTTP a student sees their published credential, aid verification and review, and rebuilds need no restart', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const load = async (entity, rows) => {
    const staged = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(staged.status, 201, JSON.stringify(staged.body))
    const done = await server.call('steward-demo', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
    assert.equal(done.status, 200, JSON.stringify(done.body))
  }
  const before = await server.call('student-full', 'GET', '/v1/identity/credential-status')
  assert.equal(before.body.data.notLoaded, true, 'nothing published, and demonstration data is off')

  await load('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load('programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load('students', [{ student_id: 'student-full', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await load('id_credentials', [{ student_id: 'student-full', card_status: 'active', photo_status: 'accepted', issued_date: '2026-08-20' }])
  await load('aid_verifications', [{ student_id: 'student-full', aid_year: '2026-27', status: 'pending', documents: 'Tax transcript' }])
  await load('sap_reviews', [{ student_id: 'student-full', term_code: 'F26', status: 'warning', gpa: 1.5, pace: 60 }])

  const credential = await server.call('student-full', 'GET', '/v1/identity/credential-status')
  assert.deepEqual([credential.body.data.status, credential.body.data.cardEnding, credential.body.data.accessNotLoaded, credential.body.data.issuedAt], ['active', null, true, '2026-08-20T00:00:00.000Z'])

  const aid = await server.call('student-full', 'GET', '/v1/student-aid/aid-summary')
  assert.equal(aid.status, 200, JSON.stringify(aid.body))
  assert.deepEqual(aid.body.data.pending.map((item) => item.label), ['Tax transcript is needed for verification.'])

  const eligibility = await server.call('student-full', 'GET', '/v1/aid-eligibility/eligibility')
  assert.equal(eligibility.status, 200, JSON.stringify(eligibility.body))
  assert.deepEqual(eligibility.body.data.review, { status: 'warning', term: 'F26' })
})
