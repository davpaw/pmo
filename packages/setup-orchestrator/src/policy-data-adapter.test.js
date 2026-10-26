import test from 'node:test'
import assert from 'node:assert/strict'
import { policyDataSetupAdapter as adapter } from './policy-data-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, assessSetupReadiness, installSetupModules } from './setup-run.js'

const answers = { institution_policy_file: '/srv/highered/policy-rules.json', institution_policy_json: '{"admissions":{"minGpa":3.4},"sap":{"minGpa":2.5},"dutyMatrix":[["advisor","registrar"]],"conduct":{"riskTerms":["hazing"]}}', institution_policy_approved: 'yes' }
const fresh = () => createSetupRun({ selectedModules: [adapter.id] })

test('setup asks for location, policy data and office approval; it validates and exports installation instructions', () => {
  let run = fresh()
  const asked = []
  for (let prompt = getNextSetupPrompt(run, [adapter]); prompt; prompt = getNextSetupPrompt(run, [adapter])) {
    asked.push(prompt.id)
    const result = answerSetupPrompt(run, { promptId: prompt.id, value: answers[prompt.id] })
    assert.deepEqual(result.errors, [])
    run = result.run
  }
  assert.deepEqual(asked, Object.keys(answers))
  assert.deepEqual(adapter.validate(run), [])
  const result = adapter.install(run)
  assert.equal(result.resources.env.HIGHERED_INSTITUTION_POLICY_FILE, answers.institution_policy_file)
  assert.equal(result.resources.policyData.sap.minGpa, 2.5)
  assert.equal(result.resources.policyData.conduct.riskTerms[0], 'hazing')
  assert.match(result.resources.changes, /reviewed policy lifecycle/)
  assert.equal(result.resources.connectionState, 'configured_not_activated')
})

test('invalid policy JSON, unknown fields and missing owner approval prevent installation', () => {
  for (const changes of [{ institution_policy_json: '{' }, { institution_policy_json: '{"sap":{"minGpa":10}}' }, { institution_policy_json: '{"secret":"value"}' }, { institution_policy_approved: 'no' }, { institution_policy_file: '' }]) {
    const run = { ...fresh(), answers: { ...answers, ...changes } }
    assert.ok(adapter.validate(run).length)
    assert.ok(adapter.install(run).errors.length)
  }
})
