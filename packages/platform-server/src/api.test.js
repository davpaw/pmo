import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { createPlatformServer } from './server.js'
import { ACTORS, createHarness } from './test-harness.js'

const PLAN = '/v1/academics/academic-plan'
const DISCLOSURE = '/v1/records/disclosure'

test('health is public; unknown routes 404; missing or wrong tokens 401', async () => {
  const h = createHarness()
  assert.equal((await h.call(null, 'GET', '/v1/platform/health')).body.status, 'ok')
  assert.equal((await h.call('student-1', 'GET', '/v1/nope')).status, 404)
  const none = await h.call(null, 'GET', '/v1/platform/consent')
  assert.equal(none.status, 401)
  assert.equal(none.headers['www-authenticate'], 'Bearer')
  assert.equal((await h.call('not-a-real-token-but-long-enough-to-be-checked-0000', 'GET', '/v1/platform/consent')).status, 401)
  assert.equal((await h.call('short', 'GET', '/v1/platform/consent')).status, 401)
})

test('expired tokens are refused', async () => {
  const h = createHarness()
  const { issueToken, createTokenAuthenticator } = await import('./auth.js')
  const { token, entry } = issueToken({ id: 'temp', roles: ['student'], expiresAt: '2026-10-18T12:30:00.000Z' })
  const auth = createTokenAuthenticator({ entries: [entry], now: () => new Date(h.clock.time).toISOString() })
  assert.equal(auth.authenticate({ authorization: `Bearer ${token}` })?.id, 'temp')
  h.advance(60 * 60 * 1000)
  assert.equal(auth.authenticate({ authorization: `Bearer ${token}` }), null)
})

test('every one of the 120 registry paths is mounted', async () => {
  const h = createHarness()
  const listing = await h.call('student-1', 'GET', '/v1/platform/work-units')
  assert.equal(listing.body.workUnits.length, GW_MCP_WORK_UNIT_REGISTRY.length)
  const rate = createHarness({ apiOptions: { rateLimit: { limit: 10_000, windowMs: 60_000, failedAuthLimit: 10_000 } } })
  for (const unit of GW_MCP_WORK_UNIT_REGISTRY) {
    const response = await rate.call('admin-1', unit.api.method, unit.api.path, { body: unit.api.method === 'POST' ? {} : undefined })
    assert.notEqual(response.status, 404, `${unit.api.method} ${unit.api.path}`)
    assert.notEqual(response.status, 500, `${unit.api.method} ${unit.api.path}`)
  }
})

test('a proposal is drafted from the token identity, with consent from the store and no client facts', async () => {
  const h = createHarness({ apiOptions: { factsProvider: () => ({ server: { fact: true } }) } })
  const response = await h.call('student-1', 'POST', PLAN, {
    body: { goal: 'Switch to CS', payload: { toProgram: 'cs' }, consentScopes: ['records-release'], facts: { gpa: 4 }, actor: { id: 'advisor-1' } },
  })
  assert.equal(response.status, 202)
  assert.equal(response.body.proposal.status, 'awaiting_approval')
  assert.deepEqual(response.body.proposal.decision.requiredApprovals.map((item) => item.role), ['advisor'])

  const stored = h.api.proposals.get(response.body.proposal.id)
  assert.equal(stored.intent.subject.id, 'student-1')
  assert.deepEqual(stored.intent.consentScopes, [])
  assert.deepEqual(stored.facts, { server: { fact: true }, requestedBy: { id: 'student-1' } })
  assert.equal(stored.agentId, 'advising-agent')
})

