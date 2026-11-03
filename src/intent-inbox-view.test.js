import test from 'node:test'
import assert from 'node:assert/strict'
import { APPROVER_ACTORS, createDemoExperience } from '@highered/intent-experience'
import { buildIntentInboxModel, createIntentInboxState, renderIntentInbox } from './intent-inbox-view.js'

const staff = { id: 'staff', roles: ['staff'] }
const admin = { id: 'institution-admin', roles: ['institution-admin'] }
const guest = { id: 'guest', roles: ['guest'] }

test('only approvers get an inbox', () => {
  const view = createIntentInboxState()
  assert.equal(buildIntentInboxModel({ state: view, user: guest }).kind, 'not-an-approver')
  assert.match(renderIntentInbox({ user: guest, view }), /for staff/)
  assert.equal(view.loading, null, 'nothing is built for someone who cannot use it')
})

test('staff see a loading state, then the advisor inbox, and can act as another approver', async () => {
  const view = createIntentInboxState()
  let renders = 0
  assert.match(renderIntentInbox({ user: staff, view, rerender: () => { renders += 1 } }), /aria-busy="true"/)
  await view.loading
  assert.equal(renders, 1)
  const model = buildIntentInboxModel({ state: view, user: staff })
  assert.equal(model.kind, 'ready')
  assert.equal(model.actor.role, 'advisor')
  assert.equal(model.inbox.counts.needsDecision, 2)

  view.approverId = APPROVER_ACTORS.registrar.id
  const html = renderIntentInbox({ user: staff, view })
  assert.match(html, /Prepare optimization inputs/)
  assert.match(html, /data-ix-form="intent"/)
  assert.match(html, /<option value="registrar-demo" selected>/)
})

test('an administrator lands as the administrator, and changing user resets the view', async () => {
  const view = createIntentInboxState()
  renderIntentInbox({ user: admin, view })
  await view.loading
  assert.equal(buildIntentInboxModel({ state: view, user: admin }).actor.role, 'institution-admin')
  view.approverId = APPROVER_ACTORS.registrar.id
  renderIntentInbox({ user: staff, view })
  assert.equal(view.approverId, null)
  assert.equal(buildIntentInboxModel({ state: view, user: staff }).actor.role, 'advisor')
})

test('a decision made on the web shows up in the shared experience', async () => {
  const experience = await createDemoExperience()
  const card = experience.desk.inbox(APPROVER_ACTORS.registrar).items[0]
  const result = await experience.desk.decide({ proposalId: card.id, action: 'approve', actor: APPROVER_ACTORS.registrar, rationale: 'Yes.' })
  assert.equal(result.ok, true)
  const view = { ...createIntentInboxState(), experience, forUser: 'staff', approverId: APPROVER_ACTORS.registrar.id }
  assert.match(renderIntentInbox({ user: staff, view }), /Nothing needs your decision right now/)
})

test('configured platform shows signed-out, loading and unreachable states without a demo fallback', async () => {
  const view = createIntentInboxState()
  const platform = { baseUrl: 'https://platform.example.edu', getToken: () => null }
  assert.match(renderIntentInbox({ user: staff, view, platform }), /Sign in to the platform/)
  assert.equal(view.experience, null)
  platform.getToken = () => 'signed-in'
  platform.fetchImpl = async () => { throw Error('offline') }
  assert.match(renderIntentInbox({ user: staff, view, platform }), /aria-busy="true"/)
  await view.loading
  assert.match(renderIntentInbox({ user: staff, view, platform }), /could not be reached/)
  assert.doesNotMatch(renderIntentInbox({ user: staff, view, platform }), /Nothing needs your decision/)
})

