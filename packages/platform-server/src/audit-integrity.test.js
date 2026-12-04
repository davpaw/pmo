import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAuditLog, verifyAuditChain } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'
import { createAuditSigner } from './audit-signer.js'
import { createFileStorage } from './file-storage.js'
import { createHarness } from './test-harness.js'

const KEY = 'k'.repeat(40)
const OTHER_KEY = 'z'.repeat(40)
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'highered-audit-'))
const event = (n) => createEvent({ type: 'test.happened', entityRefs: [], actor: { kind: 'person', id: 'p' }, at: '2026-10-19T12:00:00.000Z', payload: { n } })
const ledgerFile = (dir) => path.join(dir, 'ledger', 'audit-v1.json')

test('the signing key must be long enough to be a key', () => {
  assert.throws(() => createAuditSigner('short'), RangeError)
  assert.throws(() => createAuditSigner(undefined), RangeError)
  const signer = createAuditSigner(KEY)
  const mac = signer.sign('abc')
  assert.equal(signer.verify('abc', mac), true)
  assert.equal(signer.verify('abd', mac), false)
  assert.equal(signer.verify('abc', 'not-hex'), false)
  assert.equal(createAuditSigner(OTHER_KEY).verify('abc', mac), false)
})

test('signed entries verify with the key; a rewrite without the key does not', () => {
  const signer = createAuditSigner(KEY)
  const log = createAuditLog({ signer })
  for (const n of [1, 2, 3]) log.append({ event: event(n) })
  assert.equal(log.verify().valid, true)
  assert.deepEqual(log.verify().signatures, { checked: true, signed: 3 })

  // Someone with disk access rewrites entry 2 and recomputes the hashes after it, but cannot sign.
  const real = log.entries()
  const forged = createAuditLog()
  for (const [index, entry] of real.entries()) forged.append({ event: index === 1 ? event(99) : entry.event })
  const rewritten = [real[0], ...forged.entries().slice(1)]
  assert.equal(verifyAuditChain(rewritten).valid, true, 'the hash chain alone cannot tell')
  const check = verifyAuditChain(rewritten, { signer })
  assert.equal(check.valid, false)
  assert.equal(check.firstBreak.seq, 2)

  // Keeping the old signatures on the rewritten entries fails too.
  const resigned = rewritten.map((entry, index) => (index ? { ...entry, mac: real[index].mac } : entry))
  assert.match(verifyAuditChain(resigned, { signer }).firstBreak.reason, /signature/)
})

test('an unsigned entry after a signed one is a break, and older unsigned history is still accepted', () => {
  const signer = createAuditSigner(KEY)
  const legacy = createAuditLog()
  legacy.append({ event: event(1) })
  assert.equal(verifyAuditChain(legacy.entries(), { signer }).valid, true)

  const signed = createAuditLog({ signer })
  signed.append({ event: event(1) })
  signed.append({ event: event(2) })
  const [first, second] = signed.entries()
  const { mac, ...bare } = second
  assert.ok(mac)
  const check = verifyAuditChain([first, bare], { signer })
  assert.equal(check.valid, false)
  assert.match(check.firstBreak.reason, /not signed/)
})

test('a signature made with another key is a break', () => {
  const log = createAuditLog({ signer: createAuditSigner(OTHER_KEY) })
  log.append({ event: event(1) })
  const check = verifyAuditChain(log.entries(), { signer: createAuditSigner(KEY) })
  assert.equal(check.valid, false)
  assert.match(check.firstBreak.reason, /signature/)
})

test('without a key the chain is still checked and signatures are reported as unchecked', () => {
  const log = createAuditLog({ signer: createAuditSigner(KEY) })
  log.append({ event: event(1) })
  assert.deepEqual(verifyAuditChain(log.entries()).signatures, { checked: false, signed: 0 })
  assert.equal(verifyAuditChain(log.entries()).valid, true)
})

