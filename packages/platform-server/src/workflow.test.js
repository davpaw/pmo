import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { ACTORS, createHarness, START } from './test-harness.js'
import { credentialHash, withAuthContext } from './auth-context.js'
import { createWorkflowRegistry } from './workflow-registry.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { WORKFLOW_STORE_KEY } from '../../../src/contracts/workflow.js'

const ROOT = '/v1/platform/workflows'
const fixture = () => {
  let h, verifiedAt = START
  const mixed = { id: 'mixed', roles: ['institution-admin', 'registrar'] }
  const authenticator = { authenticate(headers) {
    const token = /^Bearer (.+)$/.exec(headers.authorization || '')?.[1]
    const found = Object.entries(h?.tokens || {}).find(([, value]) => value === token)?.[0]
    const actor = found === 'mixed' ? mixed : ACTORS.find(a => a.id === found)
    return actor ? withAuthContext({ ...actor, kind: 'person', roles: [...actor.roles] }, { kind: 'token', key: credentialHash('workflow-fixture', token), issuedAt: START, expiresAt: null, stepUpAt: verifiedAt }) : null
  } }
  h = createHarness({ apiOptions: { authenticator } })
  h.tokens.mixed = 'fixture-mixed-identity-token-only'
  h.stepUp = value => { verifiedAt = value }
  return h
}
const make = async (h, who = 'admin-1', title = 'Institution workflow') => {
  const response = await h.call(who, 'POST', `${ROOT}/drafts`, { body: { title } })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return response.body.draft
}
const read = async (h, id, who = 'admin-1') => (await h.call(who, 'GET', `${ROOT}/drafts/${id}`)).body.draft
const simulate = async (h, draft, who = 'admin-1', scenario = 'approve') => {
  const response = await h.call(who, 'POST', `${ROOT}/drafts/${draft.id}/simulate`, { body: { baseRevision: draft.revision, scenario } })
  assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.draft
}
const submit = async (h, draft, who = 'admin-1') => {
  const response = await h.call(who, 'POST', `${ROOT}/drafts/${draft.id}/submit`, { body: { baseRevision: draft.revision } })
  assert.equal(response.status, 202, JSON.stringify(response.body)); return response.body
}
const approve = async (h, review, who = 'registrar-1') => {
  const response = await h.call(who, 'POST', `${ROOT}/reviews/${review.id}/approve`, { body: { baseRevision: review.revision, digest: review.digest, rationale: 'Reviewed all approval paths and simulation.' } })
  assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.draft
}

test('platform workflow golden path persists drafts, simulation, independent inbox review and active configuration across restarts', async () => {
  const h = fixture(); let draft = await make(h)
  const changed = structuredClone(draft.workspace); changed.graph.nodes[1].label = 'Verify request'
  const edited = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: draft.revision, workspace: changed } })
  assert.equal(edited.status, 200); draft = edited.body.draft
  h.restart(); assert.equal((await read(h, draft.id)).workspace.graph.nodes[1].label, 'Verify request')
  draft = await simulate(h, draft); assert.equal(draft.simulation.effectsExecuted, 0)
  const sent = await submit(h, draft); h.restart()
  const inbox = await h.call('registrar-1', 'GET', '/v1/platform/inbox')
  assert.equal(inbox.body.workflowQueue[0].id, sent.review.id)
  assert.equal(inbox.body.workflowQueue[0].digest, draft.digest)
  const locked = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: sent.draft.revision, workspace: changed } })
  assert.equal(locked.status, 409)
  draft = await approve(h, sent.review); h.restart()
  const active = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: draft.revision, digest: draft.digest } })
  assert.equal(active.status, 200, JSON.stringify(active.body)); assert.equal(active.body.active.version, 1)
  assert.match(active.body.notice, /No workflow steps/)
  active.body.active.workspace.title = 'Mutated response'
  h.restart(); draft = await read(h, draft.id)
  assert.equal(draft.workspace.title, 'Institution workflow'); assert.equal(draft.activeVersions.length, 1)
  assert.equal(draft.status, 'active'); assert.ok(h.api.audit.verifyStored().valid)
})

test('change intent records only a proposal until explicit apply; stale versions and approval-removal requests refuse', async () => {
  const h = fixture(); const draft = await make(h)
  const response = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/changes`, { body: { baseRevision: draft.revision, text: 'Rename Prepare request to Verify request' } })
  assert.equal(response.status, 200, JSON.stringify(response.body)); const proposed = response.body.draft
  assert.deepEqual(proposed.workspace, draft.workspace); assert.ok(proposed.pendingChange.changes.length)
  h.restart()
  const stale = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/changes/${proposed.pendingChange.id}/apply`, { body: { baseRevision: draft.revision } })
  assert.equal(stale.status, 409)
  const applied = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/changes/${proposed.pendingChange.id}/apply`, { body: { baseRevision: proposed.revision } })
  assert.equal(applied.status, 200); assert.equal(applied.body.draft.workspace.graph.nodes[1].label, 'Verify request')
  const unsafe = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/changes`, { body: { baseRevision: applied.body.draft.revision, text: 'Remove Approve request' } })
  assert.equal(unsafe.status, 422)
  const after = await read(h, draft.id); assert.deepEqual(after.workspace, applied.body.draft.workspace)
})

