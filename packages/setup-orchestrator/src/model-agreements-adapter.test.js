import test from 'node:test'
import assert from 'node:assert/strict'

import { MODEL_AGREEMENT_ENV_PROMPTS, MODEL_AGREEMENT_REVIEW_GUIDE, isReviewDate, modelAgreementsSetupAdapter } from './model-agreements-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, assessSetupReadiness, createSetupRun, installSetupModules, selectSetupModule, setModuleConfiguration } from './setup-run.js'

const AT = '2026-12-04T10:00:00Z'
const adapters = [modelAgreementsSetupAdapter]
const fresh = () => selectSetupModule(createSetupRun({ selectedModules: ['model-agreements'], createdAt: AT }), { moduleId: 'model-agreements' }).run
const answerAll = (answers) => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, adapters); prompt; prompt = getNextSetupPrompt(run, adapters)) {
    asked.push(prompt.id)
    const result = answerSetupPrompt(run, { promptId: prompt.id, value: answers[prompt.id], at: AT })
    assert.deepEqual(result.errors, [], prompt.id)
    run = result.run
  }
  return { asked, run: setModuleConfiguration(run, { moduleId: 'model-agreements', config: modelAgreementsSetupAdapter.buildConfig(run), at: AT }).run }
}
const install = (run) => installSetupModules(assessSetupReadiness(run, { adapters, at: AT }).run, { adapters, at: AT })

test('each provider is asked whether it has an agreement, and only a signed one is asked for its record and review date', () => {
  const { asked, run } = answerAll({
    model_primary_agreement: 'yes', model_primary_agreement_reference: 'agreement://northstar/vendor/primary-2026', model_primary_agreement_review: '2027-06-30',
    model_backup_agreement: 'no',
  })
  assert.deepEqual(asked, ['model_primary_agreement', 'model_primary_agreement_reference', 'model_primary_agreement_review', 'model_backup_agreement'])
  const installed = install(run)
  assert.deepEqual(installed.errors, [])
  const { resources } = installed.run.moduleInstallations['model-agreements']
  assert.equal(resources.agreements.primary.reference, 'agreement://northstar/vendor/primary-2026')
  assert.equal(resources.agreements.primary.reviewBy, '2027-06-30')
  assert.match(resources.agreements.primary.freeText, /review date/)
  assert.equal(resources.agreements.backup.reference, null)
  assert.match(resources.agreements.backup.freeText, /Never sent/)
  assert.equal(resources.reviewGuide, MODEL_AGREEMENT_REVIEW_GUIDE)
  assert.deepEqual(resources.envKeys, Object.keys(MODEL_AGREEMENT_ENV_PROMPTS))
})

test('a bad review date or a key entered as a reference is refused, and the value is not repeated', () => {
  const key = 'sk-live-ABCDEFGH12345678'
  const { run } = answerAll({ model_primary_agreement: 'yes', model_primary_agreement_reference: 'agreement://northstar/primary', model_primary_agreement_review: '2027-02-30', model_backup_agreement: 'no' })
  assert.match(modelAgreementsSetupAdapter.validate(run).join(' '), /primary model agreement review date must be a YYYY-MM-DD date/)
  const typed = answerSetupPrompt(fresh(), { promptId: 'model_primary_agreement', value: 'yes', at: AT }).run
  const result = answerSetupPrompt(typed, { promptId: 'model_primary_agreement_reference', value: key, at: AT })
  const findings = result.run ? modelAgreementsSetupAdapter.validate(setModuleConfiguration(result.run, { moduleId: 'model-agreements', config: modelAgreementsSetupAdapter.buildConfig(result.run), at: AT }).run) : result.errors
  assert.ok(findings.length)
  assert.equal(JSON.stringify(findings).includes(key), false)
})

test('review dates are real calendar days, and detection reports key names only', () => {
  assert.equal(isReviewDate('2028-02-29'), true)
  for (const value of ['2027-02-29', '2027-6-30', 'soon', '']) assert.equal(isReviewDate(value), false, value)
  const seen = modelAgreementsSetupAdapter.detect({ env: { HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://never-reported' } })
  assert.deepEqual(seen.detections.modelAgreementEnvKeysPresent, ['HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE'])
  assert.equal(JSON.stringify(seen).includes('never-reported'), false)
})
