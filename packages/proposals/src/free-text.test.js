import test from 'node:test'
import assert from 'node:assert/strict'
import { createAuditLog, createMemoryStorage } from '@highered/demo-state'
import { createPolicy } from '../../../src/contracts/policy.js'
import { createIntent } from '../../../src/contracts/intent.js'
import { createFreeTextStore, REDACTED } from './free-text.js'
import { createProposalService, ProposalError } from './proposal-service.js'

const PLAN = 'highered.academics.academic-plan'
const raise = createPolicy({ id: 'raise', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-10-01', explanation: 'Test policy.', appliesTo: { moduleIds: ['academics'] } })
const advisor = { kind: 'person', id: 'adv-1', role: 'advisor', roles: ['advisor'] }
const operator = { authenticated: true, subjectId: 'adv-1', roles: ['advisor'], scopes: ['highered:*'], stepUpVerified: true }
const SECRET = 'Student disclosed a panic disorder and asked to drop two courses.'

const countingStore = (changes = []) => createFreeTextStore({ onChange: () => changes.push(1) })

test('keeping text returns a reference and a salted hash, never the text', () => {
  const store = countingStore()
  const first = store.keep(SECRET, { kind: 'rationale', owner: { type: 'proposal', id: 'p-1' } })
  const second = store.keep(SECRET, { kind: 'rationale' })
  assert.match(first.ref, /^ft-/)
  assert.match(first.hash, /^[0-9a-f]{64}$/)
  assert.notEqual(first.hash, second.hash, 'the same sentence hashes differently each time, so a ledger hash cannot be matched by guessing')
  assert.equal(JSON.stringify(first).includes('panic'), false)
  assert.equal(store.read(first.ref), SECRET)
  assert.deepEqual(store.describe(first.ref).owner, { type: 'proposal', id: 'p-1' })
  assert.equal(store.verify(first.ref, first.hash).status, 'verified')
  assert.equal(store.verify(first.ref, 'f'.repeat(64)).status, 'mismatch')
  assert.equal(store.verify('ft-unknown').status, 'missing')
  assert.throws(() => store.keep('x', { kind: 'gossip' }), { code: 'KIND_UNKNOWN' })
})

test('redaction deletes the text and salt, leaves a tombstone, and is idempotent', () => {
  const changes = []
  const store = countingStore(changes)
  const { ref } = store.keep(SECRET, { kind: 'message' })
  assert.throws(() => store.redact(ref, { actor: { id: 'admin-1' }, reason: 'because' }), { code: 'REASON_INVALID' })
  assert.throws(() => store.redact(ref, { reason: 'erasure' }), { code: 'ACTOR_REQUIRED' })
  assert.throws(() => store.redact('ft-none', { actor: { id: 'admin-1' }, reason: 'erasure' }), { code: 'FREE_TEXT_NOT_FOUND' })
  const tombstone = store.redact(ref, { actor: { id: 'admin-1' }, reason: 'erasure' })
  assert.equal(tombstone.status, 'redacted')
  assert.equal(tombstone.redaction.by, 'admin-1')
  assert.equal(store.read(ref), REDACTED)
  assert.equal(store.verify(ref).status, 'redacted')
  const saved = JSON.stringify(store.snapshot())
  assert.equal(saved.includes('panic'), false)
  assert.equal(store.snapshot()[0].salt, '')
  const before = changes.length
  store.redact(ref, { actor: { id: 'admin-2' }, reason: 'legal' })
  assert.equal(changes.length, before, 'a second redaction changes nothing')
  assert.equal(store.describe(ref).redaction.by, 'admin-1')
})

test('snapshot and restore round-trip, and a bad snapshot is refused', () => {
  const store = countingStore()
  const { ref, hash } = store.keep(SECRET, { kind: 'outcome' })
  const copy = countingStore()
  copy.restore(JSON.parse(JSON.stringify(store.snapshot())))
  assert.equal(copy.read(ref), SECRET)
  assert.equal(copy.verify(ref, hash).status, 'verified')
  assert.throws(() => copy.restore({}), { code: 'SNAPSHOT_INVALID' })
  assert.throws(() => copy.restore([{ ref: 'a', kind: 'nope' }]), { code: 'SNAPSHOT_INVALID' })
})

const setup = () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const freeText = createFreeTextStore()
  const service = createProposalService({ policies: [raise], audit, freeText, now: () => '2026-10-17T12:00:00.000Z' })
  const draft = () => service.draft({
    intent: createIntent({ subject: { id: 'stu-1', roles: ['student'] }, goal: 'Switch to CS' }),
    agentId: 'advising-agent', steps: [{ workUnitId: PLAN, payload: {} }], rationale: 'Move onto the CS plan.',
  })
  return { audit, freeText, service, draft }
}

const toApproval = ({ service, draft }) => {
  const { id } = draft()
  service.checkPolicy(id)
  service.submitForApproval(id)
  return id
}

const ledgerText = (audit) => JSON.stringify(audit.entries().map((entry) => entry.event.payload))

test('with a store, every proposal event carries references and hashes, not text', async () => {
  const world = setup()
  const { service, audit, freeText } = world
  const id = toApproval(world)
  service.approve(id, { actor: advisor, rationale: SECRET })
  await assert.rejects(service.execute(id, { actor: advisor, session: operator, executor: () => { throw Object.assign(new Error(`failed for ${SECRET}`), { code: 'REGISTRAR_DOWN' }) } }))
  await service.execute(id, { actor: advisor, session: operator, executor: () => ({ ok: true }) })
  service.observe(id, { outcome: { note: SECRET } })
  await service.rollback(id, { actor: advisor, rationale: SECRET })

  assert.equal(ledgerText(audit).includes('panic'), false)
  const recorded = audit.query({ type: 'proposal.approval_recorded' })[0].event.payload
  assert.deepEqual(Object.keys(recorded).sort(), ['rationaleHash', 'rationaleRef', 'status'])
  assert.equal(freeText.read(recorded.rationaleRef), SECRET)
  assert.equal(freeText.verify(recorded.rationaleRef, recorded.rationaleHash).status, 'verified')
  const failed = audit.query({ type: 'proposal.execution_failed' })[0].event.payload
  assert.equal(failed.errorCode, 'REGISTRAR_DOWN')
  assert.equal(freeText.read(failed.messageRef).includes('panic'), true)
  const observed = audit.query({ type: 'proposal.observed' })[0].event.payload
  assert.equal(JSON.parse(freeText.read(observed.outcomeRef)).note, SECRET)
  assert.ok(audit.query({ type: 'proposal.rolled_back' })[0].event.payload.rationaleRef)
  assert.equal(audit.verify().valid, true)
  assert.equal(service.get(id).approvals[0].rationale, SECRET, 'the proposal record still shows the approver rationale to those allowed to read it')
})

test('a rejection and a revision keep their rationale outside the ledger too', () => {
  const world = setup()
  const { service, audit, freeText } = world
  const revisable = toApproval(world)
  service.revise(revisable, { actor: advisor, rationale: SECRET, steps: [{ workUnitId: PLAN, payload: { program: 'CS' } }] })
  const rejected = toApproval(world)
  service.reject(rejected, { actor: advisor, rationale: SECRET })
  assert.equal(ledgerText(audit).includes('panic'), false)
  const revised = audit.query({ type: 'proposal.revised' })[0].event.payload
  assert.equal(freeText.read(revised.rationaleRef), SECRET)
  assert.equal(service.get(revisable).versions.at(-1).rationaleRef, revised.rationaleRef)
  assert.ok(audit.query({ type: 'proposal.rejected' })[0].event.payload.rationaleRef)
})

test('redacting blanks the text everywhere it is held and the chain still verifies', async () => {
  const world = setup()
  const { service, audit, freeText } = world
  const id = toApproval(world)
  service.approve(id, { actor: advisor, rationale: SECRET })
  await service.execute(id, { actor: advisor, session: operator, executor: () => ({}) })
  service.observe(id, { outcome: { note: SECRET } })
  const before = JSON.stringify(audit.entries())
  const approvalRef = audit.query({ type: 'proposal.approval_recorded' })[0].event.payload.rationaleRef
  const outcomeRef = audit.query({ type: 'proposal.observed' })[0].event.payload.outcomeRef

  const tombstone = service.redactText(approvalRef, { actor: { id: 'admin-1' }, reason: 'amendment' })
  service.redactText(outcomeRef, { actor: { id: 'admin-1' }, reason: 'erasure' })
  assert.equal(tombstone.status, 'redacted')
  assert.equal(JSON.stringify(audit.entries()), before, 'the ledger is untouched')
  assert.equal(audit.verify().valid, true)
  const record = service.get(id)
  assert.equal(record.approvals[0].rationale, REDACTED)
  assert.deepEqual(record.observation.outcome, {})
  assert.equal(JSON.stringify(record).includes('panic'), false)
  assert.equal(JSON.stringify(freeText.snapshot()).includes('panic'), false)
  assert.throws(() => service.redactText('ft-none', { actor: { id: 'admin-1' }, reason: 'erasure' }), (error) => error instanceof ProposalError && error.code === 'FREE_TEXT_NOT_FOUND')
})

test('without a store the ledger keeps the text, as in the local-only demo, and redaction is unavailable', () => {
  const audit = createAuditLog({ storage: createMemoryStorage() })
  const service = createProposalService({ policies: [raise], audit, now: () => '2026-10-17T12:00:00.000Z' })
  const { id } = service.draft({
    intent: createIntent({ subject: { id: 'stu-1', roles: ['student'] }, goal: 'Switch to CS' }),
    agentId: 'advising-agent', steps: [{ workUnitId: PLAN, payload: {} }], rationale: 'Move onto the CS plan.',
  })
  service.checkPolicy(id)
  service.submitForApproval(id)
  service.approve(id, { actor: advisor, rationale: 'Plan is feasible.' })
  assert.equal(audit.query({ type: 'proposal.approval_recorded' })[0].event.payload.rationale, 'Plan is feasible.')
  assert.throws(() => service.redactText('ft-1', { actor: { id: 'a' }, reason: 'erasure' }), { code: 'FREE_TEXT_UNAVAILABLE' })
})
