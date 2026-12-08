import test from 'node:test'
import assert from 'node:assert/strict'
import { PILOT_PLATFORM_ROLES, ROLE_DIRECTORY, pilotRolesOf, platformRolesOf } from './index.js'

test('every mapped pilot role is a role in the directory', () => {
  for (const pilotRole of Object.keys(PILOT_PLATFORM_ROLES)) assert.ok(ROLE_DIRECTORY[pilotRole], `${pilotRole} is not in the role directory`)
})

test('the kernel answers from the shared map', () => {
  assert.deepEqual(platformRolesOf('aid-reviewer'), ['financial_aid_reviewer'])
  assert.deepEqual(pilotRolesOf('institution-admin'), [])
  assert.deepEqual(pilotRolesOf('access-admin'), ['access-admin'])
  assert.deepEqual(platformRolesOf('admin'), ['operations-manager'])
})
