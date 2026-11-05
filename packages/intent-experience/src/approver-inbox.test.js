import test from 'node:test'
import assert from 'node:assert/strict'
import { APPROVER_ACTORS } from './personas.js'
import { createDemoExperience } from './demo.js'
import { createApproverInbox } from './approver-inbox.js'

const { registrar } = APPROVER_ACTORS
const BASE = 'https://platform.example.edu'

/** A stand-in for the platform server: one shared queue, decisions checked against the revision the caller names. */
const fakePlatform = (proposal) => {
  const state = { proposal: { ...proposal, revision: 'r1' }, calls: [] }
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body })
  const fetchImpl = async (url, init = {}) => {
    const { pathname } = new URL(url)
    state.calls.push({ method: init.method, pathname, headers: init.headers, credentials: init.credentials, body: init.body ? JSON.parse(init.body) : null })
    if (init.headers.authorization !== 'Bearer tok') return json(401, { error: { code: 'UNAUTHENTICATED', message: 'No.' } })
    if (pathname === '/v1/platform/inbox') {
      const waiting = state.proposal.status === 'awaiting_approval'
      return json(200, { queue: waiting ? [state.proposal] : [], recent: waiting ? [] : [state.proposal] })
    }
    const match = pathname.match(/^\/v1\/platform\/proposals\/([^/]+)\/(approve|reject|revise|run)$/)
    if (!match) return json(404, { error: { code: 'NOT_FOUND', message: 'No.' } })
    const body = JSON.parse(init.body)
    if (body.baseRevision !== state.proposal.revision) return json(409, { error: { code: 'PROPOSAL_CHANGED', message: 'Changed.', details: { current: state.proposal } } })
    if (match[2] === 'run' && state.proposal.status !== 'approved') return json(409, { error: { code: 'NOT_APPROVED', message: 'Not approved.' } })
    const status = { approve: 'approved', reject: 'rejected', revise: 'awaiting_approval', run: 'executed' }[match[2]]
    state.proposal = { ...state.proposal, status, revision: 'r2' }
    return json(200, { proposal: state.proposal })
  }
  return { state, fetchImpl }
}

const setup = async () => {
  const env = await createDemoExperience()
  const proposal = env.proposals.get(env.desk.inbox(registrar).items[0].id)
  const fake = fakePlatform(proposal)
  const make = (extra = {}) => createApproverInbox({ platform: { baseUrl: BASE, getToken: () => 'tok', fetchImpl: fake.fetchImpl }, now: env.clock.now, ...extra })
  return { env, proposal, fake, make }
}

test('without a platform address it is the local desk, unchanged', async () => {
  const env = await createDemoExperience()
  const approver = createApproverInbox({ desk: env.desk })
  assert.equal(approver.mode, 'local')
  const inbox = await approver.inbox(registrar)
  assert.deepEqual(inbox, env.desk.inbox(registrar))
  const card = inbox.items[0]
  const done = await approver.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'Yes.' })
  assert.equal(done.ok, true)
  assert.equal(env.proposals.get(card.id).status, 'approved')
  assert.throws(() => createApproverInbox({}), /needs a desk/)
  assert.equal(createApproverInbox({ desk: env.desk, platform: { baseUrl: BASE } }).mode, 'local', 'an address with no way to sign in stays local')
})

test('server mode shows the server queue as the same inbox view the local desk produces', async () => {
  const { env, proposal, fake, make } = await setup()
  const approver = make()
  assert.equal(approver.mode, 'server')
  const inbox = await approver.inbox(registrar)
  const local = env.desk.inbox(registrar)
  assert.equal(inbox.source, 'server')
  assert.deepEqual(inbox.items.map((card) => card.id), [proposal.id])
  assert.equal(inbox.items[0].revision, 'r1')
  assert.equal(inbox.items[0].title, local.items[0].title)
  assert.deepEqual(inbox.counts, { needsDecision: 1, exceptions: local.counts.exceptions, recent: 0 })
  assert.equal(inbox.items[0].controls.approve.enabled, true)
  assert.equal(inbox.items[0].controls.reject.enabled, true)
  assert.equal(inbox.items[0].controls.modify.enabled, local.items[0].controls.modify.enabled, 'adjusting is offered where the plan allows it')
  assert.equal(inbox.items[0].controls.run.enabled, false)
  assert.deepEqual(fake.state.calls[0], { method: 'GET', pathname: '/v1/platform/inbox', headers: { authorization: 'Bearer tok' }, credentials: 'omit', body: null })
})

test('a decision carries the revision the approver was shown', async () => {
  const { proposal, fake, make } = await setup()
  const approver = make()
  await approver.inbox(registrar)
  const done = await approver.decide({ proposalId: proposal.id, action: 'approve', actor: registrar, rationale: 'Looks right.' })
  assert.equal(done.ok, true)
  assert.equal(done.card.status, 'approved')
  const post = fake.state.calls.at(-1)
  assert.deepEqual(post.body, { rationale: 'Looks right.', baseRevision: 'r1' })
  const after = await approver.inbox(registrar)
  assert.equal(after.empty, true)
  assert.deepEqual(after.recent.map((card) => card.id), [proposal.id])
})