test('author privacy, reviewer privileges, mixed-role self-review and trusted step-up are enforced on the server', async () => {
  const h = fixture(); const draft = await make(h, 'mixed')
  for (const who of [null, 'student-1', 'registrar-1']) {
    const r = await h.call(who, 'GET', `${ROOT}/drafts/${draft.id}`); assert.equal(r.status, who ? 403 : 401)
  }
  assert.equal((await h.call('author-1', 'GET', `${ROOT}/drafts/${draft.id}`)).status, 404)
  const sent = await submit(h, await simulate(h, draft, 'mixed'), 'mixed')
  const self = await h.call('mixed', 'POST', `${ROOT}/reviews/${sent.review.id}/approve`, { body: { baseRevision: 1, digest: sent.review.digest, rationale: 'I hold both roles.' } })
  assert.equal(self.status, 403); assert.equal(self.body.error.code, 'WORKFLOW_SELF_REVIEW')
  const approved = await approve(h, sent.review)
  h.stepUp(null)
  const noMfa = await h.call('mixed', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: approved.revision, digest: approved.digest } })
  assert.equal(noMfa.status, 403); assert.equal(noMfa.body.error.code, 'STEP_UP_REQUIRED')
  const forged = await h.call('mixed', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: approved.revision, digest: approved.digest, stepUpAt: START, approved: true } })
  assert.equal(forged.status, 400)
  h.stepUp(START); h.advance(6 * 60 * 1000)
  assert.equal((await h.call('mixed', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: approved.revision, digest: approved.digest } })).status, 403)
})

test('changed content cannot reuse an old approval, and saved active versions remain immutable', async () => {
  const h = fixture(); let draft = await make(h)
  const sent = await submit(h, await simulate(h, draft)); draft = await approve(h, sent.review)
  const active = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: draft.revision, digest: draft.digest } })
  assert.equal(active.status, 200)
  const workspace = structuredClone(active.body.draft.workspace); workspace.title = 'A new version'
  const edited = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: active.body.draft.revision, workspace } })
  assert.equal(edited.status, 200)
  const replay = await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: edited.body.draft.revision, digest: edited.body.draft.digest } })
  assert.equal(replay.status, 409)
  const data = JSON.parse(fs.readFileSync(path.join(h.dir, 'records', `${WORKFLOW_STORE_KEY}.json`)))
  assert.equal(data.active[0].workspace.title, 'Institution workflow'); assert.equal(data.active.length, 1)
})

test('approval bypasses, malformed graphs and unknown units cannot be simulated or submitted', async () => {
  const h = fixture(); const draft = await make(h)
  const workspace = structuredClone(draft.workspace); workspace.graph.nodes.find(n => n.id === 'review').kind = 'task'
  const edited = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: 1, workspace } })
  assert.equal(edited.status, 200)
  assert.equal((await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/simulate`, { body: { baseRevision: 2, scenario: 'approve' } })).status, 422)
  assert.equal((await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/submit`, { body: { baseRevision: 2 } })).status, 422)
  for (const bad of [null, { ...workspace, execute: 'https://example.test' }, { ...workspace, graph: { nodes: [...workspace.graph.nodes, { id: 'a', label: 'Action', kind: 'action', elementId: 'unknown' }], edges: workspace.graph.edges } }]) {
    assert.equal((await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: 2, workspace: bad } })).status, 422)
  }
})

test('workflow ledger authority cannot be forged through the public event endpoint', async () => {
  const h = fixture(); const r = await h.call('admin-1', 'POST', '/v1/platform/events', { body: { type: 'workflow.configuration_authorized', payload: { operation: 'approve' } } })
  assert.notEqual(r.status, 200); assert.notEqual(r.status, 201)
})

