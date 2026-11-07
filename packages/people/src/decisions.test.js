import test from 'node:test'
import assert from 'node:assert/strict'
import { createPeopleDecisionOwner } from './decisions.js'

test('People owner grants and certifies durable roles, rejects source/scope/separation/expiry/self failures, and overrides revoked claims', () => {
  const at = '2026-11-06T12:00:00.000Z'
  let tables = {}
  const owner = createPeopleDecisionOwner({ createStore: () => ({ tables: () => tables, execute: (call, decide) => {
    const answer = decide({ tables, ...call, at })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, actor = { id: 'admin' }, subject = 'member') => owner.actionHandlers[`highered.people.${key}`]({ payload, actor, subject })
  assert.throws(() => run('role-decision', { assignmentId: 'A1', decision: 'approve' }), { code: 'ROLE_SOURCE_NOT_LOADED' })
  tables = { staff: [{ id: 'member', school: 'arts' }, { id: 'admin', school: 'arts' }], roleAssignments: [{ id: 'A1', staffId: 'member', role: 'advisor', scope: 'arts', status: 'pending-approval' }] }
  assert.throws(() => run('role-decision', { assignmentId: 'A1', decision: 'approve' }, { id: 'member' }), { code: 'REFUSED' })
  tables.roleAssignments[0].expiresAt = at
  assert.throws(() => run('role-decision', { assignmentId: 'A1', decision: 'approve' }), { code: 'ROLE_REQUEST_EXPIRED' })
  delete tables.roleAssignments[0].expiresAt
  assert.equal(run('role-decision', { assignmentId: 'A1', decision: 'approve' }).kind, 'role-changes')
  assert.deepEqual(owner.roleHolders('Advisor', at), ['member'])
  assert.deepEqual(owner.rolesFor({ id: 'member', roles: ['faculty'] }, at), ['faculty', 'advisor'])
  assert.deepEqual(owner.rolesFor({ id: 'member', roles: ['faculty'], lti: true }, at), ['faculty'])
  assert.throws(() => run('access-certification', { scope: 'other', keep: ['A1'], revoke: [] }), { code: 'DEPARTMENT_SCOPE_REQUIRED' })
  assert.throws(() => run('access-certification', { scope: 'arts', keep: [], revoke: [] }), { code: 'REFUSED' })
  assert.throws(() => run('access-certification', { scope: 'arts', keep: ['A1'], revoke: [] }, { id: 'member' }), { code: 'REFUSED' })
  assert.equal(run('access-certification', { scope: 'arts', keep: ['A1'], revoke: [] }).kind, 'access-certified')
  assert.equal(tables.roleAssignments[0].certifiedAt, at)
  run('access-certification', { scope: 'arts', keep: [], revoke: ['A1'] })
  assert.deepEqual(owner.roleHolders('advisor', at), [])
  assert.deepEqual(owner.rolesFor({ id: 'member', roles: ['advisor', 'faculty'] }, at), ['faculty'])
  tables.roleAssignments = [{ id: 'B1', staffId: 'member', role: 'registrar', scope: 'arts', status: 'active' }, { id: 'B2', staffId: 'member', role: 'admissions-reader', scope: 'arts', status: 'pending-approval' }]
  assert.throws(() => run('role-decision', { assignmentId: 'B2', decision: 'approve' }), { code: 'REFUSED' })
})