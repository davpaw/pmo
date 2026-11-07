import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAdmissionsCriteria, resolveInstitutionPolicyData } from '../src/contracts/front-door-policies.js'
import { createInstitutionSapPolicies, resolveSapThresholds } from '../src/contracts/money-policies.js'
import { PROTECTED_DUTY_PAIRS, resolveDutyMatrix } from '../src/contracts/services-policies.js'
import { resolveConductStandard } from '../src/contracts/campus-policies.js'
import { validatePolicy } from '../src/contracts/policy.js'
import { MODULE_DESIGNS } from '../src/contracts/module-designs.js'
import { DEFAULT_REVIEW_RULE } from '../src/contracts/services-policies.js'
import { DEFAULT_CAMPUS_RULES } from '../src/contracts/campus-policies.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAuditLog } from '../packages/demo-state/src/index.js'
import { createFileStorage } from '../packages/platform-server/src/file-storage.js'
import { createServiceEventDispatcher, SERVICE_EVENT_DECISIONS } from '../packages/platform-server/src/service-events.js'
import { recordCaseRouting, recordConsentEvent } from '../packages/student-support/src/index.js'
import { recordCardAdvance } from '../packages/student-id/src/index.js'
import { recordRoleChanges, recordAccessCertification } from '../packages/people/src/index.js'
import { recordRoommatesMatched, recordMaintenanceScheduled } from '../packages/dorms/src/index.js'
import { recordFinePaid } from '../packages/parking/src/index.js'
import { recordDisclosureDecided } from '../packages/safety/src/index.js'
import { recordContentDecided } from '../packages/campus-life/src/index.js'

test('institution bootstrap defaults preserve the existing admissions, SAP, duty and conduct decisions', () => {
  const data = resolveInstitutionPolicyData()
  assert.deepEqual(data.admissions, { minGpa: 3 })
  assert.deepEqual(data.sap, { minGpa: 2, minPace: 67 })
  assert.deepEqual(data.dutyMatrix, PROTECTED_DUTY_PAIRS)
  assert.equal(data.conduct.highRiskTermCount, 1)
  assert.ok(data.conduct.riskTerms.includes('unsafe'))
  assert.ok(Object.isFrozen(data) && Object.isFrozen(data.conduct.riskTerms))
  assert.deepEqual(data.reviewCadence, DEFAULT_REVIEW_RULE)
  assert.deepEqual(data.campusRules, DEFAULT_CAMPUS_RULES)
})

test('malformed and unknown policy settings are refused rather than ignored or coerced', () => {
  for (const input of [null, [], { version: 2 }, { typo: true }, { sap: null }, { admissions: { minGpa: '3' } }, { conduct: { riskTerms: [''] } }]) assert.throws(() => resolveInstitutionPolicyData(input))
  for (const minGpa of [-1, 4.1, NaN, Infinity]) assert.throws(() => resolveAdmissionsCriteria({ minGpa }))
  assert.throws(() => resolveSapThresholds({ minPace: 101 }))
  assert.deepEqual(resolveSapThresholds({ minGpa: 0, minPace: 0 }), { minGpa: 0, minPace: 0 })
  assert.throws(() => resolveConductStandard({ highRiskTermCount: 0.5 }))
  assert.deepEqual(resolveConductStandard({ riskTerms: ['  Hazing ', 'hazing'] }).riskTerms, ['hazing'])
})

test('the existing institution file accepts bounded cadence and campus rules without changing the default floor', () => {
  const data = resolveInstitutionPolicyData({ reviewCadence: { intervalDays: 180, graceDays: 7 }, campusRules: { roommate: { minScore: 70 }, fine: { lateAfterDays: 14, lateFeePct: 10 }, disclosure: { validHours: 24 }, moderation: { reviewAfterReports: 5 } } })
  assert.deepEqual(data.reviewCadence, { intervalDays: 180, graceDays: 7 })
  assert.equal(data.campusRules.roommate.minScore, 70)
  assert.deepEqual(data.campusRules.disclosure, { validHours: 24 })
  for (const input of [{ reviewCadence: { intervalDays: 10 } }, { reviewCadence: { surprise: 1 } }, { campusRules: { disclosure: { validHours: 500 } } }, { campusRules: { fine: { lateFeePct: 101 } } }, { campusRules: { unknown: {} } }]) assert.throws(() => resolveInstitutionPolicyData(input))
})

test('an institution duty matrix retains the protected floor and snapshots additional pairs', () => {
  const extra = [['advisor', 'registrar']]
  const matrix = resolveDutyMatrix(extra)
  extra[0][0] = 'changed'
  assert.equal(matrix.length, 4)
  assert.deepEqual(matrix[3], ['advisor', 'registrar'])
  assert.throws(() => resolveDutyMatrix([['advisor', 'registrar'], ['registrar', 'advisor']]))
  assert.throws(() => resolveDutyMatrix([['advisor', 'advisor']]))
  assert.throws(() => resolveDutyMatrix([['', 'advisor']]))
})

test('SAP bootstrap produces valid shared policies using trusted standing and custom thresholds', () => {
  const policies = createInstitutionSapPolicies({ minGpa: 2.7, minPace: 75 })
  assert.deepEqual(policies.map((item) => item.conditions[0].value), [2.7, 75])
  for (const item of policies) {
    assert.deepEqual(validatePolicy(item), [])
    assert.equal(item.appliesWhen, 'conditions_unmet')
    assert.match(item.conditions[0].source.path, /^server\.sap\./)
    assert.equal(item.approverRole, 'financial_aid_reviewer')
  }
})

