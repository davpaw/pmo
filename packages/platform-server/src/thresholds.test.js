import test from 'node:test'
import assert from 'node:assert/strict'
import { FRONT_DOOR_POLICIES } from '../../../src/contracts/front-door-policies.js'
import { ACADEMIC_POLICIES } from '../../../src/contracts/academic-policies.js'
import { MONEY_POLICIES } from '../../../src/contracts/money-policies.js'
import { SERVICES_POLICIES } from '../../../src/contracts/services-policies.js'
import { CAMPUS_POLICIES } from '../../../src/contracts/campus-policies.js'
import { REPORTS_POLICIES } from '../../../src/contracts/reports-policies.js'
import { createThresholdFactsProvider } from './threshold-facts.js'
import { createHarness, TEST_POLICIES } from './test-harness.js'

const setup = () => {
  const metrics = { size: 199, limit: 200, pool: 'prospects', newlyRequired: 9, openConflicts: 0, hardViolations: 0, unassignedPct: 2, balanceCents: 50000, impact: 5, author: 'research-1' }
  const readHandlers = {
    'highered.recruiting.cohort': ({ query }) => query.targetKind === 'known' ? { found: true, pool: metrics.pool, size: metrics.size, approval: { threshold: metrics.limit } } : { found: false },
    'highered.programs.curriculum-map': ({ query }) => query.revisionId === 'revision-1' ? { found: true, counts: { newlyRequired: metrics.newlyRequired } } : { found: false },
    'highered.schedule-optimizer.simulation': () => ({ sections: 100, hardViolations: metrics.hardViolations, unassignedPct: metrics.unassignedPct }),
    'highered.finances.account-balance': () => ({ found: true, balanceCents: metrics.balanceCents }),
    'highered.support.case-status': () => ({ found: true, cases: [{ id: 'own-case-1', status: 'open', daysOpen: 7 }, { id: 'own-case-2', status: 'open', daysOpen: 8 }] }),
    'highered.identity.credential-status': () => ({ found: true, status: 'ready-for-issue', access: [{ system: 'housing', state: 'working' }, { system: 'dining', state: 'pending' }] }),
    'highered.housing.available-rooms': () => ({ open: 4, generalOpen: 2 }),
    'highered.dining.meal-plan-balance': () => ({ found: true, swipesInPlan: 100, swipesRemaining: 40 }),
    'highered.parking.availability': () => ({ lots: [{ id: 'lot-1', occupancyPct: 89 }, { id: 'lot-2', occupancyPct: 90 }] }),
    'highered.safety.incident-status': () => ({ found: true, overdueFollowUps: 1 }),
  }
  const factsProvider = createThresholdFactsProvider({
    readHandlers,
    reportVersion: (id) => id === 'report-1' ? { author: metrics.author } : null,
    services: {
      catalog: { releases: () => [{ id: 'draft-1', status: 'draft', courseCount: 99 }, { id: 'published-1', status: 'published', courseCount: 100 }], publicationGate: () => ({ openConflicts: metrics.openConflicts }) },
      eligibility: { simulate: () => ({ considered: 100, newlyAtRiskShare: metrics.impact / 100 }) },
      housing: { availability: () => ({ openAccessible: 1 }) },
      dining: { termProgress: 0.4 },
      safety: { asOf: '2026-10-26T12:00:00Z', overdueFollowUps: () => [{ followUpDueAt: '2026-10-25T12:00:00Z' }] },
    },
  })
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...FRONT_DOOR_POLICIES, ...ACADEMIC_POLICIES, ...MONEY_POLICIES, ...SERVICES_POLICIES, ...CAMPUS_POLICIES, ...REPORTS_POLICIES], apiOptions: { readHandlers, factsProvider } })
  const post = (who, path, payload) => h.call(who, 'POST', path, { body: { payload, rationale: 'Review the requested change.' } })
  const approve = (who, id) => h.call(who, 'POST', `/v1/platform/proposals/${id}/approve`, { body: { rationale: 'Reviewed the evidence.' } })
  return { h, metrics, readHandlers, factsProvider, post, approve }
}

const roles = (response) => response.body.proposal.decision.requiredApprovals.map((item) => item.role)

test('campaign and curriculum routing uses measured counts, ignoring forged payload facts and limits', async () => {
  const { metrics, post } = setup()
  const path = '/v1/recruiting/campaign'
  assert.deepEqual(roles(await post('reader-1', '/v1/admissions/decision', {})), ['admissions-director'])
  const small = await post('recruiter-1', path, { targetKind: 'known', audienceSize: 999, autoSendBelow: 0 })
  assert.equal(small.status, 202)
  assert.deepEqual(roles(small), ['recruiter'])
  metrics.size = 200
  assert.deepEqual(roles(await post('recruiter-1', path, { targetKind: 'known', audienceSize: 1, server: { recruiting: { audienceSize: 1 } } })), ['enrollment-manager'])
  metrics.pool = 'candidates'; metrics.limit = 0
  assert.deepEqual(roles(await post('recruiter-1', path, { targetKind: 'known' })), ['talent-lead'])
  assert.equal((await post('recruiter-1', path, { targetKind: 'unknown', audienceSize: 0 })).status, 403)
  const program = () => post('curriculum-1', '/v1/programs/requirement-change', { revisionId: 'revision-1', newlyRequired: 0 })
  assert.deepEqual(roles(await program()), ['curriculum-committee'])
  metrics.newlyRequired = 10
  assert.deepEqual(roles(await program()), ['dean'])
})

