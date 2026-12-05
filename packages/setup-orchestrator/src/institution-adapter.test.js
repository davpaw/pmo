import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionSetupAdapter, INSTITUTION_SETUP_ENV } from './institution-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
const configured = { selectedModules: ['institution'], answers: { institution_id: 'college-a', institution_display_name: 'College A', institution_store_review: 'confirmed' } }
test('setup records immutable public identity, store review and environment-only mapping ownership without credentials', () => {
 assert.equal(getNextSetupPrompt({ selectedModules: ['institution'] }, [institutionSetupAdapter]).id, 'institution_id')
 assert.deepEqual(institutionSetupAdapter.validate(configured), [])
 assert.deepEqual(institutionSetupAdapter.getPrompts(configured), [])
 const installed = institutionSetupAdapter.install(configured)
 assert.deepEqual(installed.resources.institution, { id: 'college-a', displayName: 'College A' })
 assert.deepEqual(installed.resources.credentialReferences, {})
 assert.deepEqual(installed.resources.envKeys, [...INSTITUTION_SETUP_ENV])
 assert.match(installed.resources.instructions, /Never edit or delete the binding/)
 assert.match(installed.resources.instructions, /credential references and rotation/)
 for (const answers of [{}, { ...configured.answers, institution_id: '../college' }, { ...configured.answers, institution_store_review: 'no' }]) assert.ok(institutionSetupAdapter.install({ answers }).errors.length)
 const detected = institutionSetupAdapter.detect({ env: { HIGHERED_INSTITUTION_ID: 'college-a', HIGHERED_INSTITUTION_NAME: 'College A', PLATFORM_OIDC_ROLE_MAP_JSON: '{PRIVATE-MAPPING-CANARY}' } })
 assert.equal(detected.detections.institutionIdentityPresent, true)
 assert.equal(detected.detections.roleMapEnvironmentPresent, true)
 assert.doesNotMatch(JSON.stringify(detected), /PRIVATE-MAPPING-CANARY/)
 const main = readFileSync(new URL('./main.js', import.meta.url), 'utf8')
 assert.match(main, /selectedModules: \['institution', 'catalog'\]/)
 assert.match(main, /const adapters = \[institutionSetupAdapter,/)
})
