import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { AUDIT_GENESIS_HASH, canonicalJson, createAuditLog, createMemoryStorage, sha256Hex, verifyAuditChain } from './audit-log.js'

const event = (type, proposalId = 'proposal-1') => createEvent({
  type, actor: { kind: 'agent', id: 'advising-agent' }, causedBy: { intentId: 'intent-1', proposalId },
  policyVersions: [{ id: 'p', version: 1 }], at: '2026-10-17T12:00:00Z', payload: { note: 'x' },
})

test('sha256Hex matches the platform implementation, including multi-block and non-ASCII input', () => {
  for (const input of ['', 'abc', 'é≠😀', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000)]) {
    assert.equal(sha256Hex(input), createHash('sha256').update(input).digest('hex'), JSON.stringify(input.slice(0, 12)))
  }
})

test('canonical JSON ignores key order', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: [1, { z: 1, y: 2 }] } }), canonicalJson({ a: { c: [1, { y: 2, z: 1 }], d: 2 }, b: 1 }))
})

test('entries chain from genesis and verify', () => {
  const log = createAuditLog({ storage: createMemoryStorage() })
  const first = log.append({ event: event('proposal.drafted'), decision: { outcome: 'allow' } })
  const second = log.append({ event: event('proposal.approved') })
  assert.equal(first.prevHash, AUDIT_GENESIS_HASH)
  assert.equal(second.prevHash, first.hash)
  assert.equal(log.verify().valid, true)
  assert.equal(log.head(), second.hash)
})

test('tampering, deletion, and reordering are detected', () => {
  const log = createAuditLog({ storage: createMemoryStorage() })
  for (const type of ['proposal.drafted', 'proposal.approved', 'proposal.executed']) log.append({ event: event(type) })
  const entries = log.entries()

  const edited = structuredClone(entries)
  edited[1].event.actor.id = 'someone-else'
  assert.equal(verifyAuditChain(edited).firstBreak.seq, 2)

  assert.equal(verifyAuditChain([entries[0], entries[2]]).valid, false)
  assert.equal(verifyAuditChain([entries[1], entries[0], entries[2]]).valid, false)
  // dropping the newest entry leaves a shorter but internally valid chain; head() exposes that
  assert.equal(verifyAuditChain(entries.slice(0, 2)).valid, true)
})

test('the log persists across instances and is not capped like the UI trace', () => {
  const storage = createMemoryStorage()
  const log = createAuditLog({ storage })
  for (let i = 0; i < 150; i += 1) log.append({ event: event('proposal.drafted', `proposal-${i}`) })
  const reopened = createAuditLog({ storage })
  assert.equal(reopened.entries().length, 150)
  assert.equal(reopened.verify().valid, true)
  assert.equal(reopened.query({ proposalId: 'proposal-7' }).length, 1)
})

test('a malformed event is rejected and nothing is written', () => {
  const log = createAuditLog({ storage: createMemoryStorage() })
  assert.throws(() => log.append({ event: { type: 'nope' } }), /Audit entry rejected/)
  assert.equal(log.entries().length, 0)
})

test('returned entries are copies, so callers cannot rewrite history in place', () => {
  const log = createAuditLog({ storage: createMemoryStorage() })
  log.append({ event: event('proposal.drafted') })
  log.entries()[0].event.type = 'forged.type'
  assert.equal(log.verify().valid, true)
})

test('append returns deeply immutable event and decision data without freezing caller-owned inputs', () => {
  const storage = createMemoryStorage()
  const log = createAuditLog({ storage })
  const input = { ...event('proposal.drafted'), payload: { nested: { note: 'original' }, rows: [{ id: 'row-1' }] } }
  const decision = { outcome: 'allow', reasons: [{ policy: { id: 'policy-1' } }] }
  const first = log.append({ event: input, decision })
  const original = log.entries()
  const attempts = [
    () => { first.event.actor.id = 'forged' },
    () => { first.event.causedBy.proposalId = 'forged' },
    () => { first.event.policyVersions[0].version = 99 },
    () => { first.event.payload.nested.note = 'forged' },
    () => { first.event.payload.rows[0].id = 'forged' },
    () => { first.event.payload.rows.push({ id: 'forged' }) },
    () => { first.decision.reasons[0].policy.id = 'forged' },
    () => { first.decision.reasons.length = 0 },
  ]
  for (const mutate of attempts) assert.throws(mutate, TypeError)
  input.payload.nested.note = 'caller edit'
  decision.reasons[0].policy.id = 'caller edit'
  assert.deepEqual(log.entries(), original)
  log.append({ event: event('proposal.approved') })
  assert.equal(log.verify().valid, true)
  assert.equal(log.verifyStored().valid, true)
  const reopened = createAuditLog({ storage })
  assert.equal(reopened.verify().valid, true)
  assert.deepEqual(reopened.entries()[0], original[0])
})

test('malformed stored records identify the first bad position and preserve the verified prefix', () => {
  const storage = createMemoryStorage()
  const key = 'audit-regression'
  const log = createAuditLog({ storage, key })
  const first = log.append({ event: event('proposal.drafted') })
  const second = log.append({ event: event('proposal.approved') })
  const malformed = [null, false, 7, 'entry', [], {}, { ...second, seq: null }, { ...second, hash: {} }, { ...second, prevHash: 1 }, { ...second, event: null }, { ...second, event: [] }, { ...second, mac: {} }, { ...second, decision: undefined }, { ...second, event: { ...second.event, entityRefs: {} } }]
  for (const bad of malformed) {
    storage.setItem(key, JSON.stringify([first, bad]))
    const check = log.verifyStored()
    assert.equal(check.valid, false, JSON.stringify(bad))
    assert.equal(check.entries, 2)
    assert.equal(check.firstBreak.seq, 2)
    assert.match(check.firstBreak.reason, /entry|sequence|hash|event/)
    assert.equal(check.head, first.hash)
    assert.equal(createAuditLog({ storage, key }).verify().valid, false)
  }
})

test('malformed event envelopes fail verification even if their hash was recomputed', () => {
  const log = createAuditLog({ storage: createMemoryStorage() })
  const good = log.append({ event: event('proposal.drafted') })
  for (const badEvent of [null, 1, [], {}, { ...good.event, entityRefs: {} }, { ...good.event, actor: null }]) {
    const body = { seq: 1, event: badEvent, decision: null, prevHash: AUDIT_GENESIS_HASH }
    const check = verifyAuditChain([{ ...body, hash: sha256Hex(canonicalJson(body)) }])
    assert.equal(check.valid, false)
    assert.equal(check.firstBreak.seq, 1)
    assert.match(check.firstBreak.reason, /event/)
  }
})

test('stored non-lists and unreadable JSON are reportable rather than valid empty ledgers', () => {
  const storage = createMemoryStorage(); const key = 'audit-regression'
  const log = createAuditLog({ storage, key })
  for (const raw of ['null', '7', 'false', '"text"', '{}', '{broken']) {
    storage.setItem(key, raw)
    const check = log.verifyStored()
    assert.equal(check.valid, false)
    assert.equal(check.firstBreak.seq, null)
    assert.match(check.firstBreak.reason, /cannot be read/)
  }
})


test('direct verification reports non-list ledgers with the same result shape', () => {
  for (const value of [null, false, 7, 'entry', {}]) {
    assert.deepEqual(verifyAuditChain(value), {
      valid: false, entries: 0, head: AUDIT_GENESIS_HASH,
      firstBreak: { seq: null, reason: 'the ledger must be a list' },
      signatures: { checked: false, signed: 0 },
    })
  }
})