test('acting for another person is refused for students and logged for staff', async () => {
  const h = createHarness()
  const refused = await h.call('student-1', 'POST', PLAN, { body: { subject: 'student-2', accessReason: 'I want to see it' } })
  assert.equal(refused.status, 403)
  assert.equal(refused.body.error.code, 'CROSS_SUBJECT_DENIED')
  assert.equal(h.api.proposals.list().length, 0)
  const denial = h.api.audit.query({ type: 'access.denied' })
  assert.equal(denial.length, 1)
  assert.deepEqual(denial[0].event.entityRefs, [{ type: 'person', id: 'student-1' }])

  const noReason = await h.call('advisor-1', 'POST', PLAN, { body: { subject: 'student-2' } })
  assert.equal(noReason.status, 400)
  assert.equal(noReason.body.error.code, 'ACCESS_REASON_REQUIRED')
  assert.equal(h.api.audit.query({ type: 'access.cross_subject' }).length, 0)

  const allowed = await h.call('advisor-1', 'POST', PLAN, { body: { subject: 'student-2', accessReason: 'Plan review requested by student' } })
  assert.equal(allowed.status, 202)
  assert.equal(h.api.proposals.get(allowed.body.proposal.id).intent.subject.id, 'student-2')
  const logged = h.api.audit.query({ type: 'access.cross_subject' })
  assert.equal(logged.length, 1)
  assert.equal(logged[0].event.actor.id, 'advisor-1')
  assert.equal(logged[0].event.payload.reason, undefined, 'the ledger holds no reason text')
  assert.equal(h.api.freeText.read(logged[0].event.payload.reasonRef), 'Plan review requested by student')
  assert.equal(h.api.freeText.verify(logged[0].event.payload.reasonRef, logged[0].event.payload.reasonHash).status, 'verified')
  assert.deepEqual(logged[0].event.entityRefs, [{ type: 'person', id: 'student-2' }])

  // The person can see who looked, and why.
  const mine = await h.call('student-2', 'GET', '/v1/platform/access-log')
  assert.deepEqual(mine.body.accesses.map((item) => [item.byActorId, item.reason]), [['advisor-1', 'Plan review requested by student']])
  assert.deepEqual((await h.call('student-1', 'GET', '/v1/platform/access-log')).body.accesses, [])
})

test('workspace scope is enforced by role; health records are not reachable by the administrator', async () => {
  const h = createHarness()
  h.api.consent.set('student-1', ['student-health:agent'])
  assert.equal((await h.call('admin-1', 'GET', '/v1/student-health/immunization')).status, 403)
  assert.equal((await h.call('advisor-1', 'GET', '/v1/student-health/immunization')).status, 403)
  assert.equal((await h.call('student-1', 'GET', '/v1/student-health/immunization')).status, 501)
  assert.equal((await h.call('health-1', 'GET', '/v1/student-health/immunization', { query: { subject: 'student-1', accessReason: 'Immunization check for housing' } })).status, 501)
  assert.equal((await h.call('student-1', 'GET', '/v1/student-health/immunization', { query: { subject: 'student-2' } })).status, 403)
  const finance = GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.workspaceId === 'finances' && unit.effect === 'read')
  assert.equal((await h.call('student-1', 'GET', finance.api.path)).status, 501)
})

test('a read with a registered handler returns data for the right subject only', async () => {
  const seen = []
  const h = createHarness({ apiOptions: { readHandlers: { 'highered.records.transcript': (input) => { seen.push(input.subject); return { rows: [] } } } } })
  const ok = await h.call('student-1', 'GET', '/v1/records/transcript')
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.body.data, { rows: [] })
  assert.equal((await h.call('student-1', 'GET', '/v1/records/transcript', { query: { subject: 'student-2' } })).status, 403)
  assert.equal((await h.call('registrar-1', 'GET', '/v1/records/transcript', { query: { subject: 'student-2', accessReason: 'Degree audit for graduation' } })).status, 200)
  assert.deepEqual(seen, ['student-1', 'student-2'])
  const listing = (await h.call('student-1', 'GET', '/v1/platform/work-units')).body.workUnits
  assert.equal(listing.find((unit) => unit.id === 'highered.records.transcript').implemented, true)
  assert.equal(listing.find((unit) => unit.id === 'highered.records.attendance').implemented, false)
})