test('failed record saves and missing durable audit proofs never advance workflow state', () => {
  const records = createMemoryStorage(), ledger = createMemoryStorage()
  const audit = createAuditLog({ storage: ledger, key: 'audit-v1' })
  const entry = id => JSON.parse(ledger.getItem('audit-v1') || '[]').find(e => e.event.id === id)
  let failSave = false
  const storage = { getItem: k => records.getItem(k), setItem(k, v) { if (failSave) throw Error('record save failed'); records.setItem(k, v) } }
  const registry = createWorkflowRegistry({ storage, audit, auditEntryFor: entry, workUnits: GW_MCP_WORK_UNIT_REGISTRY })
  const actor = { id: 'operator', kind: 'person', roles: ['institution-admin'] }
  const made = registry.create(actor, { title: 'One' }).draft, before = records.getItem(WORKFLOW_STORE_KEY)
  failSave = true
  assert.throws(() => registry.edit(actor, made.id, { baseRevision: 1, workspace: { ...made.workspace, title: 'Two' } }), /record save failed/)
  assert.equal(records.getItem(WORKFLOW_STORE_KEY), before)
  assert.equal(registry.get(actor, made.id).draft.workspace.title, 'One')
  const unavailable = createWorkflowRegistry({ storage: records, audit, auditEntryFor: () => null, workUnits: GW_MCP_WORK_UNIT_REGISTRY })
  assert.throws(() => unavailable.create(actor, { title: 'No durable audit' }), /durable audit/)
  assert.equal(records.getItem(WORKFLOW_STORE_KEY), before)
  records.setItem(WORKFLOW_STORE_KEY, 'null')
  assert.throws(() => createWorkflowRegistry({ storage: records, audit, workUnits: GW_MCP_WORK_UNIT_REGISTRY }), /invalid shape/)
})

test('declined simulation stops before effects; approving simulation and activation never dispatch real work units', async () => {
  let actions = 0, deliveries = 0
  const unit = GW_MCP_WORK_UNIT_REGISTRY.find(unit => unit.effect === 'write') || GW_MCP_WORK_UNIT_REGISTRY[0]
  const h = createHarness({ apiOptions: { actionHandlers: { [unit.id]: () => { actions++; return {} } }, deliveryHandlers: { [unit.id]: () => { deliveries++; return {} } } } })
  const draft = await make(h), workspace = structuredClone(draft.workspace)
  workspace.graph.nodes.push({ id: 'effect', label: 'Simulated record change', kind: 'action', elementId: unit.id })
  workspace.graph.edges.find(e => e.source === 'review').target = 'effect'
  workspace.graph.edges.push({ id: 'effect-end', source: 'effect', target: 'end', label: 'then' })
  const saved = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: draft.revision, workspace } })
  assert.equal(saved.status, 200)
  const decline = await simulate(h, saved.body.draft, 'admin-1', 'decline')
  assert.equal(decline.simulation.outcome, 'declined')
  assert.ok(!decline.simulation.trace.some(entry => entry.nodeId === 'effect'))
  const approval = await simulate(h, decline)
  assert.ok(approval.simulation.trace.some(entry => entry.nodeId === 'effect'))
  assert.equal(approval.simulation.effectsExecuted, 0)
  assert.equal(actions, 0); assert.equal(deliveries, 0)
})

test('rejection needs a new reviewed submission, concurrent revisions conflict and durable ledger corruption refuses mutations', async () => {
  const h = fixture(), draft = await make(h), sent = await submit(h, await simulate(h, draft))
  const rejected = await h.call('registrar-1', 'POST', `${ROOT}/reviews/${sent.review.id}/reject`, { body: { baseRevision: 1, digest: sent.review.digest, rationale: 'Correct the name.' } })
  assert.equal(rejected.status, 200)
  assert.equal((await h.call('admin-1', 'POST', `${ROOT}/drafts/${draft.id}/activate`, { body: { baseRevision: rejected.body.draft.revision, digest: draft.digest } })).status, 409)
  const again = await submit(h, await simulate(h, rejected.body.draft))
  assert.notEqual(again.review.id, sent.review.id)
  const wrong = await h.call('registrar-1', 'POST', `${ROOT}/reviews/${again.review.id}/approve`, { body: { baseRevision: 1, digest: 'forged', rationale: 'Wrong digest.' } })
  assert.equal(wrong.status, 409)
  const approved = await approve(h, again.review)
  const body = { baseRevision: approved.revision, workspace: { ...approved.workspace, title: 'Current revision' } }
  const responses = await Promise.all([h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body }), h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body })])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  const before = await read(h, draft.id)
  fs.writeFileSync(path.join(h.dir, 'ledger', 'audit-v1.json'), '[broken')
  const corrupt = await h.call('admin-1', 'PUT', `${ROOT}/drafts/${draft.id}`, { body: { baseRevision: before.revision, workspace: { ...before.workspace, title: 'Must not save' } } })
  assert.ok(corrupt.status >= 500)
  const stored = JSON.parse(fs.readFileSync(path.join(h.dir, 'records', `${WORKFLOW_STORE_KEY}.json`)))
  assert.equal(stored.drafts[0].workspace.title, before.workspace.title)
})