test('a second approver on an out-of-date screen gets a conflict with the current card and changes nothing', async () => {
  const { proposal, fake, make } = await setup()
  const first = make()
  const second = make()
  await first.inbox(registrar)
  await second.inbox(registrar)
  assert.equal((await first.decide({ proposalId: proposal.id, action: 'approve', actor: registrar, rationale: 'Approved.' })).ok, true)

  const late = await second.decide({ proposalId: proposal.id, action: 'reject', actor: registrar, rationale: 'Declined.' })
  assert.equal(late.ok, false)
  assert.equal(late.conflict, true)
  assert.equal(late.code, 'PROPOSAL_CHANGED')
  assert.equal(late.card.status, 'approved')
  assert.equal(fake.state.proposal.status, 'approved', 'the first decision stands')
})

test('server mode refuses what it cannot do before calling the server', async () => {
  const { proposal, fake, make } = await setup()
  const approver = make()
  assert.equal((await approver.decide({ proposalId: proposal.id, action: 'approve', actor: registrar, rationale: 'Yes.' })).code, 'REVISION_UNKNOWN')
  await approver.inbox(registrar)
  const before = fake.state.calls.length
  assert.equal((await approver.decide({ proposalId: proposal.id, action: 'approve', actor: registrar, rationale: '  ' })).code, 'RATIONALE_REQUIRED')
  assert.equal((await approver.decide({ proposalId: proposal.id, action: 'modify', actor: registrar, rationale: 'Smaller.' })).code, 'NO_CHANGES')
  assert.equal((await approver.decide({ proposalId: proposal.id, action: 'modify', actor: registrar, rationale: ' ', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }] })).code, 'RATIONALE_REQUIRED')
  assert.equal((await approver.decide({ proposalId: proposal.id, action: 'shred', actor: registrar, rationale: 'x' })).code, 'UNKNOWN_ACTION')
  assert.equal(fake.state.calls.length, before)
})

test('signed out or unreachable gives an empty inbox with the reason, never a stale one', async () => {
  const { proposal, fake } = await setup()
  const signedOut = createApproverInbox({ platform: { baseUrl: BASE, getToken: () => '', fetchImpl: fake.fetchImpl } })
  const view = await signedOut.inbox(registrar)
  assert.equal(view.empty, true)
  assert.equal(view.error.code, 'NO_TOKEN')
  assert.equal(fake.state.calls.length, 0)

  const down = createApproverInbox({ platform: { baseUrl: BASE, getToken: () => 'tok', fetchImpl: async () => { throw new Error('ECONNRESET 10.0.0.5') } } })
  const offline = await down.inbox(registrar)
  assert.equal(offline.error.code, 'UNREACHABLE')
  assert.doesNotMatch(JSON.stringify(offline), /10\.0\.0\.5/)
  assert.equal((await down.decide({ proposalId: proposal.id, action: 'approve', actor: registrar, rationale: 'Yes.', baseRevision: 'r1' })).code, 'UNREACHABLE')
})

test('the platform address must be a web address', () => {
  assert.throws(() => createApproverInbox({ platform: { baseUrl: 'ftp://x', getToken: () => 't' } }), /web address/)
})

test('server mode adjusts an awaiting proposal and runs an approved one, each against the revision it saw', async () => {
  const { proposal, fake, make } = await setup()
  const approver = make()
  await approver.inbox(registrar)
  const changes = [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }]
  const adjusted = await approver.decide({ proposalId: proposal.id, action: 'modify', actor: registrar, rationale: 'Smaller.', changes })
  assert.equal(adjusted.ok, true)
  const revise = fake.state.calls.at(-1)
  assert.equal(revise.pathname, `/v1/platform/proposals/${proposal.id}/revise`)
  assert.deepEqual(revise.body, { baseRevision: 'r1', rationale: 'Smaller.', changes })

  const early = await approver.decide({ proposalId: proposal.id, action: 'run', actor: registrar })
  assert.equal(early.code, 'REVISION_UNKNOWN', 'a revision the approver has not reloaded is not run on')

  await approver.inbox(registrar)
  fake.state.proposal = { ...fake.state.proposal, status: 'approved', revision: 'r3' }
  const view = await approver.inbox(registrar)
  assert.equal(view.recent[0].controls.run.enabled, true)
  assert.equal(view.recent[0].controls.modify.enabled, false)
  const ran = await approver.decide({ proposalId: proposal.id, action: 'run', actor: registrar })
  assert.equal(ran.ok, true)
  const run = fake.state.calls.at(-1)
  assert.equal(run.pathname, `/v1/platform/proposals/${proposal.id}/run`)
  assert.deepEqual(run.body, { baseRevision: 'r3' })
})

test('server mode reports a stale adjustment or run as a conflict and changes nothing', async () => {
  const { proposal, fake, make } = await setup()
  const approver = make()
  await approver.inbox(registrar)
  fake.state.proposal = { ...fake.state.proposal, revision: 'r9' }
  const late = await approver.decide({ proposalId: proposal.id, action: 'modify', actor: registrar, rationale: 'Smaller.', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }] })
  assert.equal(late.conflict, true)
  assert.equal(late.code, 'PROPOSAL_CHANGED')
  assert.equal(fake.state.proposal.revision, 'r9')
})
