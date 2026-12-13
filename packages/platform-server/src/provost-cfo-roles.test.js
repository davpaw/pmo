import test from 'node:test'
import assert from 'node:assert/strict'
import { CROSS_SUBJECT_ROLES, KNOWN_PLATFORM_ROLES, READ_ONLY_ROLES, scopesForRoles } from './auth.js'
import { GOOGLE_EXPECTED_ROLES } from './simulated-google.js'
import { CANONICAL_ROLE_DEFINITIONS, canonicalRoleIdsFor } from '../../../src/contracts/pilot-roles.js'

/**
 * Step 8.79.1: Provost and CFO are executive roles with their own world. The CFO stays in finance, aid and accounts; the Provost reads
 * academic workspaces and reaches no money workspace. Neither is a cross-subject role, so no individual record opens without an
 * escalation, and the parent or guardian role is the existing proxy role, still read-only.
 */
const workspacesOf = (role, operation) => new Set(scopesForRoles([role]).filter((scope) => scope.endsWith(`:${operation}`)).map((scope) => scope.split(':')[2]))
const MONEY = ['finances', 'student-aid', 'aid-eligibility']
const ACADEMIC_JUDGMENT = ['programs', 'catalog', 'academics', 'review-workspace', 'records', 'registration']

test('the Provost reaches no money workspace, for reading or proposing', () => {
  for (const operation of ['read', 'propose']) for (const workspace of MONEY) assert.equal(workspacesOf('provost', operation).has(workspace), false, `${operation} ${workspace}`)
  assert.ok(workspacesOf('provost', 'read').has('programs'))
  assert.ok(workspacesOf('provost', 'read').has('academics'))
  assert.ok(workspacesOf('provost', 'propose').has('review-workspace'), 'sits on a review')
})

test('the CFO reaches no academic judgment, for reading or proposing', () => {
  for (const operation of ['read', 'propose']) for (const workspace of ACADEMIC_JUDGMENT) assert.equal(workspacesOf('cfo', operation).has(workspace), false, `${operation} ${workspace}`)
  for (const workspace of MONEY) assert.ok(workspacesOf('cfo', 'read').has(workspace), workspace)
  for (const workspace of MONEY) assert.equal(workspacesOf('cfo', 'propose').has(workspace), false, `the CFO only reads ${workspace}`)
})

test('neither executive reaches the reports workspace until its metrics are tagged by domain, and neither opens another person\'s record', () => {
  for (const role of ['provost', 'cfo']) {
    assert.equal(workspacesOf(role, 'read').has('reports'), false, `${role} reports`)
    assert.equal(CROSS_SUBJECT_ROLES.includes(role), false, `${role} is not cross-subject`)
  }
})

test('both are known platform roles and canonical roles, with a seeded sign-in each', () => {
  for (const role of ['provost', 'cfo']) {
    assert.ok(KNOWN_PLATFORM_ROLES.includes(role), role)
    assert.ok(CANONICAL_ROLE_DEFINITIONS.some((definition) => definition.id === role), role)
    assert.deepEqual(canonicalRoleIdsFor('platform', role), [role])
    assert.deepEqual(GOOGLE_EXPECTED_ROLES[role], [role], `${role} has a seeded sign-in with that role`)
  }
})

test('the parent or guardian role is the proxy role: read-only and the same id', () => {
  assert.ok(READ_ONLY_ROLES.includes('proxy'))
  assert.equal(workspacesOf('proxy', 'propose').size, 0)
  assert.ok(workspacesOf('proxy', 'read').size > 0)
  assert.equal(workspacesOf('proxy', 'read').has('student-health'), false)
})
