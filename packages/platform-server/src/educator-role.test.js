import test from 'node:test'
import assert from 'node:assert/strict'
import { CROSS_SUBJECT_ROLES, KNOWN_PLATFORM_ROLES, WORKSPACE_ACCESS_BY_ROLE, rolesForPilotRole, scopesForRoles } from './auth.js'

// Step 8.81.5: the educator is a registered role. It reaches academics and records, and is not a cross-subject role.
test('the educator is a known platform role with academics and records access only', () => {
  assert.deepEqual(rolesForPilotRole('educator'), ['educator'])
  assert.ok(KNOWN_PLATFORM_ROLES.includes('educator'))
  assert.deepEqual(WORKSPACE_ACCESS_BY_ROLE.educator, ['academics', 'records'])
  const scopes = scopesForRoles(['educator'])
  assert.ok(scopes.includes('highered:workspace:academics:read'))
  assert.ok(!scopes.some((scope) => /student-health|student-aid|finances|support/.test(scope)))
})

test('the educator does not read another person\'s record just by holding the role', () => {
  assert.equal(CROSS_SUBJECT_ROLES.includes('educator'), false)
})