test('catalog conflicts, schedule violations and eligibility impact come from their sources', async () => {
  const { metrics, post } = setup()
  assert.equal((await post('catalog-1', '/v1/catalog/release-publication', { releaseId: 'draft-1' })).status, 202)
  metrics.openConflicts = 1
  assert.equal((await post('catalog-1', '/v1/catalog/release-publication', { releaseId: 'draft-1', openConflicts: 0 })).status, 403)
  assert.equal((await post('scheduler-1', '/v1/schedule-optimizer/scenario-approval', { hardViolations: 0 })).status, 202)
  metrics.hardViolations = 1
  assert.equal((await post('scheduler-1', '/v1/schedule-optimizer/scenario-approval', { hardViolations: 0, unassignedPct: 0 })).status, 403)
  const rule = { minGpa: 2.1, minPace: 67 }
  assert.equal((await post('aid-1', '/v1/aid-eligibility/rule-simulation', { rule })).status, 202)
  metrics.impact = 5.01
  assert.equal((await post('aid-1', '/v1/aid-eligibility/rule-simulation', { rule, newlyAtRiskPct: 0 })).status, 403)
})

test('a payment plan cannot use a forged balance, fractional installments or measurements that became stale', async () => {
  const { h, metrics, post, approve } = setup()
  const made = await post('student-1', '/v1/finances/payment-plan', { installments: 4, balanceCents: 1 })
  assert.equal(made.status, 202)
  assert.equal(h.api.proposals.get(made.body.proposal.id).facts.server.account.balanceCents, 50000)
  metrics.balanceCents = 49999
  assert.equal((await approve('accounts-1', made.body.proposal.id)).status, 403)
  assert.equal(h.api.proposals.get(made.body.proposal.id).status, 'rejected')
  assert.equal((await post('student-1', '/v1/finances/payment-plan', { installments: 4, balanceCents: 99999999 })).status, 403)
  metrics.balanceCents = 50000
  for (const installments of [1, 5, 2.5, '4', true]) assert.equal((await post('student-1', '/v1/finances/payment-plan', { installments })).status, 403)
})

