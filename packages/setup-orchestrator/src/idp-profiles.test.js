import test from 'node:test'
import assert from 'node:assert/strict'
import { IDP_PROFILES, ROLE_MAP_STYLES, idpProfile } from './idp-profiles.js'

test('the profile list matches the one the platform reads: same ids, role claims and role-map styles', () => {
  assert.deepEqual(
    IDP_PROFILES.map(({ id, roleClaim, roleMapStyle }) => [id, roleClaim || null, roleMapStyle]),
    [['entra-id', 'groups', 'group-id'], ['adfs', 'group', 'group-name'], ['okta', 'groups', 'group-name'], ['google-workspace', null, 'email-or-domain'], ['keycloak', 'groups', 'group-path'], ['oidc', 'groups', 'group-name']],
  )
  for (const profile of IDP_PROFILES) assert.ok(ROLE_MAP_STYLES.includes(profile.roleMapStyle), profile.id)
  assert.equal(idpProfile('nope'), null)
})

test('each profile’s example issuer matches its own pattern', () => {
  for (const profile of IDP_PROFILES) {
    const example = profile.issuerExample.replace('<tenant id>', '0f2a9c1e-3b4d-4e5f-8a6b-7c8d9e0f1a2b')
    assert.match(example, profile.issuerPattern, profile.id)
  }
})
