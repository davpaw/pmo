import test from 'node:test'
import assert from 'node:assert/strict'
import { KNOWN_PLATFORM_ROLES, WORKSPACE_ACCESS_BY_ROLE, rolesForPilotRole } from './auth.js'
import { PILOT_PLATFORM_ROLES, pilotRoleMapErrors } from '../../../src/contracts/pilot-roles.js'
import { MODULE_DESIGNS } from '../../../src/contracts/module-designs.js'

test('every platform role a pilot role stands for is one the platform knows', () => {
  const platformRoles = [...KNOWN_PLATFORM_ROLES]
  const pilotRoles = Object.keys(PILOT_PLATFORM_ROLES)
  assert.deepEqual(pilotRoleMapErrors({ pilotRoles, platformRoles }), [])
})

test('a pilot actor carries the platform roles the map names, and none when there is no counterpart', () => {
  assert.deepEqual(rolesForPilotRole('aid-reviewer'), ['financial_aid_reviewer'])
  assert.deepEqual(rolesForPilotRole('access-admin'), ['access-admin'])
  assert.deepEqual(rolesForPilotRole('student'), [])
})

test('job identities are known but never inherit a static workspace grant',()=>{
 for(const role of ['operations-manager','access-admin']){assert.ok(KNOWN_PLATFORM_ROLES.includes(role));assert.equal(WORKSPACE_ACCESS_BY_ROLE[role],undefined)}
 assert.deepEqual(rolesForPilotRole('admin'),['operations-manager'])
})