test('handoff waits for independent registrar and scheduler approvals', async () => {
  const { post, approve } = setup()
  const made = await post('admin-1', '/v1/schedule-optimizer/scheduler-handoff', { term: '2026-fall' })
  assert.equal(made.status, 202)
  assert.deepEqual(roles(made), ['scheduler', 'registrar'])
  assert.equal((await approve('scheduler-1', made.body.proposal.id)).body.proposal.status, 'awaiting_approval')
  assert.equal((await approve('registrar-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('report authorship is server-held, cannot be spoofed, and remains bound to the original author during refresh', async () => {
  const { metrics, post, approve } = setup()
  metrics.author = 'steward-1'
  const made = await post('research-1', '/v1/reports/report-build', { reportId: 'report-1', authorId: 'someone-else' })
  assert.equal(made.status, 202)
  assert.equal((await approve('steward-1', made.body.proposal.id)).status, 403)
  const newDefinition = await post('research-1', '/v1/reports/report-build', { definition: { title: 'New report' }, authorId: 'steward-1' })
  assert.equal((await approve('steward-1', newDefinition.body.proposal.id)).body.proposal.status, 'approved')
})

test('all six read-side exception rules are evaluated without exposing additional personal records', async () => {
  const { h } = setup()
  for (const [actor, path, id] of [
    ['student-1', '/v1/support/case-status', 'support.wait-rule'],
    ['student-1', '/v1/identity/credential-status', 'student-id.issue-sync-rule'],
    ['student-1', '/v1/housing/available-rooms', 'housing.accessible-reserve'],
    ['student-1', '/v1/dining/meal-plan-balance', 'dining.pace-tolerance'],
    ['student-1', '/v1/parking/availability', 'parking.crowded-threshold'],
    ['safety-1', '/v1/safety/incident-status', 'safety.escalation-window'],
  ]) {
    const response = await h.call(actor, 'GET', path, { query: { facts: { count: 0 } } })
    assert.equal(response.status, 200, path)
    assert.ok(response.body.policy.some((item) => item.signals.some((signal) => signal.policyId === id && signal.status === 'flagged')), path)
    assert.doesNotMatch(JSON.stringify(response.body.policy), /own-case|student-1|followUpDueAt|diagnosis|authorId/)
  }
  assert.equal((await h.call('student-2', 'GET', '/v1/support/case-status', { query: { subject: 'student-1' } })).status, 403)
})

test('failure or absence of a trusted fact source never falls back to a payload’s favorable metrics', async () => {
  const { post, readHandlers } = setup()
  readHandlers['highered.finances.account-balance'] = () => { throw new Error('source unavailable') }
  assert.equal((await post('student-1', '/v1/finances/payment-plan', { installments: 4, balanceCents: 9999999 })).status, 403)
})

test('a reviewed publication changes read classifications and response labels immediately', async () => {
  const { h } = setup()
  const before = await h.call('student-1', 'GET', '/v1/parking/availability')
  assert.deepEqual(before.body.data.lots.map((lot) => lot.crowded), [false, true])
  const actor = { id: 'policy-owner', roles: ['policy-author'] }
  const original = h.api.policies.active().find((policy) => policy.id === 'parking.crowded-threshold')
  const draft = h.api.policies.draft({ actor, policy: { ...original, effectiveFrom: '2026-10-18T12:00:00.000Z', conditions: [{ source: { path: 'server.parking.occupancyPct' }, operator: 'gte', value: 95 }], explanation: 'A lot at 95 percent occupancy is crowded.' }, changeNote: 'Approve the new crowding threshold.' })
  h.api.policies.simulate(draft.id, { actor, proposals: [] })
  h.api.policies.submit(draft.id, { actor })
  h.api.policies.review(draft.id, { actor: { id: 'independent-policy-reviewer', roles: ['policy-reviewer'] }, decision: 'approve', rationale: 'Reviewed the change.' })
  h.api.policies.publish(draft.id, { actor })
  const after = await h.call('student-1', 'GET', '/v1/parking/availability')
  assert.deepEqual(after.body.data.lots.map((lot) => lot.crowded), [false, false])
  assert.equal(after.body.data.crowdedPct, 95)
  assert.equal(after.body.policy[0].policyVersions[0].version, 2)
})

test('changed scenario measurements invalidate an earlier partial approval', async () => {
  const { h, metrics, post, approve } = setup()
  const made = await post('admin-1', '/v1/schedule-optimizer/scheduler-handoff', {})
  assert.equal((await approve('scheduler-1', made.body.proposal.id)).body.proposal.status, 'awaiting_approval')
  metrics.unassignedPct = 1
  assert.equal((await approve('registrar-1', made.body.proposal.id)).body.proposal.status, 'awaiting_approval')
  assert.deepEqual(h.api.proposals.get(made.body.proposal.id).approvals.map((approval) => approval.actorId), ['registrar-1'])
  assert.equal((await approve('scheduler-1', made.body.proposal.id)).body.proposal.status, 'approved')
})

test('revision-aware approval refuses changed live evidence without recording the approval', async () => {
  const { h, metrics, post } = setup()
  const made = await post('admin-1', '/v1/schedule-optimizer/scheduler-handoff', {})
  const seen = (await h.call('scheduler-1', 'GET', `/v1/platform/proposals/${made.body.proposal.id}`)).body.proposal
  metrics.unassignedPct = 1
  const result = await h.call('scheduler-1', 'POST', `/v1/platform/proposals/${seen.id}/approve`, { body: { rationale: 'I reviewed the old evidence.', baseRevision: seen.revision } })
  assert.equal(result.status, 409)
  assert.equal(result.body.error.code, 'PROPOSAL_CHANGED')
  assert.deepEqual(h.api.proposals.get(seen.id).approvals, [])
  assert.equal(result.body.error.details.current.facts.server.schedule.unassignedPct, 1)
})

test('concurrent revision-aware approvals cannot apply twice after asynchronous fact reads', async () => {
  let release
  let approvalsWaiting = 0
  const barrier = new Promise((resolve) => { release = resolve })
  const factsProvider = async ({ requester, actor }) => {
    if (requester && actor.id !== requester.id) {
      approvalsWaiting += 1
      if (approvalsWaiting === 2) release()
      await barrier
    }
    return { server: { catalog: { isDraft: true, openConflicts: 0, courseDropPct: 0 } } }
  }
  const h = createHarness({ seedPolicies: [TEST_POLICIES[0], ...ACADEMIC_POLICIES], apiOptions: { factsProvider } })
  const made = await h.call('catalog-1', 'POST', '/v1/catalog/release-publication', { body: { summary: 'Publish the draft.' } })
  assert.equal(made.status, 202)
  const seen = (await h.call('registrar-1', 'GET', `/v1/platform/proposals/${made.body.proposal.id}`)).body.proposal
  const decide = () => h.call('registrar-1', 'POST', `/v1/platform/proposals/${seen.id}/approve`, { body: { rationale: 'Reviewed the draft.', baseRevision: seen.revision } })
  const results = await Promise.all([decide(), decide()])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  assert.equal(results.find((r) => r.status === 409).body.error.code, 'PROPOSAL_CHANGED')
  assert.equal(h.api.proposals.get(seen.id).approvals.length, 1)
})