test('consent is self-service, never taken from the request, and withdrawal applies at once', async () => {
  const h = createHarness()
  const needs = await h.call('student-1', 'POST', DISCLOSURE, { body: {} })
  assert.equal(needs.status, 409)
  assert.equal(needs.body.error.code, 'CONSENT_REQUIRED')
  assert.deepEqual(needs.body.error.details.requiredConsents, ['records-release'])

  // An advisor cannot grant consent on the student's behalf, whatever the body says.
  await h.call('advisor-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'], subject: 'student-1', subjectId: 'student-1' } })
  assert.deepEqual(h.api.consentFor('student-1'), [])
  assert.deepEqual(h.api.consentFor('advisor-1'), ['records-release'])

  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })).status, 200)
  assert.equal((await h.call('student-1', 'POST', DISCLOSURE, { body: {} })).status, 202)

  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] } })
  assert.equal((await h.call('student-1', 'POST', DISCLOSURE, { body: {} })).status, 409)

  const types = h.api.audit.entries().map((entry) => entry.event.type).filter((type) => type.startsWith('consent.'))
  assert.deepEqual(types, ['consent.granted', 'consent.granted', 'consent.withdrawn'])
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['Bad Scope!'] } })).status, 400)
  assert.equal((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: {} })).status, 400)
})

test('approval: only the waiting role decides, the subject cannot, and strangers cannot even see it', async () => {
  const h = createHarness()
  const { proposal } = (await h.call('student-1', 'POST', PLAN, { body: { goal: 'Switch' } })).body
  const url = `/v1/platform/proposals/${proposal.id}`

  assert.equal((await h.call('student-2', 'GET', url)).status, 404)
  assert.equal((await h.call('student-1', 'GET', url)).status, 200)
  assert.equal((await h.call('student-1', 'POST', `${url}/approve`, { body: { rationale: 'me' } })).status, 403)
  assert.equal((await h.call('registrar-1', 'POST', `${url}/approve`, { body: { rationale: 'x' } })).status, 404)
  assert.equal((await h.call('advisor-1', 'POST', `${url}/approve`, { body: {} })).body.error.code, 'RATIONALE_REQUIRED')

  const queue = await h.call('advisor-1', 'GET', '/v1/platform/proposals')
  assert.deepEqual(queue.body.proposals.map((item) => item.id), [proposal.id])
  assert.deepEqual((await h.call('student-2', 'GET', '/v1/platform/proposals')).body.proposals, [])

  const approved = await h.call('advisor-1', 'POST', `${url}/approve`, { body: { rationale: 'Plan is sound.' } })
  assert.equal(approved.status, 200)
  assert.equal(approved.body.proposal.status, 'approved')
  assert.equal(approved.body.proposal.approvals[0].actorId, 'advisor-1')
  assert.equal((await h.call('advisor-1', 'POST', `${url}/approve`, { body: { rationale: 'again' } })).status, 403) // nothing left waiting on them
})

test('a student can withdraw their own proposal; nobody else unrelated can reject it', async () => {
  const h = createHarness()
  const { proposal } = (await h.call('student-1', 'POST', PLAN, { body: {} })).body
  const url = `/v1/platform/proposals/${proposal.id}/reject`
  assert.equal((await h.call('student-2', 'POST', url, { body: { rationale: 'no' } })).status, 404)
  assert.equal((await h.call('student-1', 'POST', url, { body: { rationale: 'Changed my mind.' } })).body.proposal.status, 'rejected')
})

test('events: only services write, platform event types are reserved, only auditors and admins read', async () => {
  const h = createHarness()
  const event = { type: 'enrollment.confirmed', workspace: 'enrollment', entityRefs: [{ type: 'student', id: 'student-1' }], payload: { term: 'F26' } }
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/events', { body: event })).status, 403)
  const written = await h.call('service-1', 'POST', '/v1/platform/events', { body: { ...event, at: '1999-01-01T00:00:00.000Z', actor: { id: 'forged' } } })
  assert.equal(written.status, 201)
  assert.equal((await h.call('service-1', 'POST', '/v1/platform/events', { body: { ...event, type: 'policy.published' } })).status, 400)
  assert.equal((await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'Not Valid', entityRefs: [] } })).status, 400)

  assert.equal((await h.call('student-1', 'GET', '/v1/platform/events')).status, 403)
  const read = (await h.call('auditor-1', 'GET', '/v1/platform/events', { query: { entityType: 'student', entityId: 'student-1' } })).body.events
  assert.equal(read.length, 1)
  assert.equal(read[0].actor.id, 'service-1')
  assert.equal(read[0].at, '2026-10-18T12:00:00.000Z')
})

