import {publishFixtureAccess} from './access-policy.test-support.mjs'
import { createDictionaryStore } from './dictionary-store.js'
import { createPlatformStorage } from './file-storage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SESSION_COOKIE } from './sign-in.js'
import { DEFAULT_REVIEW_RULE } from '../../../src/contracts/services-policies.js'
import { DEFAULT_CAMPUS_RULES } from '../../../src/contracts/campus-policies.js'

/**
 * Starts the real server script and calls it, so what is tested is what is wired in scripts/serve-platform.mjs and not a
 * copy of it. The environment is set so nothing outside the test is touched: a data directory of its own, no database,
 * no sign-in provider, and the development tokens on.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const BLANK = ['HIGHERED_DATABASE_URL', 'PLATFORM_OIDC_ISSUER', 'PLATFORM_OIDC_AUDIENCE', 'PLATFORM_OIDC_JWKS_URI', 'PLATFORM_OIDC_ROLE_MAP_FILE', 'PLATFORM_OIDC_CLIENT_ID', 'PLATFORM_OIDC_REDIRECT_URI', 'PLATFORM_SESSION_SECRET', 'PLATFORM_OIDC_CLIENT_SECRET', 'PLATFORM_OIDC_STUB', 'PLATFORM_OIDC_PROVIDER_PROFILE', 'PLATFORM_AUDIT_CHECKPOINT_FILE']

const startServer = async (extraEnv = {}, policyData, preserveData = false) => {
  const port = await freePort()
  const dataDir = extraEnv.PLATFORM_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'highered-serve-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', ...extraEnv }
  // Isolated non-secret approved rules; never read or modify a developer's private configuration.
  env.HIGHERED_INSTITUTION_POLICY_FILE = ''
  if (policyData !== undefined) {
    env.HIGHERED_INSTITUTION_POLICY_FILE = path.join(dataDir, 'institution-rules.json')
    fs.writeFileSync(env.HIGHERED_INSTITUTION_POLICY_FILE, JSON.stringify(policyData))
  }
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const end = Date.now() + 30_000
  // stdout arrives in chunks: the first actor is not proof that all role tokens have arrived.
  while (!/Development tokens/.test(output) || !/^\s+exec-demo[^\S\r\n]+\S+[^\S\r\n]+\S+\r?\n/m.test(output)) {
    if (Date.now() > end || child.exitCode !== null) {
      child.kill()
      if (!preserveData) fs.rmSync(dataDir, { recursive: true, force: true })
      throw new Error(`the server did not start: ${output.replace(/[A-Za-z0-9_-]{24,}/g, '[token]').slice(0, 300)}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await publishFixtureAccess({url:`http://127.0.0.1:${port}`,authorToken:new RegExp('^\\s+admin-demo\\s+\\S+\\s+(\\S+)','m').exec(output)?.[1],reviewerToken:new RegExp('^\\s+reviewer-1\\s+\\S+\\s+(\\S+)','m').exec(output)?.[1]})
  const token = /institution-admin\s+(\S+)/.exec(output)[1]
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const get = (pathname, query = {}) => fetch(`http://127.0.0.1:${port}${pathname}?${new URLSearchParams(query)}`, { headers: { authorization: `Bearer ${token}` } })
  const tokens = Object.fromEntries([...output.matchAll(/^\s+(\S+-(?:demo|full))\s+\S+\s+(\S+)\s*$/gm)].map((match) => [match[1], match[2]]))
  const call = (actorId, method, pathname, { query = {}, body } = {}) => fetch(`http://127.0.0.1:${port}${pathname}?${new URLSearchParams(query)}`, {
    method, headers: { authorization: `Bearer ${tokens[actorId]}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  }).then(async (response) => ({ status: response.status, body: await response.json() }))
  return { get, call, port, token, exited, dataDir, output: () => output.replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]'), stop: async () => { child.kill('SIGTERM'); await exited; if (!preserveData) fs.rmSync(dataDir, { recursive: true, force: true }) } }
}

test('7.3.9 real launcher wires all nine academic executors, persists only executions, and refuses replay after restart', async (t) => {
  const wiring = fs.readFileSync(path.join(root, 'scripts', 'serve-platform.mjs'), 'utf8')
  for (const owner of ['Registration', 'Academics', 'Catalog']) assert.match(wiring, new RegExp(`create${owner}ActionHandlers\\(\\{ records: create${owner}ActionRecords\\(options\\) \\}\\)`))
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const units = [
    ['registration', 'override-request', 'student-full', 'advisor-demo'],
    ['registration', 'registration-change', 'student-full', 'admin-demo'],
    ['registration', 'schedule-plan', 'student-full', 'advisor-demo'],
    ['registration', 'waitlist', 'student-full', 'admin-demo'],
    ['academics', 'academic-plan', 'student-full', 'advisor-demo'],
    ['academics', 'advisor-appointment', 'student-full', 'admin-demo'],
    ['academics', 'learning-support', 'student-full', 'admin-demo'],
    ['catalog', 'release-publication', 'catalog-demo', 'registrar-demo'],
    ['catalog', 'source-review', 'catalog-demo', 'registrar-demo'],
  ]
  const executed = []
  for (const [owner, action, requester, approver] of units) {
    const file = path.join(server.dataDir, 'records', `${owner}-actions-v1.json`)
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    const draft = await server.call(requester, 'POST', `/v1/${owner}/${action}`, { body: { subject: requester, accessReason: 'Review academic decision.', payload: { sectionId: 'SEC-1', ...(action === 'release-publication' ? { releaseId: 'v2026.10.18-draft' } : {}) } } })
    if (action === 'release-publication') {
      assert.equal(draft.status, 403)
      assert.equal(draft.body.error.code, 'POLICY_DENIED', 'the demonstration catalog has unresolved conflicts; wiring must not bypass publication policy')
      assert.equal(fs.existsSync(file), false, 'a denied publication is not a recorded owner execution')
      continue
    }
    assert.equal(draft.status, 202, JSON.stringify(draft.body))
    const id = draft.body.proposal.id
    const early = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
    if (draft.body.proposal.status !== 'approved') {
      assert.notEqual(early.status, 200)
      const approved = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed by owning office.' } })
      assert.equal(approved.status, 200, `${owner}.${action}: ${JSON.stringify(approved.body)} draft=${JSON.stringify(draft.body.proposal)}`)
      assert.equal(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, before, 'approval alone is not a persisted execution')
      const done = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
      assert.equal(done.status, 200, JSON.stringify(done.body))
    } else assert.equal(early.status, 200, JSON.stringify(early.body))
    executed.push({ id, approver, owner })
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'))
    const row = rows.find((record) => record.proposalId === id)
    assert.equal(row.workUnitId, `highered.${owner}.${action}`)
    assert.equal(row.actorId, approver)
    assert.ok(row.policyVersions.length)
    assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  }
  const before = Object.fromEntries(['registration', 'academics', 'catalog'].map((owner) => [owner, fs.readFileSync(path.join(server.dataDir, 'records', `${owner}-actions-v1.json`), 'utf8')]))
  await server.stop()
  const restarted = await startServer({ PLATFORM_DATA_DIR: server.dataDir, PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
  t.after(restarted.stop)
  for (const { id, approver } of executed) assert.notEqual((await restarted.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })).status, 200)
  for (const [owner, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(server.dataDir, 'records', `${owner}-actions-v1.json`), 'utf8'), content)
})

test('7.3.9 each unreadable academic owner store stops the real launcher before it listens or prints tokens', async () => {
  for (const owner of ['registration', 'academics', 'catalog']) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-academic-corrupt-'))
    fs.mkdirSync(path.join(dataDir, 'records'))
    fs.writeFileSync(path.join(dataDir, 'records', `${owner}-actions-v1.json`), '{private-invalid-record')
    const refused = await startRefused({ PLATFORM_DATA_DIR: dataDir })
    assert.equal(refused.code, 1)
    assert.match(refused.output, new RegExp(`The ${owner} decision store cannot be read`))
    assert.doesNotMatch(refused.output, /Development tokens|private-invalid-record/)
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
})

test('4.7.27 real launcher persists decided repairs and payments, not intake or approval, and restart never repeats an outcome', async (t) => {
  const server = await startServer({}, undefined, true)
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const execute = async (requester, approver, pathname, payload, subject = 'student-full') => {
    const draft = await server.call(requester, 'POST', pathname, { body: { subject, accessReason: 'Owning office reviews the evidenced service record.', payload } })
    assert.equal(draft.status, 202, JSON.stringify(draft.body))
    const id = draft.body.proposal.id
    const approval = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Evidenced owner decision reviewed.' } })
    assert.equal(approval.status, 200, JSON.stringify(approval.body))
    const done = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
    assert.equal(done.status, 200, `${JSON.stringify(done.body)} ${server.output().split('\n').slice(-20).join('\n')}`)
    return id
  }
  const events = () => JSON.parse(fs.readFileSync(path.join(server.dataDir, 'ledger', 'audit-v1.json'), 'utf8')).map((entry) => entry.event).filter((event) => event.id.startsWith('event-owner-'))
  await execute('student-full', 'housing-demo', '/v1/housing/record-intake', { kind: 'repair', id: 'repair-1', trade: 'plumbing', evidenceRef: 'work-order:1' })
  await execute('student-full', 'housing-demo', '/v1/housing/record-intake', { kind: 'crew', id: 'crew-1', trade: 'plumbing', dailyCapacity: 1, evidenceRef: 'crew-roster:1' })
  assert.deepEqual(events(), [], 'intake and approval are not scheduled repairs')
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const repair = await execute('student-full', 'housing-demo', '/v1/housing/maintenance-schedule', { requestId: 'repair-1', crewId: 'crew-1', day: tomorrow })
  await execute('student-full', 'parking-demo', '/v1/parking/record-intake', { id: 'fine-1', violation: 'no-permit', issuedAt: new Date().toISOString(), evidenceRef: 'citation:1' })
  const payment = await execute('student-full', 'parking-demo', '/v1/parking/fine-payment', { citationId: 'fine-1', amountCents: 1000, receiptRef: 'cash-receipt:1' })
  assert.deepEqual(events().map((event) => event.type), ['housing.maintenance_scheduled', 'parking.fine_paid'])
  for (const event of events()) {
    assert.equal(event.actor.kind, 'person')
    assert.ok(event.causedBy.proposalId && event.policyVersions.length && event.payload.workspaceId)
  }
  const before = events().map((event) => event.id)
  assert.notEqual((await server.call('housing-demo', 'POST', `/v1/platform/proposals/${repair}/run`, { body: {} })).status, 200)
  assert.notEqual((await server.call('parking-demo', 'POST', `/v1/platform/proposals/${payment}/run`, { body: {} })).status, 200)
  assert.deepEqual(events().map((event) => event.id), before)
  const status = await server.call('student-full', 'GET', '/v1/housing/maintenance-status')
  assert.equal(status.body.data.requests[0].status, 'scheduled')
  const fine = await server.call('student-full', 'GET', '/v1/parking/fine-balance')
  assert.equal(fine.body.data.citations[0].paidCents, 1000)
  await server.stop()
  const restarted = await startServer({ PLATFORM_DATA_DIR: server.dataDir }, undefined, true)
  t.after(restarted.stop)
  assert.deepEqual(events().map((event) => event.id), before)
  assert.equal((await restarted.call('student-full', 'GET', '/v1/housing/maintenance-status')).body.data.requests[0].status, 'scheduled')
  assert.equal((await restarted.call('student-full', 'GET', '/v1/parking/fine-balance')).body.data.citations[0].paidCents, 1000)
})

test('4.7.27 launcher composes durable People grants/revocations into authorization and scheduled report recipients', async (t) => {
  // Demonstration data supplies aggregate report figures only, never owner decisions or role assignments.
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
  t.after(server.stop)
  const load = async (entity, rows) => {
    const stage = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(stage.status, 201, JSON.stringify(stage.body))
    assert.equal(stage.body.import.summary.rejected, 0)
    const published = await server.call('steward-demo', 'POST', `/v1/platform/imports/${stage.body.import.id}/publish`, { body: { rationale: 'Access owner reviewed the source table.' } })
    assert.equal(published.status, 200, JSON.stringify(published.body))
  }
  const decide = async (requester, approver, pathname, payload, subject = 'student-full') => {
    const draft = await server.call(requester, 'POST', pathname, { body: { subject, accessReason: 'Access owner reviews this specific role assignment.', payload } })
    assert.equal(draft.status, 202, JSON.stringify(draft.body))
    const id = draft.body.proposal.id
    const own = await server.call(requester, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Cannot approve myself.' } })
    assert.ok([403, 404, 409].includes(own.status), JSON.stringify(own.body))
    const approval = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed by a separate named owner.' } })
    assert.equal(approval.status, 200, JSON.stringify(approval.body))
    const run = await server.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
    assert.equal(run.status, 200, JSON.stringify(run.body))
  }
  const metric = (actor) => server.call(actor, 'GET', '/v1/reports/metric', { query: { metric: 'housing.occupancy' } })
  assert.equal((await metric('student-full')).status, 403)
  await load('staff', [
    { staff_id: 'student-full', name: 'New Researcher', email: 'new@college.edu', role: 'staff', department: 'arts' },
    { staff_id: 'id-office-demo', name: 'Former Researcher', email: 'former@college.edu', role: 'staff', department: 'arts' },
    { staff_id: 'dept-admin-demo', name: 'Access Owner', email: 'owner@college.edu', role: 'staff', department: 'arts' },
  ])
  const roles = [
    { staff_id: 'student-full', role: 'institutional-research', scope: 'arts', status: 'pending-approval' },
    { staff_id: 'id-office-demo', role: 'institutional-research', scope: 'arts', status: 'active', granted_date: '2026-01-01' },
  ]
  await load('role_assignments', roles)
  assert.equal((await metric('id-office-demo')).status, 200)
  await decide('dept-admin-demo', 'admin-demo', '/v1/people/role-decision', { assignmentId: 'RA-student-full-institutional-research-arts', decision: 'approve' })
  assert.equal((await metric('student-full')).status, 200, 'an existing bearer sees its newly granted role')
  await decide('admin-demo', 'dept-admin-demo', '/v1/people/access-certification', { scope: 'arts', keep: ['RA-student-full-institutional-research-arts'], revoke: ['RA-id-office-demo-institutional-research-arts'] })
  assert.equal((await metric('id-office-demo')).status, 403, 'revocation removes access on the next request')
  // A fresh import cannot resurrect a revoked row or undo the owner grant.
  await load('role_assignments', roles)
  assert.equal((await metric('id-office-demo')).status, 403)
  assert.equal((await metric('student-full')).status, 200)
  const directory = await server.call('admin-demo', 'GET', '/v1/people/directory', { query: { role: 'institutional-research' } })
  assert.match(JSON.stringify(directory.body), /New Researcher/)
  assert.doesNotMatch(JSON.stringify(directory.body), /Former Researcher/)
  const designed = await server.call('research-demo', 'POST', '/v1/platform/reports/design', { body: { question: 'Show housing occupancy by building.' } })
  assert.equal(designed.status, 200, JSON.stringify(designed.body))
  const saved = await server.call('research-demo', 'POST', '/v1/platform/reports', { body: { definition: {
    ...designed.body.design.definition, title: 'Role recipient regression',
    watch: { everyMinutes: 60, cooldownMinutes: 0, conditions: [{ id: 'occupied', metric: 'occupancy', test: 'value', op: 'gte', threshold: 0, scope: 'any' }] },
    delivery: { channel: 'inbox', audience: 'institutional-research', when: 'condition_met' },
  } } })
  assert.equal(saved.status, 201, JSON.stringify(saved.body))
  await decide('research-demo', 'steward-demo', '/v1/reports/report-build', { reportId: saved.body.report.id, version: saved.body.report.version }, 'research-demo')
  const reportFile = path.join(server.dataDir, 'records', 'reports-library-v1.json')
  const deadline = Date.now() + 75000
  let jobs = []
  while (!jobs.length && Date.now() < deadline) {
    jobs = JSON.parse(fs.readFileSync(reportFile, 'utf8')).library.deliveries
    if (!jobs.length) await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.deepEqual(jobs.map((job) => job.intent.to.id), ['student-full'], 'the real scheduler expands the owner table, not the stale import or a role token')
  const events = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'ledger', 'audit-v1.json'), 'utf8')).map((entry) => entry.event).filter((event) => event.id.startsWith('event-owner-'))
  assert.deepEqual(events.map((event) => event.type).sort(), ['people.access_review_certified', 'people.role_assignment_changed', 'people.role_assignment_changed'].sort())
  assert.ok(events.every((event) => event.actor.kind === 'person' && event.causedBy.proposalId && event.policyVersions.length && event.payload.workspaceId === 'people'))
  await server.stop()
  const restarted = await startServer({ PLATFORM_DATA_DIR: server.dataDir, PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
  t.after(restarted.stop)
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  assert.equal((await restarted.call('student-full', 'GET', '/v1/reports/metric', { query: { metric: 'housing.occupancy' } })).status, 200)
  assert.equal((await restarted.call('id-office-demo', 'GET', '/v1/reports/metric', { query: { metric: 'housing.occupancy' } })).status, 403)
  const after = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'ledger', 'audit-v1.json'), 'utf8')).map((entry) => entry.event).filter((event) => event.id.startsWith('event-owner-'))
  assert.deepEqual(after.map((event) => event.id), events.map((event) => event.id))
})

test('the operations reads are wired in the server script and answer from the demonstration timetable', async (t) => {
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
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
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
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

for (const custom of [false, true]) {
  test(`4.7.26 real launcher: ${custom ? 'approved' : 'default'} rules reach role-gated reads without inventing absent tables`, async (t) => {
    const reviewCadence = custom ? { intervalDays: 180, graceDays: 7 } : DEFAULT_REVIEW_RULE
    const campusRules = custom ? { ...DEFAULT_CAMPUS_RULES, roommate: { ...DEFAULT_CAMPUS_RULES.roommate, minScore: 70 }, fine: { lateAfterDays: 14, lateFeePct: 10 }, disclosure: { validHours: 24 }, moderation: { reviewAfterReports: 5 } } : DEFAULT_CAMPUS_RULES
    const server = await startServer({}, custom ? { reviewCadence, campusRules, sap: { maxAttemptedCredits: 150, renewalTerms: { Scholarship: { minGpa: 3 } } } } : undefined)
    t.after(server.stop)
    const review = await server.call('admin-demo', 'GET', '/v1/people/review-schedule')
    assert.equal(review.status, 200)
    assert.deepEqual(review.body.data.rule, reviewCadence)
    assert.equal(review.body.data.notRecorded, true)
    assert.equal(review.body.data.schedule, undefined, 'an unpublished role table is not a certified empty schedule')
    assert.equal((await server.call('student-full', 'GET', '/v1/people/review-schedule')).status, 403)
    for (const [actor, pathname, rule] of [
      ['housing-demo', '/v1/housing/roommate-matches', campusRules.roommate],
      ['student-full', '/v1/parking/fine-balance', campusRules.fine],
      ['safety-demo', '/v1/safety/disclosure-requests', campusRules.disclosure],
      ['moderator-demo', '/v1/campus-life/moderation-queue', campusRules.moderation],
    ]) {
      const result = await server.call(actor, 'GET', pathname)
      assert.equal(result.status, 200, JSON.stringify(result.body))
      assert.deepEqual(result.body.data.rule, rule)
      assert.equal(result.body.data.found, false)
      assert.equal(result.body.data.notLoaded, true)
      assert.doesNotMatch(JSON.stringify(result.body), /S1\d{6}|event-owner-|pairCount|owedCents/)
      if (actor !== 'student-full') assert.equal((await server.call('student-full', 'GET', pathname)).status, 403, pathname)
    }
    const maintenance = await server.call('student-full', 'GET', '/v1/housing/maintenance-status')
    assert.equal(maintenance.body.data.notLoaded, true)
    const stage = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity: 'staff', rows: [{ staff_id: 'EMP-1', name: 'Ada Nguyen', email: 'ada@college.edu', role: 'advisor', department: 'arts' }] } })
    assert.equal(stage.status, 201, JSON.stringify(stage.body))
    assert.equal((await server.call('steward-demo', 'POST', `/v1/platform/imports/${stage.body.import.id}/publish`, { body: { rationale: 'Staff file reviewed.' } })).status, 200)
    assert.equal((await server.call('admin-demo', 'GET', '/v1/people/review-schedule')).body.data.notRecorded, true, 'publishing staff alone does not publish role assignments')
    const roles = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity: 'role_assignments', rows: [{ staff_id: 'EMP-1', role: 'advisor', scope: 'arts', status: 'active', granted_date: '2026-01-01' }] } })
    assert.equal(roles.status, 201, JSON.stringify(roles.body))
    assert.equal((await server.call('steward-demo', 'POST', `/v1/platform/imports/${roles.body.import.id}/publish`, { body: { rationale: 'Access owner approved the file.' } })).status, 200)
    const schedule = (await server.call('admin-demo', 'GET', '/v1/people/review-schedule')).body.data
    assert.deepEqual(schedule.rule, reviewCadence)
    assert.equal(schedule.schedule.length, 1)
    assert.equal(schedule.schedule[0].dueOn, custom ? '2026-06-30' : '2026-04-01')
    assert.doesNotMatch(JSON.stringify(schedule), /EMP-1|Ada|Nguyen/)
  })
}

test('4.7.26 real launcher: SAP extras measure published grades and renewal terms, not just exported configuration', async (t) => {
  const sap = { minGpa: 2, minPace: 67, maxAttemptedCredits: 2,
    requirements: [{ id: 'course-count', label: 'Courses attempted', source: { kind: 'counter', counterId: 'attempted', metric: 'courses' }, operator: 'gte', value: 2 }],
    renewalTerms: { Scholarship: { minGpa: 4 } },
  }
  const server = await startServer({}, { sap })
  t.after(server.stop)
  const publish = async (entity, rows) => {
    const staged = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(staged.status, 201, JSON.stringify(staged.body))
    const published = await server.call('steward-demo', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Owning office reviewed the source rows.' } })
    assert.equal(published.status, 200, JSON.stringify(published.body))
  }
  await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await publish('programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await publish('courses', [{ course_code: 'CS101', title: 'Introduction to Computer Science', credits: 3 }])
  await publish('students', [{ student_id: 'student-full', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await publish('grades', [{ student_id: 'student-full', term_code: 'F26', course_code: 'CS101', credits: 3, grade: 'B' }])
  await publish('aid_awards', [{ student_id: 'student-full', term_code: 'F26', award_type: 'Merit Scholarship', amount: 2000, status: 'accepted' }])
  const eligibility = await server.call('student-full', 'GET', '/v1/aid-eligibility/eligibility')
  assert.equal(eligibility.status, 200, JSON.stringify(eligibility.body))
  assert.equal(eligibility.body.data.status, 'at-risk')
  assert.deepEqual(eligibility.body.data.measures.filter((item) => ['timeframe', 'course-count'].includes(item.id)).map(({ id, expected, actual, met }) => ({ id, expected, actual, met })), [
    { id: 'timeframe', expected: 2, actual: 3, met: false },
    { id: 'course-count', expected: 2, actual: 1, met: false },
  ])
  const renewal = await server.call('student-full', 'GET', '/v1/aid-eligibility/renewal')
  assert.equal(renewal.status, 200)
  assert.deepEqual(renewal.body.data.awards[0].terms, { minGpa: 4, minPace: 67, source: 'kind' })
  assert.equal(renewal.body.data.awards[0].margins.gpa, -1)
  // The timeframe already puts this student at risk. Raising GPA creates no newly-at-risk student;
  // a facts service missing the extras would report 100% and the shared impact policy would refuse.
  const simulation = await server.call('aid-demo', 'POST', '/v1/aid-eligibility/rule-simulation', { body: {
    summary: 'Review the proposed SAP thresholds.', payload: { rule: { minGpa: 4, minPace: 67 }, newlyAtRiskPct: 100 },
  } })
  assert.equal(simulation.status, 202, JSON.stringify(simulation.body))
  assert.equal((await server.call('moderator-demo', 'GET', '/v1/aid-eligibility/eligibility')).status, 403)
})

test('the real launcher refuses invalid institution cadence, campus rules and SAP extras at startup', async () => {
  for (const data of [{ reviewCadence: { intervalDays: 10 } }, { campusRules: { fine: { lateFeePct: 101 } } }, { sap: { maxAttemptedCredits: 0 } }]) {
    await assert.rejects(startServer({}, data), /server did not start/)
  }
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
  const server = await startServer({ PLATFORM_OIDC_STUB: 'true', PLATFORM_DEMONSTRATION_DATA: 'true' })
  t.after(server.stop)
  const origin = `http://127.0.0.1:${server.port}`
  const discovery = await (await fetch(`${origin}/v1/platform/stub-idp/.well-known/openid-configuration`)).json()
  assert.equal(discovery.issuer, 'https://accounts.google.com')
  assert.deepEqual(discovery.id_token_signing_alg_values_supported, ['RS256'])

  const registrar = await signInOverHttp(server, 'registrar')
  assert.equal(registrar.session.length, 1, 'a session cookie is set')
  assert.equal(registrar.me.status, 200, 'the session is accepted by the API')
  const who = await (await fetch(`${origin}/v1/platform/auth/session`, { headers: { cookie: registrar.session.join('; ') } })).json()
  assert.deepEqual(who.actor, { id: 'E90002', roles: ['registrar'], person: { status: 'matched', kind: 'staff' } }, 'the opaque Google subject was matched to the staff record by verified email')

  const student = await signInOverHttp(server, 'student')
  const asStudent = await (await fetch(`${origin}/v1/platform/auth/session`, { headers: { cookie: student.session.join('; ') } })).json()
  assert.deepEqual(asStudent.actor, { id: 'S1000001', roles: ['student'], person: { status: 'matched', kind: 'student' } })

  for (const login of ['unverified', 'visitor', 'spoofed', 'norole']) {
    const refused = await signInOverHttp(server, login)
    assert.deepEqual(refused.session, [], `${login} gets no session`)
    assert.equal(refused.me, null)
  }
})

/** Starts the server script with an environment it must refuse, and returns what it printed and how it ended. */
const startRefused = async (extraEnv) => {
  const port = await freePort()
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-refused-'))
  const env = { ...process.env, ...Object.fromEntries(BLANK.map((name) => [name, ''])), PLATFORM_PORT: String(port), PLATFORM_HOST: '127.0.0.1', PLATFORM_DATA_DIR: dataDir, PLATFORM_DEV_TOKENS: 'true', ...extraEnv }
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}', path.join(root, 'scripts', 'serve-platform.mjs')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  const code = await new Promise((resolve) => { child.on('exit', resolve); setTimeout(() => { child.kill(); resolve('still running') }, 20_000) })
  fs.rmSync(dataDir, { recursive: true, force: true })
  return { code, output }
}

