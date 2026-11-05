import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAuditLog, verifyAuditChain } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'
import { createAuditSigner } from './audit-signer.js'
import {
  CHECKPOINT_RECOVERY, LedgerCheckpointError, createAuditCheckpoint, createFileCheckpointSink, createMemoryCheckpointSink,
} from './audit-checkpoint.js'
import { createHarness } from './test-harness.js'

const KEY = 'k'.repeat(40)
const OTHER_KEY = 'z'.repeat(40)
const event = (n) => createEvent({ type: 'test.happened', entityRefs: [], actor: { kind: 'person', id: 'p' }, at: '2026-10-19T12:00:00.000Z', payload: { n } })
const ledgerFile = (dir) => path.join(dir, 'ledger', 'audit-v1.json')
const readLedger = (dir) => JSON.parse(fs.readFileSync(ledgerFile(dir), 'utf8'))
const writeLedger = (dir, entries) => fs.writeFileSync(ledgerFile(dir), JSON.stringify(entries))
const verify = (h) => h.call('auditor-1', 'GET', '/v1/platform/audit/verify').then((response) => response.body)

const start = ({ signed = true } = {}) => {
  const signer = signed ? createAuditSigner(KEY) : null
  const sink = createMemoryCheckpointSink()
  const checkpoint = createAuditCheckpoint({ sink, signer })
  const apiOptions = { auditSigner: signer, auditCheckpoint: checkpoint }
  const h = createHarness({ apiOptions })
  return { h, signer, sink, checkpoint, apiOptions }
}
const append = (h, count, from = 1) => { for (let n = from; n < from + count; n += 1) h.api.audit.append({ event: event(n) }) }

test('every entry is checkpointed as it is written, and the report says so', async () => {
  const { h, sink } = start()
  append(h, 3)
  const lines = sink.read().trim().split('\n').map((line) => JSON.parse(line))
  const ledger = readLedger(h.dir)
  assert.equal(lines.at(-1).seq, ledger.length)
  assert.equal(lines.at(-1).head, ledger.at(-1).hash)
  assert.match(lines.at(-1).mac, /^[0-9a-f]{64}$/)

  const report = await verify(h)
  assert.equal(report.valid, true)
  assert.equal(report.checkpoint.configured, true)
  assert.equal(report.checkpoint.ok, true)
  assert.equal(report.checkpoint.latest.seq, ledger.length)
  assert.equal(report.checkpoint.uncheckpointed, 0)
})

test('removing the newest entries leaves a valid chain, but verification and the next start fail', async () => {
  const { h } = start()
  append(h, 5)
  const entries = readLedger(h.dir)
  writeLedger(h.dir, entries.slice(0, -2))
  assert.equal(verifyAuditChain(readLedger(h.dir), { signer: createAuditSigner(KEY) }).valid, true, 'the chain alone cannot tell')

  const report = await verify(h)
  assert.equal(report.valid, false)
  assert.equal(report.firstBreak.seq, entries.length - 1, 'the first checkpoint that lies beyond the shortened ledger')
  assert.match(report.firstBreak.reason, /removed or an older copy was restored/)
  assert.equal(report.firstBreak.recovery, CHECKPOINT_RECOVERY)

  assert.throws(() => h.restart(), (error) => error instanceof LedgerCheckpointError
    && error.code === 'LEDGER_CHECKPOINT'
    && /Restore the audit ledger from a backup/.test(error.message)
    && /moves the checkpoint file aside/.test(error.message))
})

test('putting an older copy of the ledger back is detected', async () => {
  const { h } = start()
  append(h, 3)
  const older = fs.readFileSync(ledgerFile(h.dir), 'utf8')
  append(h, 3, 10)
  fs.writeFileSync(ledgerFile(h.dir), older)
  const report = await verify(h)
  assert.equal(report.valid, false)
  assert.match(report.firstBreak.reason, /older copy/)
  assert.throws(() => h.restart(), LedgerCheckpointError)
})

test('a different history that is itself valid is not the history the checkpoint recorded', async () => {
  const { h } = start()
  append(h, 4)
  const forged = createAuditLog({ signer: createAuditSigner(KEY) })
  for (const item of readLedger(h.dir).slice(0, 4)) forged.append({ event: event(item.seq + 100) })
  writeLedger(h.dir, forged.entries())
  const report = await verify(h)
  assert.equal(report.valid, false)
  assert.match(report.firstBreak.reason, /is not the entry the checkpoint recorded/)
  assert.throws(() => h.restart(), LedgerCheckpointError)
})

