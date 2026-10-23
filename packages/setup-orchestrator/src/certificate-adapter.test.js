import test from 'node:test'
import assert from 'node:assert/strict'

import { CERTIFICATE_ROTATION, certificateSetupAdapter } from './certificate-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-10-22T10:00:00Z'
const ANSWERS = { certificate_issuer_name: 'Office of the Registrar, Northstar College', certificate_signing_key_reference: 'vault://northstar/records/certificate-signing-key' }
const answer = (run, promptId, value) => {
  const result = answerSetupPrompt(run, { promptId, value, at: AT })
  assert.deepEqual(result.errors, [], promptId)
  return result.run
}
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['certificate-documents'], createdAt: AT }), { moduleId: 'certificate-documents' }).run
const answered = (answers = ANSWERS) => Object.entries(answers).reduce((run, [id, value]) => answer(run, id, value), fresh())

test('the issuer and then the key reference are asked for', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [certificateSetupAdapter]); prompt; prompt = getNextSetupPrompt(run, [certificateSetupAdapter])) {
    asked.push(prompt.id)
    run = answer(run, prompt.id, ANSWERS[prompt.id])
  }
  assert.deepEqual(asked, ['certificate_issuer_name', 'certificate_signing_key_reference'])
})

test('installing records the issuer, a reference and how the key is replaced, never a key', () => {
  const run = setModuleConfiguration(answered(), { moduleId: 'certificate-documents', config: certificateSetupAdapter.buildConfig(answered()), at: AT }).run
  assert.deepEqual(certificateSetupAdapter.validate(run), [])
  const { resources } = certificateSetupAdapter.install(run)
  assert.equal(resources.issuer, ANSWERS.certificate_issuer_name)
  assert.deepEqual(resources.credentialReferences, { HIGHERED_CERTIFICATE_SIGNING_KEY: ANSWERS.certificate_signing_key_reference })
  assert.deepEqual(resources.rotationGuide, CERTIFICATE_ROTATION)
  assert.deepEqual(resources.envKeys, ['HIGHERED_CERTIFICATE_ISSUER', 'HIGHERED_CERTIFICATE_SIGNING_KEY'])
  assert.match(resources.issuance, /conferred/)
})

test('a raw key is refused and never echoed, and the issuer cannot carry markup', () => {
  const raw = 'f3a9c1d5e7b24680a1b2c3d4e5f60718293a4b5c6d7e8f90'
  const result = answerSetupPrompt(fresh(), { promptId: 'certificate_signing_key_reference', value: raw, at: AT })
  assert.equal(result.run, null)
  assert.equal(JSON.stringify(result).includes(raw), false)
  const bad = answered({ ...ANSWERS, certificate_issuer_name: '<script>x</script>' })
  assert.match(certificateSetupAdapter.validate(bad).join(' '), /Issuer/)
})