test('audit and retention are readable by auditors only, and the chain verifies', async () => {
  const h = createHarness()
  await h.call('student-1', 'POST', PLAN, { body: {} })
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/audit')).status, 403)
  assert.equal((await h.call('advisor-1', 'GET', '/v1/platform/retention')).status, 403)
  const verify = await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')
  assert.equal(verify.body.valid, true)
  assert.ok(verify.body.entries >= 3)
  const report = (await h.call('auditor-1', 'GET', '/v1/platform/retention')).body
  assert.equal(report.status, 'proposed-schedule-not-approved')
  assert.equal(report.totals.proposals, 1)
  h.advance(4 * 365 * 24 * 60 * 60 * 1000)
  h.renewTokens()
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/retention')).body.overdue[0].count, 0) // still awaiting approval: not terminal
})

test('policy changes run through the API: separation of duties and role checks apply', async () => {
  const h = createHarness()
  const policy = {
    id: 't.advisor', title: 'Advisor approves plan changes', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'advisor',
    effectiveFrom: '2026-10-19T00:00:00.000Z', appliesTo: { workUnitIds: ['highered.academics.academic-plan'] }, explanation: 'Reworded.',
  }
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/policies')).status, 403)
  assert.equal((await h.call('reviewer-1', 'POST', '/v1/platform/policies/drafts', { body: { policy, changeNote: 'x' } })).status, 403)
  const draft = (await h.call('author-1', 'POST', '/v1/platform/policies/drafts', { body: { policy, changeNote: 'Reword' } })).body.draft
  const base = `/v1/platform/policies/drafts/${draft.id}`
  assert.equal((await h.call('author-1', 'POST', `${base}/submit`, { body: {} })).body.error.code, 'SIMULATION_REQUIRED')
  await h.call('student-1', 'POST', PLAN, { body: {} })
  const simulated = await h.call('author-1', 'POST', `${base}/simulate`, { body: {} })
  assert.equal(simulated.body.simulation.summary.replayed, 0, 'synthetic analysis is the default; author role does not grant recorded facts')
  assert.equal(simulated.body.simulation.summary.unchanged, 0)
  assert.equal(simulated.body.simulation.analysis.mode, 'prospective-effective-dates')
  // 8.20.21: the run is numbered, carries counts, and the author is offered one case set only because recorded cases are not readable to them.
  assert.equal(simulated.body.simulation.run.version, 1)
  assert.deepEqual(simulated.body.simulation.run.comparison.flipped, [])
  const listed = (await h.call('author-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === draft.id)
  assert.deepEqual(listed.caseSets, [{ id: 'synthetic' }])
  assert.equal(listed.simulation.run.runId, `${draft.id}-run-1`)
  const unavailable = await h.call('author-1', 'POST', `${base}/simulate`, { body: { caseSet: 'history' } })
  assert.equal(unavailable.body.error.code, 'CASE_SET_UNAVAILABLE')
  assert.equal((await h.call('author-1', 'GET', '/v1/platform/policies/drafts')).body.drafts.find((d) => d.id === draft.id).runs.length, 1, 'a refused run records nothing')
  await h.call('author-1', 'POST', `${base}/submit`, { body: {} })
  assert.equal((await h.call('author-1', 'POST', `${base}/review`, { body: { decision: 'approve', rationale: 'x' } })).status, 403)
  assert.equal((await h.call('reviewer-1', 'POST', `${base}/review`, { body: { decision: 'approve', rationale: 'Checked.' } })).body.draft.status, 'approved')
  assert.equal((await h.call('author-1', 'POST', `${base}/publish`, { body: {} })).status, 200)
  const active = (await h.call('auditor-1', 'GET', '/v1/platform/policies', { query: { history: 'true', id: 't.advisor' } })).body
  assert.deepEqual(active.history.map((item) => item.version), [1, 2])
})

test('state survives a restart: proposals, consent, policies and an unbroken audit chain', async () => {
  const h = createHarness()
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:schedule'] } })
  const { proposal } = (await h.call('student-1', 'POST', PLAN, { body: {} })).body
  const before = h.api.audit.head()

  h.restart()
  assert.deepEqual(h.api.consentFor('student-1'), ['ai-context:schedule'])
  assert.equal((await h.call('student-1', 'GET', `/v1/platform/proposals/${proposal.id}`)).body.proposal.status, 'awaiting_approval')
  assert.equal(h.api.audit.head(), before)
  assert.equal(h.api.policies.active().length, 3)
  assert.equal((await h.call('advisor-1', 'POST', `/v1/platform/proposals/${proposal.id}/approve`, { body: { rationale: 'After restart.' } })).status, 200)
  h.restart()
  assert.equal(h.api.audit.verify().valid, true)
  assert.equal(h.api.proposals.get(proposal.id).status, 'approved')
})

test('tampering with the audit file on disk is detected after a restart', async () => {
  const h = createHarness()
  await h.call('student-1', 'POST', PLAN, { body: {} })
  const file = path.join(h.dir, 'ledger', 'audit-v1.json')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('proposal.requested', 'proposal.nothing_to_see'))
  h.restart()
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')).body.valid, false)
})

test('when the store cannot be written, changes stop with 503 instead of appearing to succeed', async () => {
  let broken = false
  const flaky = { ...fs, renameSync: (...args) => { if (broken) throw Object.assign(new Error('EIO'), { code: 'EIO' }); return fs.renameSync(...args) } }
  const h = createHarness({ fsImpl: flaky })
  assert.equal((await h.call('student-1', 'POST', PLAN, { body: {} })).status, 202)
  broken = true
  const failed = await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:schedule'] } })
  assert.equal(failed.status, 503)
  assert.doesNotMatch(JSON.stringify(failed.body), /EIO/)
  broken = false
  assert.equal((await h.call('student-1', 'POST', PLAN, { body: {} })).status, 503) // stays paused until someone recovers it
  assert.equal((await h.call(null, 'GET', '/v1/platform/health')).body.status, 'degraded')
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/consent')).status, 200) // reads still work
  assert.equal((await h.call('student-1', 'POST', '/v1/platform/recover', { body: {} })).status, 403)
  broken = true
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/recover', { body: {} })).status, 503) // still not writable
  broken = false
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/recover', { body: {} })).status, 200)
  assert.equal((await h.call(null, 'GET', '/v1/platform/health')).body.status, 'ok')
  assert.equal((await h.call('student-1', 'POST', PLAN, { body: {} })).status, 202)
})

test('unexpected errors return a generic body and are reported, never leaked', async () => {
  const reported = []
  const h = createHarness({ apiOptions: { onError: (error) => reported.push(error.message), readHandlers: { 'highered.records.transcript': () => { throw new Error('SELECT * FROM secrets') } } } })
  const response = await h.call('student-1', 'GET', '/v1/records/transcript')
  assert.equal(response.status, 500)
  assert.doesNotMatch(JSON.stringify(response.body), /secrets|SELECT/)
  assert.ok(response.body.error.details.requestId)
  assert.deepEqual(reported, ['SELECT * FROM secrets'])
})

test('rate limits slow a burst and repeated failed sign-ins', async () => {
  const h = createHarness({ apiOptions: { rateLimit: { limit: 5, windowMs: 60_000, failedAuthLimit: 3 } } })
  const codes = []
  for (let i = 0; i < 4; i += 1) codes.push((await h.call(null, 'GET', '/v1/platform/consent', { ip: 'attacker' })).status)
  assert.deepEqual(codes, [401, 401, 401, 429])
  const burst = []
  for (let i = 0; i < 7; i += 1) burst.push((await h.call('student-1', 'GET', '/v1/platform/consent', { ip: 'busy' })).status)
  assert.deepEqual(burst, [200, 200, 200, 200, 200, 429, 429])
  h.advance(61_000)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/consent', { ip: 'busy' })).status, 200)
})

test('HTTP binding: security headers, JSON only, body limit, no CORS by default', async (t) => {
  const h = createHarness()
  const server = createPlatformServer({ api: h.api, bodyLimit: 2048, allowedOrigins: ['https://portal.example.edu'] })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = `http://127.0.0.1:${server.address().port}`
  const auth = { authorization: `Bearer ${h.tokens['student-1']}` }

  const health = await fetch(`${base}/v1/platform/health`, { headers: { origin: 'https://evil.example' } })
  assert.equal(health.status, 200)
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(health.headers.get('cache-control'), 'no-store')
  assert.equal(health.headers.get('access-control-allow-origin'), null)
  assert.ok(health.headers.get('x-request-id'))

  const allowedOrigin = await fetch(`${base}/v1/platform/health`, { headers: { origin: 'https://portal.example.edu' } })
  assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'https://portal.example.edu')
  assert.equal((await fetch(`${base}/v1/platform/consent`, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } })).status, 403)

  const wrongType = await fetch(`${base}${PLAN}`, { method: 'POST', headers: { ...auth, 'content-type': 'text/plain' }, body: '{}' })
  assert.equal(wrongType.status, 415)
  const badJson = await fetch(`${base}${PLAN}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: '{nope' })
  assert.equal(badJson.status, 400)
  const huge = await fetch(`${base}${PLAN}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ payload: 'x'.repeat(5000) }) })
  assert.equal(huge.status, 413)
  const ok = await fetch(`${base}${PLAN}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ goal: 'Switch' }) })
  assert.equal(ok.status, 202)
  assert.equal((await ok.json()).proposal.status, 'awaiting_approval')
  assert.equal((await fetch(`${base}${PLAN}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401)
})