test('demonstration data is off unless asked for: a module with nothing published says it is not loaded, and the work-unit report says which', async (t) => {
  const server = await startServer()
  t.after(server.stop)
  const space = await server.call('admin-demo', 'GET', '/v1/operations/space-availability')
  assert.equal(space.status, 200)
  assert.deepEqual(space.body.data, { found: false, notLoaded: true, message: 'This is not loaded yet: the college has not published the data it needs.' })
  const directory = await server.call('admin-demo', 'GET', '/v1/people/directory')
  assert.equal(directory.body.data.notLoaded, true)
  assert.equal((await server.call('student-full', 'GET', '/v1/registration/schedule')).body.data.notLoaded, true)
  assert.equal((await server.call('student-full', 'GET', '/v1/academics/degree-progress')).body.data.notLoaded, true)
  const completion = await server.call('admin-demo', 'GET', '/v1/compliance/obligation', { query: { view: 'completion' } })
  assert.equal(completion.body.data.notLoaded, true)
  const policy = await server.call('admin-demo', 'GET', '/v1/compliance/policy', { query: { q: 'certificate' } })
  assert.equal(policy.body.data.notLoaded, undefined, 'a policy is the product\u2019s own, not the college\u2019s data')
  assert.doesNotMatch(JSON.stringify([space.body, directory.body, completion.body]), /S1\d{6}|E0\d{4}/, 'no demonstration person or staff id anywhere')

  const status = async (id) => (await server.call('admin-demo', 'GET', '/v1/platform/work-units')).body.workUnits.find((unit) => unit.id === id)
  assert.deepEqual([(await status('highered.identity.credential-status')).status, (await status('highered.identity.credential-status')).implemented], ['not-loaded', false])
  assert.equal((await status('highered.operations.space-availability')).status, 'not-loaded')

  const load = async (entity, rows) => {
    const staged = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(staged.status, 201, JSON.stringify(staged.body))
    const done = await server.call('steward-demo', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'Counts match the file.' } })
    assert.equal(done.status, 200, JSON.stringify(done.body))
  }
  await load('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await load('programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await load('students', [{ student_id: 'student-full', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await load('id_credentials', [{ student_id: 'student-full', card_status: 'active' }])
  assert.equal((await status('highered.identity.credential-status')).status, 'served')
  assert.equal((await server.call('student-full', 'GET', '/v1/identity/credential-status')).body.data.status, 'active')
  assert.equal((await status('highered.operations.space-availability')).status, 'not-loaded', 'one module loading does not load another')
})

test('demonstration data is refused in production and with a database, and the server does not start', async () => {
  const production = await startRefused({ PLATFORM_DEMONSTRATION_DATA: 'true', NODE_ENV: 'production' })
  assert.equal(production.code, 1)
  assert.match(production.output, /refused when NODE_ENV is production/)
  const database = await startRefused({ PLATFORM_DEMONSTRATION_DATA: 'true', HIGHERED_DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' })
  assert.equal(database.code, 1)
  assert.match(database.output, /refused when HIGHERED_DATABASE_URL is set/)
  assert.doesNotMatch(database.output + production.output, /nobody@|postgres:\/\//, 'the connection string is not printed')
})

test('outside local mode the server does not start without the audit signing key, and prints no token when it does not start', async () => {
  const noKey = { PLATFORM_AUDIT_HMAC_KEY: '', PLATFORM_DEV_TOKENS: '' }
  const production = await startRefused({ ...noKey, NODE_ENV: 'production' })
  assert.equal(production.code, 1)
  assert.match(production.output, /PLATFORM_AUDIT_HMAC_KEY is required/)
  const exposed = await startRefused({ ...noKey, PLATFORM_HOST: '0.0.0.0' })
  assert.equal(exposed.code, 1)
  assert.match(exposed.output, /PLATFORM_AUDIT_HMAC_KEY is required/)
  const withKey = await startRefused({ PLATFORM_AUDIT_HMAC_KEY: 'k'.repeat(40), PLATFORM_DEV_TOKENS: '', NODE_ENV: 'production' })
  assert.equal(withKey.code, 1, 'with a key it still needs a sign-in provider')
  assert.doesNotMatch(withKey.output, /PLATFORM_AUDIT_HMAC_KEY is required/)
  for (const run of [production, exposed, withKey]) {
    assert.doesNotMatch(run.output, /Development tokens/)
    assert.doesNotMatch(run.output, /(?:institution-admin|student-full)\s+\S+\s+[A-Za-z0-9_-]{24,}/, 'no token is printed')
    assert.doesNotMatch(run.output, /k{40}/, 'the key is not printed')
  }
})

test('in local mode a missing audit signing key only warns, and the start goes on', async (t) => {
  const server = await startServer({ PLATFORM_AUDIT_HMAC_KEY: '' })
  t.after(server.stop)
  assert.equal((await server.get('/v1/platform/work-units')).status, 200)
})

test('outside local mode the server does not start without the audit checkpoint location, or with one it cannot trust', async () => {
  const withKey = { PLATFORM_AUDIT_HMAC_KEY: 'k'.repeat(40), PLATFORM_DEV_TOKENS: '', NODE_ENV: 'production' }
  const missing = await startRefused({ ...withKey, PLATFORM_AUDIT_CHECKPOINT_FILE: '' })
  assert.equal(missing.code, 1)
  assert.match(missing.output, /PLATFORM_AUDIT_CHECKPOINT_FILE is required/)
  const relative = await startRefused({ ...withKey, PLATFORM_AUDIT_CHECKPOINT_FILE: 'anchor/checkpoints.jsonl' })
  assert.equal(relative.code, 1)
  assert.match(relative.output, /must be an absolute path/)
  const inside = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-inside-'))
  try {
    const refused = await startRefused({ ...withKey, PLATFORM_DATA_DIR: inside, PLATFORM_AUDIT_CHECKPOINT_FILE: path.join(inside, 'checkpoints.jsonl') })
    assert.equal(refused.code, 1)
    assert.match(refused.output, /inside the data directory/)
  } finally { fs.rmSync(inside, { recursive: true, force: true }) }
  const set = await startRefused({ ...withKey, PLATFORM_AUDIT_CHECKPOINT_FILE: path.join(os.tmpdir(), 'highered-anchor-unused', 'checkpoints.jsonl') })
  assert.equal(set.code, 1, 'with a location it still needs a sign-in provider')
  assert.doesNotMatch(set.output, /PLATFORM_AUDIT_CHECKPOINT_FILE is required/)
  fs.rmSync(path.join(os.tmpdir(), 'highered-anchor-unused'), { recursive: true, force: true })
})

test('in local mode a missing checkpoint location only warns, and the start goes on', async (t) => {
  const server = await startServer({ PLATFORM_AUDIT_CHECKPOINT_FILE: '' })
  t.after(server.stop)
  assert.equal((await server.get('/v1/platform/work-units')).status, 200)
})

test('with a checkpoint location the server records checkpoints there, and a ledger cut back to before one is refused with the recovery step', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-data-'))
  const anchorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-anchor-'))
  t.after(() => { fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(anchorDir, { recursive: true, force: true }) })
  const checkpointFile = path.join(anchorDir, 'audit-checkpoints.jsonl')
  const env = { PLATFORM_DATA_DIR: dataDir, PLATFORM_AUDIT_CHECKPOINT_FILE: checkpointFile, PLATFORM_AUDIT_HMAC_KEY: 'k'.repeat(40) }

  const first = await startServer(env, undefined, true)
  assert.equal((await first.get('/v1/platform/work-units')).status, 200)
  first.stop()
  await first.exited
  const checkpoints = fs.readFileSync(checkpointFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.ok(checkpoints.length >= 1, 'the server wrote a checkpoint')
  assert.doesNotMatch(fs.readFileSync(checkpointFile, 'utf8'), /k{40}/, 'the key is not written')

  // The same ledger starts again; the checkpoint file only grows.
  const again = await startServer(env, undefined, true)
  assert.equal((await again.get('/v1/platform/work-units')).status, 200)
  again.stop()
  await again.exited
  const afterRestart = fs.readFileSync(checkpointFile, 'utf8').trim().split('\n').length
  assert.ok(afterRestart >= checkpoints.length)

  // Cut the ledger back to before the newest checkpoint.
  const ledgerFile = path.join(dataDir, 'ledger', 'audit-v1.json')
  const entries = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'))
  assert.ok(Array.isArray(entries) && entries.length > 3, 'the ledger has entries to cut back')
  fs.writeFileSync(ledgerFile, JSON.stringify(entries.slice(0, entries.length - 3)))
  const before = fs.readFileSync(checkpointFile, 'utf8')

  const refused = await startRefused(env)
  assert.equal(refused.code, 1)
  assert.match(refused.output, /The audit ledger does not match its checkpoint/)
  assert.match(refused.output, /Restore the audit ledger from a backup that still contains the checkpointed entry/)
  assert.match(refused.output, /moves the checkpoint file aside/)
  assert.doesNotMatch(refused.output, /Development tokens/, 'no token is printed when the start is refused')
  assert.equal(fs.readFileSync(checkpointFile, 'utf8'), before, 'a refused start does not touch the checkpoint file')
  assert.equal(JSON.parse(fs.readFileSync(ledgerFile, 'utf8')).length, entries.length - 3, 'nor the ledger')
})


test('7.3.11 real launcher serves the existing published dictionary and keeps drafts unapplied', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-dictionary-'))
  const storage = createPlatformStorage({ root: dataDir })
  const store = createDictionaryStore({ storage: storage.records })
  store.load({ version: 1, namespace: 'x_test_', types: [], extensions: [], entities: [{
    id: 'course', kind: 'delivered', module: 'catalog', workspace: 'catalog', title: 'Course', description: 'Course definition.', status: 'approved', version: 1,
    owner: 'registrar', source: 'catalog', supply: 'import', holdsPersonalData: false, changesOverTime: false, businessKeys: ['course_id'],
    attributes: [{ name: 'course_id', type: 'string', cardinality: 'one', description: 'Course identifier.', classification: 'public', personalData: false }],
  }] })
  const server = await startServer({ PLATFORM_DATA_DIR: dataDir }, undefined, true)
  t.after(async () => { await server.stop(); fs.rmSync(dataDir, { recursive: true, force: true }) })
  const listing = await server.call('admin-demo', 'GET', '/v1/platform/dictionary')
  assert.equal(listing.status, 200)
  assert.equal(listing.body.data.entities[0].id, 'course')
  assert.equal((await server.call('student-full', 'GET', '/v1/platform/dictionary')).status, 403)
  const request = { requestId: 'launcher-request-1', expectedVersion: 1, kind: 'extension', definition: { id: 'x_test_course', target: 'course', attributes: [{ name: 'x_test_note', type: 'string', cardinality: 'optional', description: 'Institution note definition.', classification: 'public', personalData: false }] } }
  const draft = await server.call('admin-demo', 'POST', '/v1/platform/dictionary/drafts', { body: request })
  assert.equal(draft.status, 201, JSON.stringify(draft.body))
  assert.equal((await server.call('admin-demo', 'GET', '/v1/platform/dictionary/entities/course')).body.data.entity.attributes.length, 1)
})

test('7.3.6 real launcher persists office handoffs and report publication/export/subscription only through execution', async t => {
 const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
 let active = server
 t.after(async () => { await active.stop(); fs.rmSync(server.dataDir, { recursive: true, force: true }) })
 const executed = []
 const execute = async (owner, action, requester, approver, payload, executor = approver) => {
  const file = path.join(server.dataDir, 'records', `${owner}-actions-v1.json`)
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  const made = await server.call(requester, 'POST', `/v1/${owner}/${action}`, { body: { rationale: 'Review this local execution test.', payload } })
  assert.ok([200, 202].includes(made.status), `${owner}.${action}: ${JSON.stringify(made.body)}`)
  let proposal = made.body.proposal
  if (proposal.status !== 'approved') {
   assert.notEqual((await server.call(approver, 'POST', `/v1/platform/proposals/${proposal.id}/run`, { body: {} })).status, 200)
   const approved = await server.call(approver, 'POST', `/v1/platform/proposals/${proposal.id}/approve`, { body: { rationale: 'Independently reviewed.' } })
   assert.equal(approved.status, 200, `${owner}.${action}: ${JSON.stringify(approved.body)}`)
   proposal = approved.body.proposal
  }
  assert.equal(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, before, 'approval does not write an execution receipt')
  const done = await server.call(executor, 'POST', `/v1/platform/proposals/${proposal.id}/run`, { body: {} })
  assert.equal(done.status, 200, `${owner}.${action}: ${JSON.stringify(done.body)}`)
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')), receipt = rows.find(row => row.proposalId === proposal.id)
  assert.ok(receipt)
  assert.equal(receipt.workUnitId, `highered.${owner}.${action}`)
  assert.equal(receipt.actorId, executor)
  assert.ok(Array.isArray(receipt.policyVersions))
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  executed.push({ id: proposal.id, approver: executor })
  return done
 }
 await execute('people', 'role-request', 'dept-admin-demo', 'admin-demo', { role: 'advisor', reason: 'Review an access request.' })
 await execute('people', 'access-review', 'admin-demo', 'dept-admin-demo', { scope: 'department', reason: 'Review access evidence.' })
 await execute('compliance', 'consent', 'admin-demo', 'registrar-demo', { action: 'grant', scopes: ['test:consent'] }, 'admin-demo')
 assert.ok((await server.call('admin-demo', 'GET', '/v1/platform/consent')).body.scopes.includes('test:consent'), 'approved consent is effective on the next request')
 const designed = await server.call('research-demo', 'POST', '/v1/platform/reports/design', { body: { question: 'Occupancy by building' } })
 assert.equal(designed.status, 200, JSON.stringify(designed.body))
 const saved = await server.call('research-demo', 'POST', '/v1/platform/reports', { body: { definition: designed.body.design.definition } })
 assert.equal(saved.status, 201, JSON.stringify(saved.body))
 const { id: reportId, version } = saved.body.report
 await execute('reports', 'report-build', 'research-demo', 'steward-demo', { reportId, version })
 const exported = await execute('reports', 'report-export', 'exec-demo', 'steward-demo', { reportId, version })
 const receipt = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'records', 'reports-actions-v1.json'), 'utf8')).find(row => row.workUnitId === 'highered.reports.report-export')
 assert.equal(receipt.status, 'completed')
 assert.equal(receipt.result.status, 'prepared')
 assert.equal(receipt.result.artifact.data.ok, true)
 assert.doesNotMatch(JSON.stringify(receipt.result.artifact.data), /studentId|student_id|staffId|@example/)
 await execute('reports', 'report-subscription', 'exec-demo', 'admin-demo', { reportId, action: 'subscribe', channel: 'inbox' }, 'exec-demo')
 const before = Object.fromEntries(['people', 'compliance', 'reports'].map(owner => [owner, fs.readFileSync(path.join(server.dataDir, 'records', `${owner}-actions-v1.json`), 'utf8')]))
 await server.stop()
 const restarted = await startServer({ PLATFORM_DATA_DIR: server.dataDir, PLATFORM_DEMONSTRATION_DATA: 'true' }, undefined, true)
 active = restarted
 assert.ok((await restarted.call('admin-demo', 'GET', '/v1/platform/consent')).body.scopes.includes('test:consent'), 'consent survives restart')
 for (const { id, approver } of executed) assert.notEqual((await restarted.call(approver, 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })).status, 200)
 for (const [owner, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(server.dataDir, 'records', `${owner}-actions-v1.json`), 'utf8'), content)
})

