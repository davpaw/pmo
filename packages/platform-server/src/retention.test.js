import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHarness } from './test-harness.js'
import { RETENTION_SCHEDULE, retentionReport, validateRetentionSchedule } from './retention.js'
import { retentionScheduleFromEnvironment } from './retention-storage.js'
const BASE = '/v1/platform/retention',
  HANDOFF = 'campus-life-messages-v1'
const approved = () => ({
  version: 1,
  id: 'institution-records',
  revision: 1,
  effectiveFrom: '2020-01-01',
  approval: { authority: 'registrar', by: 'records-officer', at: '2020-01-01' },
  rules: structuredClone(RETENTION_SCHEDULE),
})
const setup = (t, options = {}) => {
  const h = createHarness({ apiOptions: { retentionSchedule: approved(), ...options } })
  t.after(() => fs.rmSync(h.dir, { recursive: true, force: true }))
  return h
}
const text = (h) => {
  const kept = h.api.freeText.keep('Private rationale', {
    kind: 'rationale',
    owner: { type: 'person', id: 'student-1' },
  })
  const file = path.join(h.dir, 'records/free-text-v1.json')
  const rows = JSON.parse(fs.readFileSync(file))
  rows.find((r) => r.ref === kept.ref).at = '2010-01-01'
  fs.writeFileSync(file, JSON.stringify(rows))
  h.restart()
  return kept.ref
}
const prepare = async (h, items) => {
  const r = await h.call('admin-1', 'POST', BASE + '/disposal', { body: { items } })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  return r.body.job
}
const approve = async (h, job) => {
  const r = await h.call('registrar-1', 'POST', `${BASE}/disposal/${job.id}/approve`, {
    body: { digest: job.digest },
  })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return r.body.job
}
const run = (h, job) => h.call('admin-1', 'POST', `${BASE}/disposal/${job.id}/run`, { body: {} })