const unitIn = (workspaceId, effect = 'propose') => GW_MCP_WORK_UNIT_REGISTRY.find((unit) => unit.workspaceId === workspaceId && unit.effect === effect)

test('the person who requested a change cannot also approve it', async () => {
  const h = createHarness()
  const made = await h.call('advisor-1', 'POST', PLAN, { body: { subject: 'student-2', accessReason: 'Student asked me to file this' } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  const attempt = await h.call('advisor-1', 'POST', `${url}/approve`, { body: { rationale: 'Approving my own request.' } })
  assert.equal(attempt.status, 403)
  assert.equal(attempt.body.error.code, 'NOT_AN_APPROVER')
  assert.equal((await h.call('advisor-1', 'GET', url)).status, 200) // they can still see and withdraw it
})

test('consent withdrawn after a request closes the request instead of letting it be approved', async () => {
  const h = createHarness()
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })
  const made = await h.call('student-1', 'POST', DISCLOSURE, { body: {} })
  assert.equal(made.status, 202)
  const approver = ACTORS.find((actor) => actor.id === 'registrar-1') // no role is named on the default approval; records are protected, so the registrar decides it
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] } })
  const approve = await h.call(approver.id, 'POST', `/v1/platform/proposals/${made.body.proposal.id}/approve`, { body: { rationale: 'Looks fine.' } })
  assert.equal(approve.status, 409)
  assert.equal(approve.body.error.code, 'CONSENT_WITHDRAWN')
  assert.equal(h.api.proposals.get(made.body.proposal.id).status, 'rejected')
})