test('7.3.6 unreadable People, compliance or report receipts stop the launcher before token issuance', async () => {
 for (const storeName of ['people-actions-v1', 'compliance-actions-v1', 'reports-actions-v1', 'compliance-records-v1']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-corrupt-'))
  fs.mkdirSync(path.join(dir, 'records'))
  fs.writeFileSync(path.join(dir, 'records', `${storeName}.json`), JSON.stringify(storeName === 'compliance-records-v1' ? { holds: null } : { invalid: 'not an owner receipt list' }))
  try { await assert.rejects(startServer({ PLATFORM_DATA_DIR: dir }), /did not start/) }
  finally { fs.rmSync(dir, { recursive: true, force: true }) }
 }
})

test('7.3.10 real lifecycle outcomes persist, reject stale approvals and isolate private receipts', { timeout: 90000 }, async t => {
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'false' }, undefined, true)
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const publish = async (entity, rows) => {
    const staged = await server.call('admin-demo', 'POST', '/v1/platform/imports', { body: { entity, rows } })
    assert.equal(staged.status, 201, JSON.stringify(staged.body))
    const done = await server.call('steward-demo', 'POST', `/v1/platform/imports/${staged.body.import.id}/publish`, { body: { rationale: 'The owning office reviewed the source.' } })
    assert.equal(done.status, 200, JSON.stringify(done.body))
  }
  await publish('terms', [{ term_code: 'F26', name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' }])
  await publish('programs', [{ program_code: 'CS', title: 'Computer Science' }])
  await publish('students', [{ student_id: 'student-full', first_name: 'Ana', last_name: 'Ng', email: 'ana@college.edu', program_code: 'CS', term_code: 'F26', status: 'active' }])
  await publish('aid_awards', [{ student_id: 'student-full', term_code: 'F26', award_type: 'Grant', amount: 2000, status: 'pending' }])
  await publish('holds', [{ student_id: 'student-full', hold_code: 'ADV', hold_type: 'advising', owner: 'Registrar', label: 'Advising review', status: 'active', placed_date: '2026-08-01', blocks_registration: 'true' }])
  const read = async pathname => { const response = await server.call('student-full', 'GET', pathname); assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.data }
  const actors = { null: 'admin-demo', 'admissions-director': 'director-demo', 'enrollment-manager': 'yield-demo', financial_aid_reviewer: 'aid-demo', 'aid-director': 'aid-director-demo', registrar: 'registrar-demo' }
  const executed = []
  const prepare = async (pathname, requester, payload) => {
    const made = await server.call(requester, 'POST', pathname, { body: { subject: 'student-full', accessReason: 'Owning office lifecycle review.', rationale: 'Review current evidence.', payload } })
    assert.equal(made.status, 202, JSON.stringify(made.body))
    let record = made.body.proposal
    for (const role of [...new Set((record.decision?.requiredApprovals || []).map(task => task.role))]) {
      assert.ok(actors[role], `Unknown approver ${role}: ${JSON.stringify(record.decision)}`)
      const approved = await server.call(actors[role], 'POST', `/v1/platform/proposals/${record.id}/approve`, { body: { rationale: 'Independent review of current record.' } })
      assert.equal(approved.status, 200, JSON.stringify(approved.body)); record = approved.body.proposal
    }
    assert.equal(record.status, 'approved', JSON.stringify(record))
    return record
  }
  const execute = async (record, actor) => {
    const done = await server.call(actor, 'POST', `/v1/platform/proposals/${record.id}/run`, { body: {} })
    assert.equal(done.status, 200, JSON.stringify(done.body)); executed.push({ id: record.id, actor })
  }
  const initial = await prepare('/v1/admissions/application-submit', 'student-full', { expectedRevision: 'absent', term: 'F26', intendedMajor: 'CS', evidenceRef: 'application-evidence' })
  assert.equal((await read('/v1/admissions/application-status')).found, false, 'approval alone creates no application')
  await execute(initial, 'director-demo')
  let application = await read('/v1/admissions/application-status')
  const stale = await prepare('/v1/admissions/decision', 'reader-demo', { applicationId: application.applicationId, expectedRevision: application.revision, decision: 'admit' })
  const document = await prepare('/v1/admissions/document-submission', 'student-full', { expectedRevision: application.revision, evidenceRef: 'transcript-evidence' })
  assert.equal((await server.call('student-full', 'POST', `/v1/platform/proposals/${document.id}/execute`, { body: {} })).body.error.code, 'STEP_UP_REQUIRED')
  await execute(document, 'student-full')
  assert.notEqual((await server.call('director-demo', 'POST', `/v1/platform/proposals/${stale.id}/run`, { body: {} })).status, 200)
  application = await read('/v1/admissions/application-status')
  await execute(await prepare('/v1/admissions/decision', 'reader-demo', { applicationId: application.applicationId, expectedRevision: application.revision, decision: 'admit' }), 'director-demo')
  const missingOffer = await read('/v1/enrollment/offer')
  await execute(await prepare('/v1/enrollment/offer-strategy', 'director-demo', { expectedRevision: missingOffer.revision, deadline: '2035-01-01', depositCents: 5000 }), 'yield-demo')
  const offer = await read('/v1/enrollment/offer')
  await execute(await prepare('/v1/enrollment/acceptance', 'student-full', { expectedRevision: offer.revision, decision: 'accept' }), 'student-full')
  let aid = await read('/v1/student-aid/aid-summary')
  assert.equal((await server.call('student-full', 'POST', '/v1/student-aid/package-release', { body: {} })).status, 403)
  await execute(await prepare('/v1/student-aid/package-release', 'aid-demo', { expectedRevision: aid.revision, aidYear: '2026-27', decision: 'release', evidenceRef: 'aid-review' }), 'aid-director-demo')
  aid = await read('/v1/student-aid/aid-summary')
  await execute(await prepare('/v1/student-aid/package-response', 'student-full', { expectedRevision: aid.revision, aidYear: '2026-27', decision: 'accept' }), 'aid-demo')
  const schedule = await read('/v1/registration/schedule'), hold = schedule.holds[0]
  await execute(await prepare('/v1/registration/hold-clearance', 'admin-demo', { holdId: hold.id, expectedRevision: hold.revision, evidenceRef: 'clearance-review' }), 'registrar-demo')
  assert.equal((await read('/v1/registration/schedule')).holds[0].blocksRegistration, false)
  assert.equal((await server.call('student-full', 'GET', '/v1/admissions/application-status', { query: { subject: 'another-person' } })).status, 403)
  const inbox = await server.call('student-full', 'GET', '/v1/platform/notifications/inbox')
  const notice = inbox.body.notices[0]
  assert.ok(notice)
  assert.equal((await server.call('advisor-demo', 'POST', `/v1/platform/notifications/inbox/${notice.id}/read`, { body: {} })).status, 404)
  const receipt = await server.call('student-full', 'POST', `/v1/platform/notifications/inbox/${notice.id}/read`, { body: {} })
  assert.equal(receipt.status, 200)
  await server.stop()
  const restarted = await startServer({ PLATFORM_DATA_DIR: server.dataDir, PLATFORM_DEMONSTRATION_DATA: 'false' }, undefined, true)
  t.after(restarted.stop)
  assert.equal((await restarted.call('student-full', 'GET', '/v1/enrollment/offer')).body.data.status, 'accepted')
  assert.equal((await restarted.call('student-full', 'GET', '/v1/student-aid/aid-summary')).body.data.awards[0].status, 'accepted')
  assert.equal((await restarted.call('student-full', 'GET', '/v1/platform/notifications/inbox')).body.notices.find(row => row.id === notice.id).readAt, receipt.body.notice.readAt)
  for (const record of executed) assert.notEqual((await restarted.call(record.actor, 'POST', `/v1/platform/proposals/${record.id}/run`, { body: {} })).status, 200)
})

test('8.46.4 the real launcher gates a first-card request and a meal-plan choice on an accepted offer', async (t) => {
  const server = await startServer()
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const send = (pathname, payload) => server.call('student-full', 'POST', pathname, { body: { payload } })
  for (const [pathname, payload] of [['/v1/identity/first-card', { photoRef: 'photos/x.jpg', acceptedOfferRef: 'forged' }], ['/v1/dining/plan-choice', { planId: 'unlimited', housingStatus: 'unknown', acceptedOfferRef: 'forged', offerDeadline: '2099-01-01T00:00:00Z' }]]) {
    const refused = await send(pathname, payload)
    assert.equal(refused.status, 409, `${pathname} ${JSON.stringify(refused.body)}`)
    assert.equal(refused.body.error.code, 'ACCEPTED_OFFER_REQUIRED')
  }
  // A self-service unit that does not depend on the offer is not gated and still drafts.
  assert.equal((await send('/v1/housing/housing-preference', { purpose: 'housing-assignment-request', sleep: 'early', guests: 'rarely', cleanliness: 3, smokes: false, residenceRanks: [] })).status, 202)
})

test('8.46.5 the housing request read answers a student about themselves only, and says so when nothing is saved', async (t) => {
  const server = await startServer()
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const own = await server.call('student-full', 'GET', '/v1/housing/housing-request')
  assert.equal(own.status, 200, JSON.stringify(own.body))
  assert.equal(own.body.data.found, false)
  const other = await server.call('student-full', 'GET', '/v1/housing/housing-request', { query: { subject: 'someone-else' } })
  assert.notEqual(other.status === 200 && other.body.data?.found === true, true, 'another student is never answered')
  // Office roles reach a student only through the audited, reasoned read path; asked about no one, they are answered about themselves.
  const office = await server.call('housing-demo', 'GET', '/v1/housing/housing-request')
  assert.ok(office.status !== 200 || office.body.data.found === false)
})

test('8.46.5 finishing a task another office holds is checked against that office before it is drafted', async (t) => {
  const server = await startServer()
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const send = (payload) => server.call('student-full', 'POST', '/v1/enrollment/onboarding-task', { body: { payload } })
  for (const taskId of ['housing', 'student-id', 'meal-plan']) {
    const refused = await send({ taskId, evidenceRef: `${taskId}:forged` })
    assert.equal(refused.status, 409, JSON.stringify(refused.body))
    assert.equal(refused.body.error.code, 'ACCEPTED_OFFER_REQUIRED')
  }
  // A task no other office holds is not touched by the check.
  assert.equal((await send({ taskId: 'sms-stop', evidenceRef: 'sms-stop:student-request', expectedRevision: 'x' })).status, 202)
})

test('8.27.5 the real launcher runs reminders with text off and email simulated when .env.local sets nothing, and names no value', async (t) => {
  const server = await startServer({ LOGMAP_CHANNELS_URL: '', LOGMAP_CHANNELS_PROXY_TOKEN: '', SMTP_HOST: '' })
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  assert.match(server.output(), /Reminders: every 15 minutes; text off \(.* not set\); email simulated/)
  const configured = await startServer({ LOGMAP_CHANNELS_URL: 'https://channels.example', LOGMAP_CHANNELS_PROXY_TOKEN: 'a-proxy-token-value', REMINDER_INTERVAL_MINUTES: '0' })
  t.after(() => fs.rmSync(configured.dataDir, { recursive: true, force: true }))
  t.after(configured.stop)
  assert.doesNotMatch(configured.output(), /Reminders:/, 'an interval of 0 turns the sweep off')
  assert.doesNotMatch(configured.output(), /a-proxy-token-value/)
})

test('8.27.8 the real launcher mounts the inbound STOP route only with the proxy token, refuses a wrong token, and answers an authentic call alike', async (t) => {
  const secret = 'inbound-proxy-token-value-0123'
  const on = await startServer({ LOGMAP_CHANNELS_URL: 'https://channels.example', LOGMAP_CHANNELS_PROXY_TOKEN: secret, REMINDER_INTERVAL_MINUTES: '0' })
  t.after(() => fs.rmSync(on.dataDir, { recursive: true, force: true }))
  t.after(on.stop)
  const post = (server, token, body) => fetch(`http://127.0.0.1:${server.port}/v1/platform/inbound/sms`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-internal-token': token } : {}) }, body: JSON.stringify(body) })
  assert.equal((await post(on, null, { from: '+15551234567', text: 'STOP' })).status, 401)
  assert.equal((await post(on, 'not-the-token', { from: '+15551234567', text: 'STOP' })).status, 401)
  const known = await post(on, secret, { from: '+15551234567', text: 'STOP' })
  const unknown = await post(on, secret, { from: '+15550000000', text: 'STOP' })
  assert.equal(known.status, 200)
  assert.deepEqual(await known.json(), await unknown.json())
  const off = await startServer({ LOGMAP_CHANNELS_URL: '', LOGMAP_CHANNELS_PROXY_TOKEN: '', REMINDER_INTERVAL_MINUTES: '0' })
  t.after(() => fs.rmSync(off.dataDir, { recursive: true, force: true }))
  t.after(off.stop)
  assert.equal((await post(off, secret, { from: '+15551234567', text: 'STOP' })).status, 404)
  assert.doesNotMatch(on.output() + off.output(), /15551234567/)
})

test('8.9.14 over the real launcher a student reads only their own application status and a registrar reads one person with a stated reason', async (t) => {
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const PATH = '/v1/admissions/application-status'
  const routed = await server.call('student-full', 'POST', '/v1/platform/ai/route', { body: { text: 'What is the status of my application?' } })
  assert.equal(routed.status, 200)
  assert.equal(routed.body.service.workUnitId, 'highered.admissions.application-status')
  assert.deepEqual(routed.body.service.parameters.map((item) => item.name), ['subject', 'accessReason'])
  // A student reads their own record (none is on file for this demonstration student) and never another person's.
  const own = await server.call('student-full', 'GET', PATH)
  assert.equal(own.status, 200, JSON.stringify(own.body))
  assert.equal(own.body.data.found, false)
  const peer = await server.call('student-full', 'GET', PATH, { query: { subject: 'S1000003', accessReason: 'curious' } })
  assert.equal(peer.status, 403)
  assert.doesNotMatch(JSON.stringify(peer.body), /in-review|application-demo|2027/)
  // A registrar needs a subject and a stated reason, then reads that person's status.
  const noReason = await server.call('registrar-demo', 'GET', PATH, { query: { subject: 'S1000003' } })
  assert.equal(noReason.status, 400)
  const badSubject = await server.call('registrar-demo', 'GET', PATH, { query: { subject: '<script>', accessReason: 'Checking the file' } })
  assert.equal(badSubject.status, 400)
  assert.doesNotMatch(JSON.stringify(badSubject.body), /script/)
  const read = await server.call('registrar-demo', 'GET', PATH, { query: { subject: 'S1000003', accessReason: 'Checking the file' } })
  assert.equal(read.status, 200, JSON.stringify(read.body))
  assert.equal(read.body.data.stage, 'in-review')
  // 8.9.16: the response itself, not only the page, leaves out evidence references for anyone outside the admissions office.
  assert.equal(read.body.data.documents, undefined)
  assert.equal(typeof read.body.data.documentCount, 'number')
  assert.doesNotMatch(JSON.stringify(read.body), /evidenceRef|evidence-|transcript/i)
  const office = await server.call('reader-demo', 'GET', PATH, { query: { subject: 'S1000003', accessReason: 'Checking the file' } })
  assert.equal(office.status, 200, JSON.stringify(office.body))
  assert.ok(Array.isArray(office.body.data.documents), 'the admissions office still receives the full view')
  const unknown = await server.call('registrar-demo', 'GET', PATH, { query: { subject: 'S9999999', accessReason: 'Checking the file' } })
  assert.equal(unknown.status, 200)
  assert.equal(unknown.body.data.found, false)
  // Roles outside the permitted set are refused.
  for (const actor of ['aid-demo', 'operations-demo', 'auditor-demo']) {
    const refused = await server.call(actor, 'GET', PATH, { query: { subject: 'S1000003', accessReason: 'Checking the file' } })
    assert.equal(refused.status, 403, actor)
  }
  // Reading is not a write: nothing was proposed and the status is unchanged.
  const again = await server.call('registrar-demo', 'GET', PATH, { query: { subject: 'S1000003', accessReason: 'Checking the file again' } })
  assert.equal(again.body.data.revision, read.body.data.revision)
})

test('8.9.15 over the real launcher an admissions director reads a permitted offer with a reason, and an unassigned advisor, a reader and aid staff are refused', async (t) => {
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const PATH = '/v1/enrollment/offer', query = { subject: 'S1000002', accessReason: 'Checking the offer' }
  const director = await server.call('director-demo', 'GET', PATH, { query })
  assert.equal(director.status, 200, JSON.stringify(director.body))
  assert.equal(director.body.data.status, 'open')
  assert.equal(director.body.data.smsConsent.active, false)
  assert.equal((await server.call('director-demo', 'GET', PATH, { query: { subject: 'S1000002' } })).status, 400, 'a purpose is required')
  assert.equal((await server.call('director-demo', 'GET', PATH, { query: { subject: 'S9999999', accessReason: 'Checking the offer' } })).body.data.found, false)
  // The reader shares the admissions shell with the director but not the authority.
  for (const refused of [await server.call('reader-demo', 'GET', PATH, { query }), await server.call('reader-demo', 'GET', PATH), await server.call('aid-demo', 'GET', PATH, { query })]) {
    assert.equal(refused.status, 403)
    assert.equal(refused.body.error.code, 'ACCESS_POLICY_DENIED')
    assert.doesNotMatch(JSON.stringify(refused.body), /offer-demo|50000/)
  }
  // An advisor reaches only students assigned to them, and a student only themselves.
  const advisor = await server.call('advisor-demo', 'GET', PATH, { query })
  assert.equal(advisor.status, 403)
  assert.equal(advisor.body.error.code, 'CROSS_SUBJECT_DENIED')
  assert.doesNotMatch(JSON.stringify(advisor.body), /offer-demo|50000/)
  assert.equal((await server.call('student-full', 'GET', PATH, { query })).status, 403)
  // The routed Ask names the unit and its two optional inputs for the advisor.
  const routed = await server.call('advisor-demo', 'POST', '/v1/platform/ai/route', { body: { text: 'Review an enrollment offer' } })
  assert.equal(routed.body.service.workUnitId, 'highered.enrollment.offer')
  assert.deepEqual(routed.body.service.parameters.map((item) => item.name), ['subject', 'accessReason'])
  // Reading is not a write: no proposal exists afterwards.
  const proposals = await server.call('director-demo', 'GET', '/v1/platform/proposals')
  assert.equal(proposals.status, 200)
  assert.equal((proposals.body.proposals || []).length, 0)
})

test('8.21.9 over the real launcher four roles read a named program, an unknown one is not found, and no role reads a program as another person', async (t) => {
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
  t.after(() => fs.rmSync(server.dataDir, { recursive: true, force: true }))
  t.after(server.stop)
  const PATH = '/v1/programs/program-details', NAMED = 'Theatre Arts, BA'
  for (const actor of ['student-full', 'advisor-demo', 'registrar-demo', 'catalog-demo']) {
    const found = await server.call(actor, 'GET', PATH, { query: { major: NAMED } })
    assert.equal(found.status, 200, `${actor} ${JSON.stringify(found.body)}`)
    assert.equal(found.body.data.found, true, actor)
    assert.equal(found.body.data.majorName, NAMED)
    assert.ok(found.body.data.core.length > 0 && Number.isSafeInteger(found.body.data.electives) && Number.isSafeInteger(found.body.data.openRevisions), actor)
    assert.deepEqual(Object.keys(found.body.data).sort(), ['core', 'electives', 'found', 'majorName', 'openRevisions'], 'only the program, never a person')
    // An unknown name is answered honestly and no result is made up.
    const unknown = await server.call(actor, 'GET', PATH, { query: { major: 'Underwater Basket Weaving' } })
    assert.equal(unknown.status, 200)
    assert.equal(unknown.body.data.found, false)
    assert.doesNotMatch(JSON.stringify(unknown.body), /Underwater/)
    // A malformed or oversized name is refused by field, without echoing it.
    const bad = await server.call(actor, 'GET', PATH, { query: { major: '<img src=x onerror=1>' } })
    assert.equal(bad.status, 400)
    assert.doesNotMatch(JSON.stringify(bad.body), /onerror/)
    // Naming another person never adds a fact about them: the roles that may name one (a registrar, with a stated reason) get the same program
    // definition, and the others are refused before anything is returned.
    const asOther = await server.call(actor, 'GET', PATH, { query: { major: NAMED, subject: 'S1000001', accessReason: 'Checking the plan for this person' } })
    if (asOther.status === 200) assert.deepEqual(Object.keys(asOther.body.data).sort(), ['core', 'electives', 'found', 'majorName', 'openRevisions'], `${actor} ${JSON.stringify(asOther.body)}`)
    else assert.ok([400, 403].includes(asOther.status) && !asOther.body.data, `${actor} ${asOther.status}`)
    assert.doesNotMatch(JSON.stringify(asOther.body), /S1000001/)
  }
  // Staff outside the permitted roles are refused.
  for (const actor of ['reader-demo', 'aid-demo']) assert.equal((await server.call(actor, 'GET', PATH, { query: { major: NAMED } })).status, 403, actor)
  // The routed Ask names the unit and its inputs for a student, and nothing is proposed by reading.
  const routed = await server.call('student-full', 'POST', '/v1/platform/ai/route', { body: { text: 'What does the Computer Science major require?' } })
  assert.equal(routed.body.service.workUnitId, 'highered.programs.program-details')
  assert.deepEqual(routed.body.service.parameters.map((item) => item.name), ['major', 'subject', 'accessReason'])
  assert.equal(((await server.call('admin-demo', 'GET', '/v1/platform/proposals')).body.proposals || []).length, 0)
})

test('4.8.15 the review workspace is mounted in the server script: the case read, a score as the signed-in actor, and no summary without a model', async (t) => {
  const wiring = fs.readFileSync(path.join(root, 'scripts', 'serve-platform.mjs'), 'utf8')
  assert.match(wiring, /createReviewHandlers\(reviewWorkspace/)
  const server = await startServer({ PLATFORM_DEMONSTRATION_DATA: 'true' })
  t.after(server.stop)
  const read = await server.call('director-demo', 'GET', '/v1/review/case', { query: { caseId: 'case-1' } })
  assert.equal(read.status, 200, JSON.stringify(read.body))
  assert.equal(read.body.data.found, true)
  assert.equal(read.body.data.stage, 'scoring')
  const stranger = await server.call('student-full', 'GET', '/v1/review/case', { query: { caseId: 'case-1' } })
  assert.equal(stranger.status, 403)
  const SECRET = 'a-comment-that-must-not-reach-the-audit'
  const draft = await server.call('reader-demo', 'POST', '/v1/review/score-sheet', { body: { subject: 'case-1', accessReason: 'Committee scoring.', payload: { caseId: 'case-1', scores: { preparation: 4, fit: 3 }, comment: SECRET, reviewerId: 'director-demo' } } })
  assert.equal(draft.status, 202, JSON.stringify(draft.body))
  const id = draft.body.proposal.id
  if (draft.body.proposal.status !== 'approved') {
    const approved = await server.call('director-demo', 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Committee scoring approved.' } })
    assert.equal(approved.status, 200, JSON.stringify(approved.body))
  }
  const done = await server.call('director-demo', 'POST', `/v1/platform/proposals/${id}/run`, { body: {} })
  assert.equal(done.status, 200, JSON.stringify(done.body))
  const mine = await server.call('reader-demo', 'GET', '/v1/review/case', { query: { caseId: 'case-1' } })
  assert.equal(mine.body.data.myScoreSheet.scores.preparation, 4, 'the sheet is the signed-in reader\'s')
  const theirs = await server.call('director-demo', 'GET', '/v1/review/case', { query: { caseId: 'case-1' } })
  assert.equal(theirs.body.data.myScoreSheet ?? null, null, 'the approver who ran the proposal did not score, and a reviewerId in the request cannot score for another person')
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]))
  const holders = files(server.dataDir).filter((file) => fs.readFileSync(file, 'utf8').includes(SECRET)).map((file) => path.relative(server.dataDir, file))
  assert.deepEqual(holders, [path.join('records', 'proposals-v1.json')], 'only the request itself holds the comment; the audit ledger records the actor, case and outcome without it')
  assert.ok(files(server.dataDir).some((file) => /ledger/.test(file)), 'the ledger store exists')
  const summary = await server.call('director-demo', 'GET', '/v1/review/case-summary', { query: { caseId: 'case-1' } })
  assert.notEqual(summary.status, 200, 'with no model connection the summary unit is not served')
})