test('every schedule rule is computed, keep-only classes cannot become deletable, and defaults stay unapproved', () => {
  const s = approved()
  assert.deepEqual(validateRetentionSchedule(s), [])
  const report = retentionReport({
    schedule: s,
    now: '2026-11-03',
    records: RETENTION_SCHEDULE.map((r) => ({ ruleId: r.id, id: r.id, at: '2000-01-01' })),
  })
  assert.equal(report.overdue.length, s.rules.length)
  assert.equal(report.status, 'approved')
  for (const r of report.overdue) assert.equal(r.count, r.action === 'keep' ? 0 : 1)
  assert.equal(retentionReport().status, 'proposed-schedule-not-approved')
  s.rules.find((r) => r.id === 'audit').action = 'delete'
  assert.ok(validateRetentionSchedule(s).length)
})
test('schedule file is loaded and validated without leaking its contents or permitting missing classes', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retention-schedule-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'schedule.json')
  fs.writeFileSync(file, JSON.stringify(approved()))
  assert.equal(
    retentionScheduleFromEnvironment({ PLATFORM_RETENTION_SCHEDULE_FILE: file }).id,
    'institution-records',
  )
  fs.writeFileSync(file, 'private invalid text')
  assert.throws(
    () => retentionScheduleFromEnvironment({ PLATFORM_RETENTION_SCHEDULE_FILE: file }),
    (e) => e.code === 'RETENTION_SCHEDULE_INVALID' && !e.message.includes('private invalid text'),
  )
})
test('disposal requires an approved schedule, a reviewed exact list and a different registrar', async (t) => {
  const h = setup(t),
    ref = text(h),
    job = await prepare(h, [{ ruleId: 'free-text', id: ref }])
  assert.equal((await run(h, job)).body.error.code, 'RETENTION_REVIEW_REQUIRED')
  assert.equal(
    (await h.call('student-1', 'POST', BASE + '/disposal', { body: { items: job.items } })).status,
    403,
  )
  assert.equal(
    (
      await h.call('admin-1', 'POST', `${BASE}/disposal/${job.id}/approve`, {
        body: { digest: job.digest },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await h.call('registrar-1', 'POST', `${BASE}/disposal/${job.id}/approve`, {
        body: { digest: 'stale' },
      })
    ).body.error.code,
    'RETENTION_REVIEW_STALE',
  )
  await approve(h, job)
  const before = h.api.audit.entries()
  const done = await run(h, job)
  assert.equal(done.body.job.status, 'complete')
  assert.equal(h.api.freeText.describe(ref).status, 'redacted')
  assert.equal(h.api.audit.verify().valid, true)
  assert.deepEqual(h.api.audit.entries().slice(0, before.length), before)
  const raw = fs.readFileSync(path.join(h.dir, 'records/free-text-v1.json'), 'utf8')
  assert.ok(!raw.includes('Private rationale'))
  assert.equal(JSON.parse(raw).find((r) => r.ref === ref).salt, '')
  const count = h.api.audit.entries().length
  await run(h, job)
  assert.equal(h.api.audit.entries().length, count)
  h.restart()
  assert.equal(h.api.retention.control().jobs[0].status, 'complete')
  const blocked = setup(t, { retentionSchedule: RETENTION_SCHEDULE })
  const blockedRef = text(blocked)
  assert.equal(
    (
      await blocked.call('admin-1', 'POST', BASE + '/disposal', {
        body: { items: [{ ruleId: 'free-text', id: blockedRef }] },
      })
    ).body.error.code,
    'RETENTION_NOT_APPROVED',
  )
})
test('legal holds added after approval survive restart and suspend disposal and manual erasure', async (t) => {
  const h = setup(t),
    ref = text(h),
    job = await prepare(h, [{ ruleId: 'free-text', id: ref }])
  await approve(h, job)
  const hold = await h.call('registrar-1', 'POST', BASE + '/holds', {
    body: { subjectId: 'student-1', reasonCode: 'litigation' },
  })
  assert.equal(hold.status, 201)
  h.restart()
  assert.equal((await run(h, job)).body.error.code, 'RETENTION_LEGAL_HOLD')
  assert.equal(
    (
      await h.call('admin-1', 'POST', `/v1/platform/free-text/${ref}/redact`, {
        body: { reason: 'erasure' },
      })
    ).body.error.code,
    'RETENTION_LEGAL_HOLD',
  )
  const report = (await h.call('auditor-1', 'GET', BASE)).body
  assert.equal(report.overdue.find((r) => r.ruleId === 'free-text').held, 1)
  await h.call('registrar-1', 'POST', `${BASE}/holds/${hold.body.hold.id}/release`, { body: {} })
  assert.equal((await run(h, job)).status, 200)
})
test('changed records or schedules invalidate prior review and keep/archive classes cannot be disposed', async (t) => {
  let schedule = approved()
  const h = setup(t, { retentionSchedule: () => schedule }),
    ref = text(h),
    job = await prepare(h, [{ ruleId: 'free-text', id: ref }])
  await approve(h, job)
  schedule = { ...schedule, revision: 2 }
  assert.equal((await run(h, job)).body.error.code, 'RETENTION_REVIEW_REQUIRED')
  schedule.revision = 1
  const file = path.join(h.dir, 'records/free-text-v1.json'),
    rows = JSON.parse(fs.readFileSync(file))
  rows[0].at = '2011-01-01'
  fs.writeFileSync(file, JSON.stringify(rows))
  h.restart()
  assert.equal((await run(h, job)).body.error.code, 'RETENTION_REVIEW_STALE')
  assert.equal(
    (
      await h.call('admin-1', 'POST', BASE + '/disposal', {
        body: { items: [{ ruleId: 'audit', id: '0' }] },
      })
    ).body.error.code,
    'RETENTION_NOT_ELIGIBLE',
  )
})
test('approved self-service handoff deletion preserves sync versions and a hold blocks it even in demo mode', async (t) => {
  const schedule = approved()
  schedule.rules.find((r) => r.id === 'state.handoffs').selfServiceDeletion = true
  const h = setup(t, { retentionSchedule: schedule, allowHandoffDelete: true })
  const put = (body) => h.call('student-1', 'PUT', `/v1/platform/state/${HANDOFF}`, { body })
  await put({ value: 'private', baseVersion: 0 })
  const hold = await h.call('registrar-1', 'POST', BASE + '/holds', {
    body: { ruleId: 'state.handoffs', subjectId: 'student-1', reasonCode: 'records-request' },
  })
  assert.equal((await put({ value: null, baseVersion: 1 })).body.error.code, 'RETENTION_LEGAL_HOLD')
  assert.equal(
    (await put({ value: 'replacement', baseVersion: 1 })).body.error.code,
    'RETENTION_LEGAL_HOLD',
  )
  await h.call('registrar-1', 'POST', `${BASE}/holds/${hold.body.hold.id}/release`, { body: {} })
  const deleted = await put({ value: null, baseVersion: 1 })
  assert.equal(deleted.body.entry.value, null)
  assert.equal(deleted.body.entry.version, 2)
  assert.equal(
    (await h.call('student-2', 'GET', '/v1/platform/state')).body.entries[HANDOFF],
    undefined,
  )
})
test('report inventories new stored classes and unknown values as kept, without exposing contents', async (t) => {
  const h = setup(t)
  fs.writeFileSync(
    path.join(h.dir, 'records/new-class-v1.json'),
    JSON.stringify({ secret: 'do not expose' }),
  )
  const report = (await h.call('auditor-1', 'GET', BASE)).body
  assert.equal(report.overdue.find((r) => r.ruleId === 'unknown.storage').total, 1)
  assert.ok(!JSON.stringify(report).includes('do not expose'))
})

test('a changed disposal list cannot inherit an old approval, including after restart', async (t) => {
  const h = setup(t),
    one = text(h),
    two = h.api.freeText.keep('Second confidential text', { kind: 'rationale' }).ref
  const job = await prepare(h, [{ ruleId: 'free-text', id: one }])
  await approve(h, job)
  const file = path.join(h.dir, 'records/retention-control-v1.json'),
    control = JSON.parse(fs.readFileSync(file))
  control.jobs[0].items[0].id = two
  fs.writeFileSync(file, JSON.stringify(control))
  h.restart()
  assert.equal((await run(h, job)).body.error.code, 'RETENTION_REVIEW_REQUIRED')
  assert.equal(h.api.freeText.describe(one).status, 'kept')
  assert.equal(h.api.freeText.describe(two).status, 'kept')
})
test('scheduled handoff deletion and terminal proposal removal preserve ledgers and unrelated state', async (t) => {
  const h = setup(t)
  await h.call('student-1', 'PUT', `/v1/platform/state/${HANDOFF}`, {
    body: { value: 'private handoff', baseVersion: 0 },
  })
  await h.call('student-2', 'PUT', `/v1/platform/state/${HANDOFF}`, {
    body: { value: 'other person', baseVersion: 0 },
  })
  const proposed = await h.call('student-1', 'POST', '/v1/academics/academic-plan', { body: {} })
  const proposalId = proposed.body.proposal.id
  await h.call('advisor-1', 'POST', `/v1/platform/proposals/${proposalId}/reject`, {
    body: { rationale: 'Not needed' },
  })
  const statePath = path.join(h.dir, 'records/state-v1.json'),
    state = JSON.parse(fs.readFileSync(statePath))
  state['student-1'][HANDOFF].updatedAt = '2010-01-01'
  fs.writeFileSync(statePath, JSON.stringify(state))
  const proposalPath = path.join(h.dir, 'records/proposals-v1.json'),
    proposals = JSON.parse(fs.readFileSync(proposalPath))
  const row = proposals.find((r) => r.id === proposalId)
  row.status = 'rejected'
  row.history.at(-1).at = '2010-01-01'
  fs.writeFileSync(proposalPath, JSON.stringify(proposals))
  h.restart()
  const job = await prepare(h, [
    { ruleId: 'state.handoffs', id: JSON.stringify(['student-1', HANDOFF]) },
    { ruleId: 'proposals.terminal', id: proposalId },
  ])
  await approve(h, job)
  const before = h.api.audit.entries()
  assert.equal((await run(h, job)).status, 200)
  assert.equal(h.api.state.list('student-1')[HANDOFF].value, null)
  assert.equal(h.api.state.list('student-1')[HANDOFF].version, 2)
  assert.equal(h.api.state.list('student-2')[HANDOFF].value, 'other person')
  assert.throws(() => h.api.proposals.get(proposalId), { code: 'PROPOSAL_NOT_FOUND' })
  assert.deepEqual(h.api.audit.entries().slice(0, before.length), before)
  assert.equal(h.api.audit.verify().valid, true)
  h.restart()
  assert.equal(h.api.state.list('student-1')[HANDOFF].value, null)
  assert.throws(() => h.api.proposals.get(proposalId), { code: 'PROPOSAL_NOT_FOUND' })
})
test('approval is effective only within its dates and invalid schedules never enable destruction', async (t) => {
  const schedule = approved()
  schedule.approval.at = '2099-01-01'
  const h = setup(t, { retentionSchedule: schedule }),
    ref = text(h)
  assert.equal(
    (
      await h.call('admin-1', 'POST', BASE + '/disposal', {
        body: { items: [{ ruleId: 'free-text', id: ref }] },
      })
    ).body.error.code,
    'RETENTION_NOT_APPROVED',
  )
  assert.equal(
    (
      await h.call('admin-1', 'POST', `/v1/platform/free-text/${ref}/redact`, {
        body: { reason: 'retention' },
      })
    ).body.error.code,
    'RETENTION_REVIEW_REQUIRED',
  )
})