test('health requests are not opened to the administrator or auditor by role, and others see a summary', async () => {
  const h = createHarness()
  const unit = unitIn('student-health')
  const made = await h.call('student-1', 'POST', unit.api.path, { body: { payload: { note: 'private' } } })
  assert.equal(made.status, 202)
  const url = `/v1/platform/proposals/${made.body.proposal.id}`
  for (const who of ['admin-1', 'auditor-1', 'advisor-1']) {
    assert.equal((await h.call(who, 'GET', url)).status, 404, who)
    assert.deepEqual((await h.call(who, 'GET', '/v1/platform/proposals')).body.proposals, [], who)
  }
  assert.equal((await h.call('student-1', 'GET', url)).status, 200)
  assert.equal((await h.call('health-1', 'GET', url)).status, 200)

  // an ordinary request: admin and auditor see that it exists and how it was decided, not what it contains
  const plan = await h.call('student-1', 'POST', PLAN, { body: { payload: { toProgram: 'cs' } } })
  const seen = (await h.call('auditor-1', 'GET', `/v1/platform/proposals/${plan.body.proposal.id}`)).body.proposal
  assert.equal(seen.status, 'awaiting_approval')
  assert.equal(seen.steps, undefined)
  assert.equal(seen.facts, undefined)
  assert.doesNotMatch(JSON.stringify(seen), /toProgram/)
  assert.ok((await h.call('advisor-1', 'GET', `/v1/platform/proposals/${plan.body.proposal.id}`)).body.proposal.steps)
})

