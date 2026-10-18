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
