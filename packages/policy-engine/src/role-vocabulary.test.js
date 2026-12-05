import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CANONICAL_ROLE_DEFINITIONS, ROLE_SOURCE_MAPPINGS, canonicalRoleIdsFor } from '../../../src/contracts/pilot-roles.js'
import { MODULE_DESIGNS } from '../../../src/contracts/module-designs.js'
import { ROLE_PROFILES } from './role-policies.js'

const sorted = (values) => [...new Set(values)].sort()
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('vocabulary covers every design, pilot, platform and demo source name', () => {
  // Read the two external registries as data. No dependency from this shared
  // package to a server or UI package is introduced. Each parser asserts that
  // it found the expected declaration before comparing the complete inventory.
  const directory = source('../../ui-kernel/src/roles.js').match(/export const ROLE_DIRECTORY = Object.freeze\(\{([\s\S]*?)\n\}\)/)?.[1]
  assert.ok(directory, 'pilot role directory declaration')
  const pilotNames = [...directory.matchAll(/id: '([^']+)'/g)].map((match) => match[1])
  assert.ok(pilotNames.length > 0)
  const auth = source('../../platform-server/src/auth.js')
  const workspace = auth.match(/export const WORKSPACE_ACCESS_BY_ROLE = Object.freeze\(\{([\s\S]*?)\n\}\)/)?.[1]
  const platform = auth.match(/export const PLATFORM_ROLES = Object.freeze\(\{([\s\S]*?)\n\}\)/)?.[1]
  assert.ok(workspace && platform, 'platform role registry declarations')
  const platformNames = [...workspace.matchAll(/^  (?:'([^']+)'|([a-z_]+)): /gm)].map((match) => match[1] || match[2])
  platformNames.push(...[...platform.matchAll(/: '([^']+)'/g)].map((match) => match[1]))
  const designNames = []
  const collect = (value) => {
    if (!value || typeof value !== 'object') return
    for (const [key, item] of Object.entries(value)) {
      if (key === 'persona') designNames.push(...(typeof item === 'string' ? [item] : [item.primary, ...item.also]))
      if (key === 'actsAs') designNames.push(...item)
      collect(item)
    }
  }
  collect(MODULE_DESIGNS)
  const legacy = ['housing-staff', 'dining-staff', 'parking-office', 'safety-officer', 'employee', 'admitted-student']
  assert.ok(designNames.every(name => !legacy.includes(name)))
  assert.deepEqual(sorted(Object.keys(ROLE_SOURCE_MAPPINGS.design)), sorted([...designNames, ...legacy]))
  assert.deepEqual(sorted(Object.keys(ROLE_SOURCE_MAPPINGS.pilot)), sorted(pilotNames))
  assert.deepEqual(sorted(Object.keys(ROLE_SOURCE_MAPPINGS.platform)), sorted(platformNames))
  assert.deepEqual(sorted(Object.keys(ROLE_SOURCE_MAPPINGS.demo)), sorted(ROLE_PROFILES.map((item) => item.role)))
})

test('every mapping has known distinct targets and an explicit interpretation', () => {
  const known = new Set(CANONICAL_ROLE_DEFINITIONS.map((item) => item.id))
  assert.equal(known.size, CANONICAL_ROLE_DEFINITIONS.length)
  for (const entry of CANONICAL_ROLE_DEFINITIONS) assert.ok(entry.purpose.trim())
  for (const table of Object.values(ROLE_SOURCE_MAPPINGS)) for (const entry of Object.values(table)) {
    assert.ok(entry.canonicalRoles.length)
    assert.equal(new Set(entry.canonicalRoles).size, entry.canonicalRoles.length)
    assert.ok(entry.canonicalRoles.every((id) => known.has(id)))
    assert.ok(['identity', 'alias', 'experience', 'persona'].includes(entry.relation))
    assert.ok(entry.reason.trim())
  }
})

test('all eight personas carry canonical metadata while keeping persona identity and status', () => {
  assert.equal(ROLE_PROFILES.length, 8)
  const expected = {
    guest: ['guest'], recruit: ['prospect'], enrollee: ['applicant'],
    'student-full': ['student'], 'student-part': ['student'], staff: ['staff'],
    educator: ['educator'], 'institution-admin': ['institution-admin'],
  }
  for (const profile of ROLE_PROFILES) {
    assert.deepEqual(profile.canonicalRoles, expected[profile.role])
    assert.equal(profile.id, `portal.role.${profile.role}`)
    assert.ok(Object.isFrozen(profile.canonicalRoles))
  }
})

test('a shared screen does not collapse independent permission roles', () => {
  assert.deepEqual(canonicalRoleIdsFor('pilot', 'admissions'), ['admissions-reader', 'admissions-director'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'admissions-reader'), ['admissions-reader'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'admissions-director'), ['admissions-director'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'safety-lead'), ['safety-lead'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'safety-responder'), ['safety-responder'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'registrar'), ['registrar'])
  assert.deepEqual(canonicalRoleIdsFor('pilot', 'registrar'), ['registrar', 'policy-reviewer'])
  assert.deepEqual(canonicalRoleIdsFor('pilot', 'admin'), ['operations-manager'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'institution-admin'), ['institution-admin'])
  assert.deepEqual(canonicalRoleIdsFor('pilot', 'access-admin'), ['access-admin'])
  assert.equal(ROLE_SOURCE_MAPPINGS.platform.service.canonicalRoles[0], 'service')
  assert.equal(CANONICAL_ROLE_DEFINITIONS.find((item) => item.id === 'service').kind, 'service')
})

test('lookup requires a known source/name, resists prototype names and returns detached values', () => {
  for (const [origin, name] of [['missing', 'student'], ['pilot', 'missing'], ['__proto__', 'student'], ['demo', '__proto__'], ['platform', 'constructor'], ['pilot', 'toString']]) {
    assert.deepEqual(canonicalRoleIdsFor(origin, name), [])
  }
  const roles = canonicalRoleIdsFor('demo', 'student-full')
  roles.push('institution-admin')
  assert.deepEqual(canonicalRoleIdsFor('demo', 'student-full'), ['student'])
  assert.ok(Object.isFrozen(ROLE_SOURCE_MAPPINGS.design['housing-staff'].canonicalRoles))
})

test('legacy design lookups stay source-qualified and cannot add runtime authority', () => {
  const aliases = { 'housing-staff': 'housing-coordinator', 'dining-staff': 'dining-manager', 'parking-office': 'parking-manager', 'safety-officer': 'safety-responder', employee: 'staff', 'admitted-student': 'applicant' }
  for (const [oldName, canonical] of Object.entries(aliases)) {
    assert.deepEqual(canonicalRoleIdsFor('design', oldName), [canonical])
    assert.deepEqual(canonicalRoleIdsFor('design', canonical), [canonical])
    assert.deepEqual(canonicalRoleIdsFor('platform', oldName), [])
    assert.deepEqual(canonicalRoleIdsFor('pilot', oldName), [])
  }
  assert.deepEqual(ROLE_SOURCE_MAPPINGS.design['admitted-student'].context, { lifecycleStatus: 'admitted' })
  assert.ok(Object.isFrozen(ROLE_SOURCE_MAPPINGS.design['admitted-student'].context))
  assert.deepEqual(canonicalRoleIdsFor('platform', 'staff'), ['staff'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'safety-responder'), ['safety-responder'])
  assert.deepEqual(canonicalRoleIdsFor('platform', 'safety-lead'), ['safety-lead'])
})