test('a healthy ledger restarts, and a ledger ahead of its last checkpoint is accepted and caught up', async () => {
  const { h, sink, checkpoint } = start()
  append(h, 3)
  const before = sink.read().trim().split('\n').length

  // The process stopped between writing an entry and its checkpoint.
  h.api.audit.verify()
  const stray = createAuditLog({ storage: { getItem: (key) => (key === 'audit-v1' ? fs.readFileSync(ledgerFile(h.dir), 'utf8') : null), setItem: (key, value) => fs.writeFileSync(ledgerFile(h.dir), value) }, key: 'audit-v1', signer: createAuditSigner(KEY) })
  stray.append({ event: event(50) })
  const behind = checkpoint.check(readLedger(h.dir))
  assert.equal(behind.ok, true)
  assert.equal(behind.uncheckpointed, 1)

  const restarted = h.restart()
  assert.ok(restarted)
  const report = await verify(h)
  assert.equal(report.valid, true)
  assert.equal(report.checkpoint.uncheckpointed, 0, 'the start-up check writes a checkpoint for the newest entry')
  assert.ok(sink.read().trim().split('\n').length > before)
})

test('a new checkpoint location with an existing ledger is anchored at start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-anchor-'))
  const first = createHarness({ dir })
  first.api.audit.append({ event: event(1) })
  first.api.audit.append({ event: event(2) })
  const sink = createMemoryCheckpointSink()
  const checkpoint = createAuditCheckpoint({ sink })
  const h = createHarness({ dir, apiOptions: { auditCheckpoint: checkpoint } })
  const lines = sink.read().trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(lines.length, 1)
  assert.equal(lines[0].seq, readLedger(h.dir).length)
  assert.equal((await verify(h)).checkpoint.ok, true)
})

test('earlier entries that were never signed are listed in the report', async () => {
  const apiOptions = {}
  const h = createHarness({ apiOptions })
  const seeded = h.api.audit.entries().length
  append(h, 3)
  const legacy = seeded + 3
  assert.equal((await verify(h)).unsigned.count, legacy)

  apiOptions.auditSigner = createAuditSigner(KEY)
  h.restart()
  append(h, 2, 10)
  const report = await verify(h)
  assert.equal(report.valid, true)
  assert.equal(report.signatures.checked, true)
  assert.equal(report.signatures.signed, report.entries - legacy)
  assert.deepEqual(report.unsigned, { count: legacy, throughSeq: legacy })
})

test('a fully signed ledger reports no unsigned entries', async () => {
  const { h } = start()
  append(h, 2)
  const report = await verify(h)
  assert.deepEqual(report.unsigned, { count: 0, throughSeq: null })
})

test('a checkpoint written without the key is a break', () => {
  const sink = createMemoryCheckpointSink()
  const log = createAuditLog({ signer: createAuditSigner(KEY) })
  log.append({ event: event(1) })
  log.append({ event: event(2) })
  const signed = createAuditCheckpoint({ sink, signer: createAuditSigner(KEY) })
  signed.record(log.entries()[0])
  createAuditCheckpoint({ sink, signer: createAuditSigner(OTHER_KEY) }).record(log.entries()[1])
  const verdict = signed.check(log.entries())
  assert.equal(verdict.ok, false)
  assert.equal(verdict.problem.seq, 2)
  assert.match(verdict.problem.reason, /signature that does not match/)

  const bare = createMemoryCheckpointSink()
  createAuditCheckpoint({ sink: bare, signer: createAuditSigner(KEY) }).record(log.entries()[0])
  createAuditCheckpoint({ sink: bare }).record(log.entries()[1])
  assert.match(createAuditCheckpoint({ sink: bare, signer: createAuditSigner(KEY) }).check(log.entries()).problem.reason, /not signed but follows signed/)
})