test('the verify route reads the disk: a ledger rewritten after start is reported', async () => {
  const h = createHarness({ apiOptions: { auditSigner: createAuditSigner(KEY) } })
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })
  const before = await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')
  assert.equal(before.body.valid, true)
  assert.ok(before.body.signatures.signed > 0)

  // Edit the stored ledger in place, then fix up its own hashes so only the key can tell.
  const file = ledgerFile(h.dir)
  const entries = JSON.parse(fs.readFileSync(file, 'utf8'))
  entries[0].event.payload = { ...entries[0].event.payload, tampered: true }
  fs.writeFileSync(file, JSON.stringify(entries))
  const after = await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')
  assert.equal(after.body.valid, false)
  assert.equal(after.body.firstBreak.seq, 1)

  // Re-chaining the forged history without the key is caught at the signature.
  const rebuilt = createAuditLog()
  for (const item of entries) rebuilt.append({ event: item.event, decision: item.decision })
  fs.writeFileSync(file, JSON.stringify(rebuilt.entries().map((entry) => ({ ...entry, mac: 'a'.repeat(64) }))))
  const forged = await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')
  assert.equal(forged.body.valid, false)
  assert.match(forged.body.firstBreak.reason, /signature/)
})

test('an unreadable stored ledger is a break, not an empty one', async () => {
  const h = createHarness()
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['records-release'] } })
  fs.writeFileSync(ledgerFile(h.dir), '{not json')
  const check = await h.call('auditor-1', 'GET', '/v1/platform/audit/verify')
  assert.equal(check.body.valid, false)
  assert.match(check.body.firstBreak.reason, /cannot be read/)
})

test('two writers on one directory cannot fork the chain', () => {
  const dir = tempDir()
  const signer = createAuditSigner(KEY)
  const first = createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1', signer })
  const second = createAuditLog({ storage: createFileStorage({ dir }), key: 'audit-v1', signer })
  for (let n = 0; n < 6; n += 1) (n % 2 ? second : first).append({ event: event(n) })
  const stored = JSON.parse(fs.readFileSync(path.join(dir, 'audit-v1.json'), 'utf8'))
  assert.equal(stored.length, 6)
  assert.equal(verifyAuditChain(stored, { signer }).valid, true)
  assert.deepEqual(fs.readdirSync(dir), ['audit-v1.json'], 'no lock or temp file is left behind')
})

test('the lock excludes another process, waits for it, and breaks only a stale one', () => {
  const dir = tempDir()
  const storage = createFileStorage({ dir, lockWaitMs: 60, lockStaleMs: 10_000 })
  const lock = path.join(dir, 'audit-v1.json.lock')
  fs.writeFileSync(lock, '99999')
  assert.throws(() => storage.withLock('audit-v1', () => 'ran'), /Timed out waiting/)
  assert.equal(fs.existsSync(lock), true, 'a live lock is not taken from its owner')

  const old = new Date(Date.now() - 60_000)
  fs.utimesSync(lock, old, old)
  assert.equal(storage.withLock('audit-v1', () => 'ran'), 'ran')
  assert.equal(fs.existsSync(lock), false)

  // Asking again from inside the critical section is the same holder, not a deadlock; the lock is released on error.
  assert.equal(storage.withLock('audit-v1', () => storage.withLock('audit-v1', () => 'inner')), 'inner')
  assert.throws(() => storage.withLock('audit-v1', () => { throw new Error('boom') }), /boom/)
  assert.equal(fs.existsSync(lock), false)
  assert.throws(() => storage.withLock('../x', () => 1), RangeError)
})

test('what left the building is in the ledger, and what was said is not', async () => {
  const { createModelGateway, resolveModelConfig } = await import('@highered/model-gateway')
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  const config = resolveModelConfig({
    HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-test-key-1111', HIGHERED_AI_PRIMARY_MODEL: 'text-a',
    HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://test/primary',
  })
  const gateway = createModelGateway({
    config,
    fetch: async () => json({ choices: [{ message: { content: JSON.stringify({ workUnitId: 'highered.academics.academic-plan', confidence: 0.9, clarify: null }) } }] }),
  })
  const h = createHarness({ apiOptions: { modelGateway: gateway } })
  const said = 'a secret sentence about my plan'

  // No consent: the built-in rules read it and nothing is sent.
  await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: said } })
  // With consent: the model is called with the text.
  await h.call('student-1', 'PUT', '/v1/platform/consent', { body: { scopes: ['ai-context:guidance'] } })
  await h.call('student-1', 'POST', '/v1/platform/ai/route', { body: { text: said } })

  const routed = h.api.audit.query({ type: 'platform.ai_routed' })
  assert.equal(routed.length, 2)
  assert.deepEqual(routed[0].event.payload.egress, { sent: [], consentScopes: [] })
  assert.deepEqual(routed[1].event.payload.egress, { sent: ['text'], consentScopes: ['ai-context:guidance'] })
  assert.equal(JSON.stringify(h.api.audit.entries()).includes(said), false)
})