test('the module design records no longer claim the five implemented policy data gaps', () => {
  assert.equal(JSON.stringify(MODULE_DESIGNS).includes('4.7.10'), false)
})

// Root integration: compose public owners here, not as domain dependencies of the shared platform package.
test('4.7.26: all real owner helpers re-read file-backed results and audit exactly once after restart', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'highered-owner-events-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const at = '2026-11-06T12:00:00.000Z'
  const helpers = { recordCaseRouting, recordConsentEvent, recordCardAdvance, recordRoleChanges, recordAccessCertification, recordRoommatesMatched, recordMaintenanceScheduled, recordFinePaid, recordDisclosureDecided, recordContentDecided }
  const outcomes = {
    'case-routing': { studentId: 'S1', answer: { caseId: 'C1', category: 'academic', handoff: { to: 'academics', workUnit: 'highered.academics.academic-plan' } } },
    'case-consent': { record: { caseId: 'C1', studentId: 'S1', recordedBy: 'owner', recordedAt: at, source: 'student', scope: 'support-referral', granted: true } },
    'card-advance': { event: { studentId: 'S1', kind: 'printed', by: 'owner', at } },
    'role-changes': { changes: ['R1', 'R2'].map((assignmentId) => ({ assignmentId, staffId: 'E1', role: 'advisor', scope: 'arts', from: 'pending-approval', to: 'active', by: 'owner', at })) },
    'access-certified': { record: { scope: 'arts', by: 'owner', at, kept: 1, revoked: 0, changes: [] } },
    'roommates-matched': { match: { a: 'S1', b: 'S2', score: 80 } },
    'maintenance-scheduled': { request: { id: 'M1', studentId: 'S1', crewId: 'crew', scheduledFor: '2026-11-07' } },
    'fine-paid': { studentId: 'S1', posting: { citationId: 'F1', amountCents: 1000, at } },
    'disclosure-decided': { request: { incidentId: 'I1', to: 'conduct-office', status: 'approved', decidedBy: 'owner', decidedAt: at, expiresAt: '2026-11-07T12:00:00.000Z' } },
    'content-decided': { outcome: { targetKind: 'event', targetId: 'EV1', decision: 'remove', visibility: 'hidden' } },
  }
  const records = createFileStorage({ dir: path.join(root, 'owner') })
  for (const [kind, result] of Object.entries(outcomes)) records.setItem(kind, JSON.stringify({
    id: kind, kind, workspace: SERVICE_EVENT_DECISIONS[kind].workspace, status: 'succeeded', actor: { kind: 'person', id: 'owner' }, at,
    causedBy: { proposalId: 'P1' }, policyVersions: [{ policyId: 'owner-rule', version: 2 }], result: { ok: true, ...result },
  }))
  const build = () => {
    const storage = createFileStorage({ dir: path.join(root, 'ledger') })
    const audit = createAuditLog({ storage, key: 'audit' })
    const ownerStore = createFileStorage({ dir: path.join(root, 'owner') })
    const readers = Object.fromEntries(Object.values(SERVICE_EVENT_DECISIONS).map(({ owner }) => [owner, (id) => JSON.parse(ownerStore.getItem(id) || 'null')]))
    const dispatcher = createServiceEventDispatcher({ audit, helpers, readers, failed: () => Boolean(storage.failed), withLock: (key, run) => storage.withLock(key, run) })
    return { audit, dispatcher }
  }
  let rig = build()
  for (const [kind, spec] of Object.entries(SERVICE_EVENT_DECISIONS)) {
    const count = kind === 'role-changes' ? 2 : 1
    assert.deepEqual(rig.dispatcher.record(spec.owner, kind), { appended: count, events: count })
    assert.deepEqual(rig.dispatcher.record(spec.owner, kind), { appended: 0, events: count })
  }
  const before = rig.audit.entries()
  rig = build()
  for (const [kind, spec] of Object.entries(SERVICE_EVENT_DECISIONS)) assert.equal(rig.dispatcher.record(spec.owner, kind).appended, 0)
  assert.deepEqual(rig.audit.entries(), before)
  assert.equal(before.length, 11)
  assert.equal(rig.audit.verifyStored().valid, true)
  for (const { event } of before) {
    const spec = SERVICE_EVENT_DECISIONS[event.payload.ownerDecisionId]
    assert.equal(event.type, spec.type)
    assert.equal(event.payload.workspaceId, spec.workspace)
    assert.deepEqual(event.actor, { kind: 'person', id: 'owner' })
    assert.deepEqual(event.policyVersions, [{ policyId: 'owner-rule', version: 2 }])
    assert.equal(event.causedBy.proposalId, 'P1')
  }
  // Even a change that alters a helper's natural event id cannot become a second fact under one decision id.
  const changed = JSON.parse(records.getItem('card-advance'))
  changed.result.event.kind = 'ready'
  records.setItem('card-advance', JSON.stringify(changed))
  assert.throws(() => rig.dispatcher.record('student-id', 'card-advance'), { code: 'OWNER_EVENT_CONFLICT' })
  assert.deepEqual(rig.audit.entries(), before)
})
