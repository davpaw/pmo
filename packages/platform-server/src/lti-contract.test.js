import test from 'node:test'
import assert from 'node:assert/strict'
import { LTI_ROLE_TABLE, mapLtiRoles, validateLtiContract } from '../../../src/contracts/lti.js'
import { KNOWN_PLATFORM_ROLES } from './auth.js'

// The LTI role table is data in src/contracts/lti.js; the platform's own list of roles is here, so this holds one to the other.
test('every platform role the LTI role table names exists in the platform', () => {
  assert.deepEqual(validateLtiContract({ knownPlatformRoles: KNOWN_PLATFORM_ROLES }), [])
  for (const entry of Object.values(LTI_ROLE_TABLE)) for (const role of entry.platformRoles) assert.ok(KNOWN_PLATFORM_ROLES.includes(role), role)
})

test('a learner and an instructor launch map to roles the platform knows, and an LMS administrator maps to none', () => {
  const ctx = 'http://purl.imsglobal.org/vocab/lis/v2/membership'
  for (const role of mapLtiRoles([`${ctx}#Learner`, `${ctx}#Instructor`])) assert.ok(KNOWN_PLATFORM_ROLES.includes(role))
  assert.deepEqual(mapLtiRoles([`${ctx}#Administrator`]), [])
})
