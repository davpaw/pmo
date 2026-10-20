import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createServerFactsProvider } from './server-facts.js'
import { TEST_POLICIES, createHarness } from './test-harness.js'

const PLAN_UNIT = 'highered.finances.payment-plan'
const PLAN_PATH = '/v1/finances/payment-plan'
const BALANCE = 'highered.finances.account-balance'

const bigBalanceNeedsDirector = createPolicy({
  id: 't.big-plan', title: 'A plan on a large balance needs the aid director', kind: 'approval_threshold', effect: 'require_approval', approverRole: 'aid-director',
  effectiveFrom: '2026-01-01', appliesTo: { workUnitIds: [PLAN_UNIT] },
  conditions: [{ source: { path: 'server.account.balanceCents' }, operator: 'gte', value: 500_000 }],
  explanation: 'A payment plan on a balance of $5,000 or more needs the aid director.',
})

const harnessFor = (readHandlers) => createHarness({
  seedPolicies: [...TEST_POLICIES, bigBalanceNeedsDirector],
  apiOptions: { readHandlers, factsProvider: createServerFactsProvider({ readHandlers }) },
})
const roles = (response) => response.body.proposal.decision.requiredApprovals.map((item) => item.role)

test('a threshold is tested against the system of record, not the payload', async () => {
  const h = harnessFor({ [BALANCE]: () => ({ found: true, balanceCents: 900_000, plan: null }) })
  // The student claims a tiny balance in every place a client can put one.
  const response = await h.call('student-1', 'POST', PLAN_PATH, {
    body: { payload: { balanceCents: 100, server: { account: { balanceCents: 100 } } }, facts: { server: { account: { balanceCents: 100 } } } },
  })
  assert.equal(response.status, 202)
  assert.ok(roles(response).includes('aid-director'), 'the real balance triggers the director')
  const stored = h.api.proposals.get(response.body.proposal.id)
  assert.deepEqual(stored.facts.server.account, { found: true, balanceCents: 900_000, hasPlan: false, verificationPending: false })
})

test('a small balance does not trigger the director', async () => {
  const h = harnessFor({ [BALANCE]: () => ({ found: true, balanceCents: 40_000, plan: { installments: 4 } }) })
  const response = await h.call('student-1', 'POST', PLAN_PATH, { body: { payload: { balanceCents: 9_999_999 } } })
  assert.equal(response.status, 202)
  assert.equal(roles(response).includes('aid-director'), false)
  assert.equal(h.api.proposals.get(response.body.proposal.id).facts.server.account.hasPlan, true)
})

test('when the source cannot answer, the policy fails closed instead of taking the payload', async () => {
  const failing = []
  const readHandlers = { [BALANCE]: () => { throw new Error('ledger offline') } }
  const h = createHarness({
    seedPolicies: [...TEST_POLICIES, bigBalanceNeedsDirector],
    apiOptions: { readHandlers, factsProvider: createServerFactsProvider({ readHandlers, onError: (_error, context) => failing.push(context.source) }) },
  })
  const response = await h.call('student-1', 'POST', PLAN_PATH, { body: { payload: { balanceCents: 100 } } })
  assert.equal(response.status, 403)
  assert.equal(response.body.error.code, 'POLICY_DENIED')
  assert.deepEqual(failing, ['account'])

  const none = harnessFor({})
  assert.equal((await none.call('student-1', 'POST', PLAN_PATH, { body: { payload: { balanceCents: 100 } } })).status, 403)
})

test('a person with no account on file is a fact too, and it is not a number', async () => {
  const h = harnessFor({ [BALANCE]: () => ({ found: false, message: 'none' }) })
  const response = await h.call('student-1', 'POST', PLAN_PATH, { body: { payload: { balanceCents: 900_000 } } })
  assert.equal(response.status, 403, 'balance is missing, so the trigger cannot be evaluated')
  assert.deepEqual(h.api.proposals.list().length ? 1 : 0, 1)
  assert.deepEqual(h.api.proposals.list()[0].facts.server.account, { found: false })
})

test('the provider reads about the person the request is for, and only for units it informs', async () => {
  const asked = []
  const provider = createServerFactsProvider({ readHandlers: { [BALANCE]: ({ subject }) => { asked.push(subject); return { found: true, balanceCents: 1 } } } })
  assert.deepEqual(await provider({ unit: { id: 'highered.academics.academic-plan' }, subject: 'student-1', actor: { id: 'advisor-1' } }), {})
  assert.deepEqual(asked, [])
  const facts = await provider({ unit: { id: PLAN_UNIT }, subject: 'student-2', actor: { id: 'accounts-1' } })
  assert.equal(facts.server.account.balanceCents, 1)
  assert.deepEqual(asked, ['student-2'])
})

test('a role-restricted handler form is read the same way', async () => {
  const provider = createServerFactsProvider({ readHandlers: { [BALANCE]: { roles: ['student-accounts'], run: () => ({ found: true, balanceCents: 7 }) } } })
  assert.equal((await provider({ unit: { id: PLAN_UNIT }, subject: 's', actor: { id: 'a' } })).server.account.balanceCents, 7)
})
