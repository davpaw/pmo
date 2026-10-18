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
