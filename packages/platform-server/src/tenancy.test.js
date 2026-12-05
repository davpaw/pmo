import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { STORAGE_KEY_PATTERN } from './file-storage.js'
import { MIGRATIONS } from './postgres-storage.js'
import { TENANCY, TENANCY_MARKER } from './tenancy.js'

const here = new URL('.', import.meta.url)
const read = (name) => fs.readFileSync(new URL(name, here), 'utf8')
const sources = fs.readdirSync(here).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js') && name !== 'tenancy.js')
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1')

test('the decision is one deployment per college, with a consequence stated for storage, identity, audit, upgrades, operations and isolation', () => {
  assert.equal(TENANCY.model, 'one-deployment-per-college')
  assert.deepEqual(Object.keys(TENANCY.consequences).sort(), ['audit', 'identity', 'isolation', 'operations', 'storage', 'upgrades'])
  for (const [concern, text] of Object.entries(TENANCY.consequences)) assert.ok(text.length > 60, concern)
  assert.match(TENANCY.consequences.storage, /never share/)
  assert.match(TENANCY.consequences.upgrades, /platform:migrate/)
  assert.match(TENANCY.consequences.identity, /PLATFORM_OIDC/)
  assert.ok(TENANCY.notInTheBeta.length >= 3)
  assert.ok(Object.isFrozen(TENANCY) && Object.isFrozen(TENANCY.consequences))
})

test('the files where tenancy matters say so: the stores, the database choice and sign-in', () => {
  for (const name of ['file-storage.js', 'postgres-storage.js', 'storage-select.js', 'sign-in-setup.js', 'institution-binding.js']) {
    assert.ok(read(name).includes(TENANCY_MARKER), `${name} must carry "${TENANCY_MARKER}"`)
  }
})

test('domain stores and routing have no tenant dimension; policy applicability has a single-institution namespace', () => {
  const offenders = []
  for (const name of sources) {
    let code = withoutComments(read(name))
    // 1.2.3's catalog namespace is not a tenancy key: configuration rejects
    // multiple institutions, and stores/identity/routing remain unchanged.
    if (name === 'policy-catalog.js') code = code.replaceAll(/\binstitutionId\b/g, 'policyNamespace')
    if (name === 'api.js') code = code.split('\n').map((line) => line.includes("'/v1/platform/policy-catalog/") ? line.replaceAll(/\binstitutionId\b/g, 'policyNamespace') : line).join('\n')
    // 7.5.1 binds the entire deployment once. These exact schema/validation tokens
    // do not add an institution parameter to any domain record, route or SQL table.
    if (name === 'institution-binding.js') code = code.replaceAll(/\b(?:institutionIdentity|validateInstitutionIdentity|INSTITUTION_IDENTITY_VERSION|INSTITUTION_IDENTITY_REQUIRED)\b/g, 'deploymentBinding')
    const hit = /tenant|institution_?id|college_?id|consortium/i.exec(code)
    if (hit) offenders.push(`${name}: ${hit[0]}`)
  }
  assert.deepEqual(offenders, [], 'a half-built multi-college idea: decide it for GA and update tenancy.js instead')
  assert.match(TENANCY.policyApplicability, /exactly one configured institution/)
  assert.match(TENANCY.consequences.storage, /checks that global identity/)
})

test('a storage key cannot carry a tenant prefix, and the database tables have no tenant column', () => {
  for (const key of ['college-a/ledger', 'college-a:ledger', '../other-college/ledger', 'a b']) assert.equal(STORAGE_KEY_PATTERN.test(key), false, key)
  for (const migration of MIGRATIONS) assert.doesNotMatch(migration.sql, /tenant|college|institution/i, migration.id)
})
