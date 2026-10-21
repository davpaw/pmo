import test from 'node:test'
import assert from 'node:assert/strict'
import { createPolicy, validatePolicy } from '../../../src/contracts/policy.js'
import {
  INSTITUTION_ROLES,
  PORTAL_ACCESS_POLICIES,
  ROLE_PROFILES,
  deriveAccessFacts,
  evaluatePortalAction,
  policyExplanations,
  roleProfilesAt,
} from './role-policies.js'

const NOW = '2026-10-17T12:00:00Z'
const OVERRIDE = 'highered.registration.override-request'
const CORRECTION = 'highered.records.record-correction'
const ROLE_REQUEST = 'highered.people.role-request'
const REPORT_CHANGE = 'highered.operations.work-order'

// The engine fails closed to recommend-only; a raise lets the approval rules apply.
const raise = createPolicy({
  id: 'test.raise', kind: 'autonomy', effect: 'allow', effectiveFrom: '2026-01-01', explanation: 'AI may prepare this.',
  appliesTo: { moduleIds: ['registration', 'records', 'people', 'operations'] },
})
const run = (input) => evaluatePortalAction({ policies: [...PORTAL_ACCESS_POLICIES, raise], now: NOW, studyLoad: 'Full-time', ...input })
const codes = (decision) => decision.denials.map((item) => `${item.policyId}`)

const person = (id, roles) => ({ id, roles })

test('every portal policy is valid, has an id and an objective, and is explainable', () => {
  assert.ok(PORTAL_ACCESS_POLICIES.length >= 8)
  const ids = new Set()
  for (const item of PORTAL_ACCESS_POLICIES) {
    assert.deepEqual(validatePolicy(item), [], item.id)
    assert.ok(item.objective.length > 10, `${item.id} needs an objective`)
    assert.ok(item.explanation.length > 10, `${item.id} needs an explanation`)
    assert.ok(!ids.has(item.id), `${item.id} is duplicated`)
    ids.add(item.id)
  }
})

test('role profiles are versioned policy data and keep the shape the portal shows', () => {
  assert.deepEqual(Object.keys(roleProfilesAt(NOW)), ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'staff', 'educator', 'institution-admin'])
  assert.deepEqual(roleProfilesAt(NOW).staff, { label: 'Staff', description: 'Institution operations and service access', color: 'violet' })
  assert.ok(ROLE_PROFILES.every((item) => item.version >= 1 && item.effectiveFrom && item.objective))
  assert.deepEqual(INSTITUTION_ROLES, ['staff', 'educator', 'institution-admin'])
  assert.deepEqual(roleProfilesAt('2025-01-01T00:00:00Z'), {}, 'profiles are effective-dated')
})

test('access follows the active role set: allow, and deny when a role is unknown', () => {
  const staff = person('s-1', ['staff'])
  assert.deepEqual(codes(run({ workUnitId: ROLE_REQUEST, actor: staff, payload: { separationConflict: false } })), [])
  const unknown = run({ workUnitId: ROLE_REQUEST, actor: person('s-1', ['wizard']), payload: { separationConflict: false } })
  assert.equal(unknown.outcome, 'deny')
  assert.ok(codes(unknown).includes('portal.access.role-derived'))
  assert.equal(run({ workUnitId: ROLE_REQUEST, actor: person('s-1', []), payload: { separationConflict: false } }).outcome, 'deny')
})

test('study state shapes the menu: deny when the load is unknown, allow when it is known', () => {
  const student = person('stu-1', ['student-part'])
  assert.equal(run({ workUnitId: OVERRIDE, actor: student, studyLoad: null }).outcome, 'deny')
  assert.ok(codes(run({ workUnitId: OVERRIDE, actor: student, studyLoad: '' })).includes('portal.access.study-state-menu'))
  assert.deepEqual(codes(run({ workUnitId: OVERRIDE, actor: student, studyLoad: 'Part-time' })), [])
})

test('menu is recalculated on change: deny while stale, allow once recalculated', () => {
  const student = person('stu-1', ['student-full'])
  const stale = run({ workUnitId: OVERRIDE, actor: student, recalculatedAtLogin: false })
  assert.equal(stale.outcome, 'deny')
  assert.deepEqual(codes(stale), ['portal.access.recalculated-on-change'])
  assert.deepEqual(codes(run({ workUnitId: OVERRIDE, actor: student, recalculatedAtLogin: true })), [])
})

test('a staff member who is also a student cannot edit their own grade record, but can edit another', () => {
  const both = person('p-1', ['staff', 'student-part'])
  const own = run({ workUnitId: CORRECTION, actor: both, subject: person('p-1', ['student-part']) })
  assert.equal(own.outcome, 'deny')
  assert.deepEqual(codes(own), ['portal.sod.no-self-grade-edit'])
  const other = run({ workUnitId: CORRECTION, actor: both, subject: person('stu-9', ['student-full']) })
  assert.deepEqual(codes(other), [])
  assert.equal(other.outcome, 'require_approval')
})