test('an audit ledger that fails verification blocks changes but stays readable', async () => {
  const h = createHarness()
  await h.call('student-1', 'POST', PLAN, { body: {} })
  const file = path.join(h.dir, 'ledger', 'audit-v1.json')
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('proposal.requested', 'proposal.nothing_to_see'))
  h.restart()
  assert.equal((await h.call(null, 'GET', '/v1/platform/health')).body.status, 'degraded')
  const blocked = await h.call('student-1', 'POST', PLAN, { body: {} })
  assert.equal(blocked.status, 503)
  assert.equal(blocked.body.error.code, 'LEDGER_INTEGRITY')
  assert.equal((await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')).body.valid, false)
  assert.equal((await h.call('student-1', 'GET', '/v1/platform/consent')).status, 200)
  assert.equal((await h.call('admin-1', 'POST', '/v1/platform/recover', { body: {} })).status, 409)
})

test('a store that cannot be parsed stops the server from starting instead of resetting to empty', async () => {
  for (const file of ['ledger/audit-v1.json', 'ledger/events-v1.json', 'records/consent-v1.json', 'records/proposals-v1.json', 'policy/policy-registry-v1.json']) {
    const h = createHarness()
    await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:schedule'] } })
    await h.call('student-1', 'POST', PLAN, { body: {} })
    await h.call('service-1', 'POST', '/v1/platform/events', { body: { type: 'enrollment.confirmed', entityRefs: [] } })
    fs.writeFileSync(path.join(h.dir, file), '{truncated')
    assert.throws(() => h.restart(), /unreadable|corrupt|expected shape/i, file)
  }
})

test('a client cannot dodge the reserved event types or name other people as targets', async () => {
  const h = createHarness()
  for (const type of [' policy.published', 'POLICY.published', 'Consent.granted', 'access.denied', 'platform.recovered', 42, ['policy.published'], null]) {
    assert.equal((await h.call('service-1', 'POST', '/v1/platform/events', { body: { type, entityRefs: [] } })).status, 400, String(type))
  }
  assert.equal(h.api.audit.query({ type: 'policy.published' }).filter((entry) => !entry.event.payload?.seeded).length, 0)

  const made = await h.call('student-1', 'POST', PLAN, { body: { targetEntities: [
    { type: 'person', id: 'student-2' }, { type: 'student', id: 'student-1' }, { type: 'course', id: 'BIO-220' }, { type: 'Bad Type!', id: 'x' },
  ] } })
  assert.deepEqual(h.api.proposals.get(made.body.proposal.id).intent.targetEntities.map((item) => `${item.type}:${item.id}`), ['student:student-1', 'course:BIO-220'])
})

test('limits are per person as well as per address, and a rotating address cannot grow memory without bound', async () => {
  const h = createHarness({ apiOptions: { rateLimit: { limit: 10_000, actorLimit: 6, writeLimit: 3, windowMs: 60_000 } } })
  const writes = []
  for (let i = 0; i < 5; i += 1) writes.push((await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: [] }, ip: `ip-${i}` })).status)
  assert.deepEqual(writes, [200, 200, 200, 429, 429])
  assert.equal((await h.call('student-2', 'GET', '/v1/platform/consent')).status, 200) // someone else is unaffected
})

test('tokens expire by default, and an unparseable URL is a 400', async (t) => {
  const { issueToken } = await import('./auth.js')
  const { entry } = issueToken({ id: 'x', roles: ['student'] })
  assert.ok(Date.parse(entry.expiresAt) > Date.now() && Date.parse(entry.expiresAt) <= Date.now() + 8 * 60 * 60 * 1000 + 1000)
  assert.equal(issueToken({ id: 'x', roles: ['student'], expiresAt: null }).entry.expiresAt, null)

  const h = createHarness()
  const server = createPlatformServer({ api: h.api })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const { default: http } = await import('node:http')
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '//[', method: 'GET' }, (res) => { res.resume(); resolve(res.statusCode) })
    req.on('error', reject)
    req.end()
  })
  assert.equal(status, 400)
})
