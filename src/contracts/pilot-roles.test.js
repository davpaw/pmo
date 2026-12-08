import test from 'node:test'
import assert from 'node:assert/strict'
import { PILOT_PLATFORM_ROLES, pilotRoleMapErrors, pilotRolesOf, platformRolesOf } from './pilot-roles.js'

test('a pilot role names the platform roles it acts with', () => {
  assert.deepEqual(platformRolesOf('aid-reviewer'), ['financial_aid_reviewer'])
  assert.deepEqual(platformRolesOf('access-admin'), ['access-admin'])
  assert.deepEqual(platformRolesOf('admin'), ['operations-manager'])
  assert.deepEqual(platformRolesOf('dining-manager'), ['dining-manager'])
})

test('a pilot role with no platform counterpart gets none, not a guess', () => {
  assert.deepEqual(platformRolesOf('student'), [])
  assert.deepEqual(platformRolesOf('nobody'), [])
})

test('a platform role finds the pilot roles that stand for it', () => {
  assert.deepEqual(pilotRolesOf('financial_aid_reviewer'), ['aid-reviewer'])
  assert.deepEqual(pilotRolesOf('institution-admin'), [])
  assert.deepEqual(pilotRolesOf('support-coach'), ['support-coach'])
  assert.deepEqual(pilotRolesOf('registrar'), [])
})

test('the answers are copies, so a caller cannot change the map', () => {
  platformRolesOf('aid-reviewer').push('institution-admin')
  assert.deepEqual(platformRolesOf('aid-reviewer'), ['financial_aid_reviewer'])
  assert.ok(Object.isFrozen(PILOT_PLATFORM_ROLES))
})

test('a map is checked against the roles that exist', () => {
  const known = { pilotRoles: ['a', 'b'], platformRoles: ['x'] }
  assert.deepEqual(pilotRoleMapErrors({ ...known, map: { a: ['x'] } }), [])
  assert.deepEqual(pilotRoleMapErrors({ ...known, map: { c: ['x'] } }), ['c is not a pilot role'])
  assert.deepEqual(pilotRoleMapErrors({ ...known, map: { a: ['y'] } }), ['a maps to y, which is not a platform role'])
  assert.deepEqual(pilotRoleMapErrors({ ...known, map: { a: [] } }), ['a maps to no platform role'])
  assert.deepEqual(pilotRoleMapErrors({ ...known, map: { a: ['x', 'x'] } }), ['a lists a platform role twice'])
})