test('a staff member who is also a student cannot approve their own record request', () => {
  const both = person('p-1', ['staff', 'student-part'])
  const subject = person('p-1', ['student-part'])
  const self = run({ workUnitId: CORRECTION, actor: person('stu-9', ['student-full']), subject, approvals: [{ actorId: 'p-1', role: 'registrar', roles: ['staff'] }] })
  assert.equal(self.outcome, 'require_approval')
  assert.equal(self.executable, false)
  assert.equal(self.requiredApprovals[0].rejected[0].policyId, 'portal.sod.no-self-grade-approval')
  const independent = run({ workUnitId: CORRECTION, actor: person('stu-9', ['student-full']), subject, approvals: [{ actorId: 'reg-1', role: 'registrar', roles: ['staff'] }] })
  assert.equal(independent.executable, true)
  assert.equal(independent.requiredApprovals[0].satisfiedBy, 'reg-1')
  assert.ok(both)
})

test('high-trust tools are denied to student-side roles only, allowed to anyone with an institution role', () => {
  const student = person('stu-1', ['student-full'])
  const denied = run({ workUnitId: REPORT_CHANGE, actor: student })
  if (denied.denials.some((item) => item.code === 'UNREGISTERED_WORK_UNIT')) return assert.fail(`${REPORT_CHANGE} must be a registered work unit`)
  assert.equal(denied.outcome, 'deny')
  assert.deepEqual(codes(denied), ['portal.guardrail.high-trust-separation'])
  assert.deepEqual(codes(run({ workUnitId: REPORT_CHANGE, actor: person('s-1', ['staff']) })), [])
  assert.deepEqual(codes(run({ workUnitId: REPORT_CHANGE, actor: person('p-1', ['staff', 'student-part']) })), [], 'a dual-role employee keeps institution access')
})

test('delegated approvals respect role limits: an advisor cannot, a registrar can', () => {
  const student = person('stu-1', ['student-full'])
  const subject = student
  const pending = run({ workUnitId: OVERRIDE, actor: student, subject })
  assert.equal(pending.outcome, 'require_approval')
  assert.equal(pending.requiredApprovals[0].role, 'registrar')
  const advisor = run({ workUnitId: OVERRIDE, actor: student, subject, approvals: [{ actorId: 'adv-1', role: 'advisor', roles: ['staff'] }] })
  assert.equal(advisor.executable, false)
  const registrar = run({ workUnitId: OVERRIDE, actor: student, subject, approvals: [{ actorId: 'reg-1', role: 'registrar', roles: ['staff'] }] })
  assert.equal(registrar.executable, true)
})

test('role conflicts are denied, surfaced when unknown, and allowed when absent', () => {
  const admin = person('a-1', ['institution-admin'])
  const conflict = run({ workUnitId: ROLE_REQUEST, actor: admin, payload: { separationConflict: true } })
  assert.equal(conflict.outcome, 'deny')
  assert.deepEqual(codes(conflict), ['portal.sod.role-conflict'])
  const unknown = run({ workUnitId: ROLE_REQUEST, actor: admin })
  assert.equal(unknown.denials[0].code, 'FACTS_MISSING', 'a conflict that was never checked fails closed')
  const clear = run({ workUnitId: ROLE_REQUEST, actor: admin, payload: { separationConflict: false } })
  assert.equal(clear.outcome, 'require_approval')
})

test('portal text is generated from the policies in force', () => {
  const lines = policyExplanations(PORTAL_ACCESS_POLICIES, { now: NOW })
  assert.equal(new Set(lines).size, lines.length)
  assert.ok(lines.includes('User access is derived from active role set and current academic status.'))
  assert.deepEqual(policyExplanations(PORTAL_ACCESS_POLICIES, { now: '2025-01-01T00:00:00Z' }), [])
  assert.deepEqual(policyExplanations(PORTAL_ACCESS_POLICIES, { ids: ['portal.sod.role-conflict'], now: NOW }), [PORTAL_ACCESS_POLICIES.find((item) => item.id === 'portal.sod.role-conflict').explanation])
})

test('access facts are derived, not supplied', () => {
  assert.deepEqual(deriveAccessFacts({ roles: ['staff', 'student-part'], studyLoad: 'Part-time', recalculatedAtLogin: true }), {
    derivedFromRoles: true, studyStateKnown: true, recalculatedAtLogin: true, institutionRole: true,
  })
  assert.equal(deriveAccessFacts().derivedFromRoles, false)
})