test('two root inboxes share the queue and a stale decision refreshes it while retaining the reason', async () => {
  const { decideIntentInbox } = await import('./intent-inbox-view.js')
  const experience = await createDemoExperience()
  const card = experience.desk.inbox(APPROVER_ACTORS.registrar).items[0]
  let proposal = { ...experience.proposals.get(card.id), revision: 'r1' }
  let decisions = 0
  const response = (status, body) => ({ status, ok: status < 400, json: async () => body })
  const platform = { baseUrl: 'https://platform.example.edu', getToken: () => 'signed-in', fetchImpl: async (url, init) => {
    if (init.method === 'GET') return response(200, { queue: proposal.status === 'awaiting_approval' ? [proposal] : [], recent: proposal.status === 'awaiting_approval' ? [] : [proposal] })
    const body = JSON.parse(init.body)
    if (body.baseRevision !== proposal.revision) return response(409, { error: { code: 'PROPOSAL_CHANGED', details: { current: proposal } } })
    decisions += 1
    proposal = { ...proposal, status: 'approved', revision: 'r2' }
    return response(200, { proposal })
  } }
  const views = [createIntentInboxState(), createIntentInboxState()]
  for (const view of views) { renderIntentInbox({ user: staff, view, platform }); await view.loading }
  for (const view of views) assert.deepEqual(view.queue.items.map((item) => item.id), [proposal.id])
  const request = { proposalId: proposal.id, action: 'approve', actor: APPROVER_ACTORS.registrar, rationale: '<keep my reason>' }
  await decideIntentInbox(views[0], request)
  await decideIntentInbox(views[1], request)
  assert.equal(decisions, 1)
  assert.equal(views[1].flash.ok, false)
  assert.match(views[1].flash.message, /changed after you opened/)
  assert.equal(views[1].queue.items.length, 0)
  assert.equal(views[1].drafts[proposal.id], request.rationale)
  assert.equal(views[1].busy, false)
  assert.match(renderIntentInbox({ user: staff, view: views[1], platform }), /changed after you opened/)
  assert.doesNotMatch(renderIntentInbox({ user: staff, view: views[1], platform }), /data-ix-approver|data-ix-form="intent"/)
})

test('failed decisions preserve the draft and repeated rendering does not reload the queue', async () => {
  const { decideIntentInbox, inboxPlatform } = await import('./intent-inbox-view.js')
  let requests = 0
  const platform = inboxPlatform({ hook: { baseUrl: 'https://platform.example.edu', getToken: () => 'signed-in', fetchImpl: async () => { requests += 1; return { ok: true, json: async () => ({ queue: [], recent: [] }) } } }, env: {} })
  const view = createIntentInboxState()
  renderIntentInbox({ user: staff, view, platform })
  await view.loading
  renderIntentInbox({ user: staff, view, platform })
  assert.equal(requests, 1)
  view.adapter.decide = async () => { throw Error('offline') }
  await decideIntentInbox(view, { proposalId: 'p', action: 'approve', actor: APPROVER_ACTORS.registrar, rationale: 'Keep this reason' })
  assert.equal(view.drafts.p, 'Keep this reason')
  assert.match(view.flash.message, /reason has been kept/)
  assert.equal(view.busy, false)
  assert.equal(inboxPlatform({ hook: {}, env: { DEV: false, VITE_PLATFORM_DEV_TOKEN: 'dev-token' } }).getToken(), null)
  assert.equal(inboxPlatform({ hook: {}, env: { DEV: true, VITE_PLATFORM_DEV_TOKEN: 'dev-token' } }).getToken(), 'dev-token')
})

test('responses from a previous signed-in user cannot populate the new user queue', async () => {
  let resolve
  const platform = { baseUrl: 'https://platform.example.edu', getToken: () => 'old-token', fetchImpl: () => new Promise((done) => { resolve = done }) }
  const view = createIntentInboxState()
  renderIntentInbox({ user: staff, view, platform })
  const pending = view.loading
  platform.getToken = () => null
  assert.match(renderIntentInbox({ user: admin, view, platform }), /Sign in/)
  resolve({ ok: true, json: async () => ({ queue: [], recent: [] }) })
  await pending
  assert.equal(view.queue, null)
  assert.equal(view.forUser, admin.id)
})
