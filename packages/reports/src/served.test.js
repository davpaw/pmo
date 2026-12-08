import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * Starts the real server script and publishes data over HTTP, so what is tested is the wiring in scripts/serve-platform.mjs
 * for the academics, people, compliance and report reads, and not a copy of it. Nothing outside the test is touched: a data
 * directory of its own, no database, no sign-in provider, development tokens on.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE']

const startServer = async () => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-served-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', PLATFORM_DEMONSTRATION_DATA: 'true' }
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

test('over real HTTP the academics, people, compliance and report reads show what a college published', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const load = async (entity, rows) => {
    const staged = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(staged.status, 201, JSON.stringify(staged.body))
    const done = await server.call('steward-demo', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
    assert.equal(done.status, 200, JSON.stringify(done.body))
  }
  const before = await server.call('admin-demo', 'GET', '/v1/people/directory', { query: { role: 'advisor' } })
  assert.equal(before.status, 200)
  assert.ok(before.body.data.entries.length > 0, 'demonstration staff until a college publishes its own')

  await load('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load('programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load('courses', [{ course_code: 'CS 101', title: 'Intro', credits: '3', subject: 'CS' }])
  await load('staff', [{ staff_id: 'E-ADV', name: 'Sam Advisor', email: 'sam@college.edu', role: 'advisor', department: 'Computing' }])
  await load('role_assignments', [{ staff_id: 'E-ADV', role: 'advisor', scope: 'Computing', status: 'active' }])
  await load('students', [{ student_id: 'student-full', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await load('grades', [{ student_id: 'student-full', term_code: 'F26', course_code: 'CS 101', credits: 3, grade: 'A' }])
  await load('compliance_obligations', [{ obligation_id: 'OB-1', name: 'FERPA training', regulation: 'FERPA', due_date: '2026-12-01', status: 'current' }])
  await load('compliance_attestations', [{ obligation_id: 'OB-1', staff_id: 'E-ADV', status: 'pending' }])

  const directory = await server.call('admin-demo', 'GET', '/v1/people/directory')
  assert.deepEqual(directory.body.data.entries, [{ role: 'advisor', scope: 'Computing', name: 'Sam Advisor' }])

  const progress = await server.call('student-full', 'GET', '/v1/academics/degree-progress')
  assert.equal(progress.status, 200, JSON.stringify(progress.body))
  assert.equal(progress.body.data.creditsEarned, 3)
  assert.equal(progress.body.data.major, 'Computer Science')
  assert.equal(progress.body.data.requirements, 'not loaded')

  const completion = await server.call('admin-demo', 'GET', '/v1/compliance/obligation', { query: { view: 'completion' } })
  assert.deepEqual(completion.body.data.obligations.map((row) => [row.obligationId, row.assigned, row.outstanding]), [['OB-1', 1, 1]])

  const housing = await server.call('exec-demo', 'GET', '/v1/reports/dashboard', { query: { name: 'housing' } })
  assert.equal(housing.status, 200)
  assert.equal(housing.body.data.found, true, 'housing is not published yet, so the demonstration data answers, as it does for the other readers')
})