test('earlier unsigned checkpoints are accepted before the key is introduced', () => {
  const sink = createMemoryCheckpointSink()
  const log = createAuditLog()
  log.append({ event: event(1) })
  createAuditCheckpoint({ sink }).record(log.entries()[0])
  assert.equal(createAuditCheckpoint({ sink, signer: createAuditSigner(KEY) }).check(log.entries()).ok, true)
})

test('checkpoint records that go backwards, contradict each other or cannot be read are breaks', () => {
  const log = createAuditLog()
  for (const n of [1, 2, 3]) log.append({ event: event(n) })
  const [one, two, three] = log.entries()
  const run = (lines) => {
    const sink = createMemoryCheckpointSink()
    for (const line of lines) sink.append(line)
    return createAuditCheckpoint({ sink }).check(log.entries())
  }
  const line = (seq, head, extra = {}) => `${JSON.stringify({ v: 1, seq, head, at: '2026-10-19T12:00:00.000Z', ...extra })}\n`

  assert.equal(run([line(1, one.hash), line(3, three.hash)]).ok, true)
  assert.match(run([line(3, three.hash), line(2, two.hash)]).problem.reason, /go backwards/)
  assert.match(run([line(2, two.hash), line(2, one.hash)]).problem.reason, /two different checkpoints/)
  assert.match(run(['not json\n']).problem.reason, /record 1 cannot be read/)
  assert.match(run([line(1, one.hash), `${line(2, two.hash)}{"v":1,"seq":3`]).problem.reason, /record 3 cannot be read/)
  assert.match(run([line(1, 'zz')]).problem.reason, /record 1 cannot be read/)
  const unreadable = createAuditCheckpoint({ sink: { read() { throw new Error('gone') }, append() {} } }).check(log.entries())
  assert.equal(unreadable.ok, false)
  assert.match(unreadable.problem.reason, /cannot be read/)
})

test('the file sink only appends, keeps its file private, and starts empty', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-sink-'))
  const file = path.join(dir, 'anchors', 'audit-checkpoints.jsonl')
  const sink = createFileCheckpointSink({ file })
  assert.equal(sink.read(), '')
  const log = createAuditLog({ signer: createAuditSigner(KEY) })
  const checkpoint = createAuditCheckpoint({ sink, signer: createAuditSigner(KEY) })
  log.append({ event: event(1) })
  checkpoint.record(log.entries()[0])
  log.append({ event: event(2) })
  checkpoint.record(log.entries()[1])
  assert.equal(sink.read().trim().split('\n').length, 2)
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.equal(checkpoint.check(log.entries()).ok, true)
  assert.throws(() => createFileCheckpointSink({}), TypeError)
  assert.throws(() => createAuditCheckpoint({ sink: {} }), TypeError)
})

test('a failing checkpoint write does not stop the action; it is reported and the next entry catches up', async () => {
  const sink = createMemoryCheckpointSink()
  let broken = false
  const failing = { read: sink.read, append(line) { if (broken) throw new Error('disk full'); sink.append(line) } }
  const errors = []
  const checkpoint = createAuditCheckpoint({ sink: failing, signer: createAuditSigner(KEY) })
  const h = createHarness({ apiOptions: { auditSigner: createAuditSigner(KEY), auditCheckpoint: checkpoint, onError: (error) => errors.push(error.message) } })
  append(h, 1)
  broken = true
  append(h, 1, 5)
  broken = false
  const report = await verify(h)
  assert.equal(report.valid, true)
  assert.equal(report.checkpoint.writeFailures, 1)
  assert.equal(report.checkpoint.uncheckpointed, 1)
  assert.deepEqual(errors, ['disk full'])
  append(h, 1, 9)
  assert.equal((await verify(h)).checkpoint.uncheckpointed, 0)
})

test('without a checkpoint the report says none is configured and behaviour is unchanged', async () => {
  const h = createHarness()
  append(h, 2)
  const report = await verify(h)
  assert.equal(report.valid, true)
  assert.deepEqual(report.checkpoint, { configured: false })
})

test('an unreadable stored ledger is still a break when a checkpoint is configured', async () => {
  const { h } = start()
  append(h, 1)
  fs.writeFileSync(ledgerFile(h.dir), '{not json')
  const report = await verify(h)
  assert.equal(report.valid, false)
  assert.match(report.firstBreak.reason, /cannot be read/)
  assert.equal(report.checkpoint.ok, false)
})
