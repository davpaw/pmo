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
  assert.deepEqual(rolesForPilotRole('access-admin'), ['institution-admin'])
  assert.deepEqual(rolesForPilotRole('student'), [])
})

test('a pilot role that decides in a module has a platform role that reaches that module', () => {
  const checked = []
  for (const card of MODULE_DESIGNS) {
    for (const item of card.inbox || []) {
      for (const role of item.actsAs) {
        const platformRoles = rolesForPilotRole(role)
        if (!platformRoles.length) continue
        checked.push(`${role}:${card.moduleId}`)
        const reach = platformRoles.flatMap((platformRole) => WORKSPACE_ACCESS_BY_ROLE[platformRole] || [])
        assert.ok(reach.includes(card.moduleId), `${role} stands for ${platformRoles.join(', ')}, which cannot reach ${card.moduleId}`)
      }
    }
  }
  assert.ok(checked.length >= 8, 'the check found the decisions the pilot roles make')
})
