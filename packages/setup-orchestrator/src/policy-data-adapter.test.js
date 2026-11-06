import test from 'node:test'
import assert from 'node:assert/strict'
import { policyDataSetupAdapter as adapter } from './policy-data-adapter.js'
import { getNextSetupPrompt } from './catalog-adapter.js'
import { answerSetupPrompt, createSetupRun, assessSetupReadiness, installSetupModules } from './setup-run.js'

const answers = { institution_policy_file: '/srv/highered/policy-rules.json', institution_policy_json: '{"admissions":{"minGpa":3.4},"sap":{"minGpa":2.5},"dutyMatrix":[["advisor","registrar"]],"conduct":{"riskTerms":["hazing"]}}', institution_policy_approved: 'yes' }
const fresh = () => createSetupRun({ selectedModules: [adapter.id] })

test('installation keeps flattened legacy settings and canonical policy data in agreement', () => {
  const data = { reviewCadence: { intervalDays: 180, graceDays: 7 }, campusRules: { fine: { lateAfterDays: 14, lateFeePct: 10 } } }
  for (const config of [
    { reference: '/srv/policy.json', approved: true, data },
    { reference: '/srv/policy.json', approved: true, data: {}, ...data },
  ]) {
    const { resources } = adapter.install({ moduleConfig: { [adapter.id]: config } })
    assert.deepEqual(resources.reviewCadence, data.reviewCadence)
    assert.deepEqual(resources.campusRules.fine, data.campusRules.fine)
    assert.deepEqual(resources.reviewCadence, resources.policyData.reviewCadence)
    assert.deepEqual(resources.campusRules, resources.policyData.campusRules)
  }
})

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

test('the maximum timeframe, counter requirements and renewal terms are recorded as policy data with their limits and no secret', () => {
  const sap = { minGpa: 2, minPace: 67, maxAttemptedCredits: 150, requirements: [{ id: 'major-gpa', label: 'Major GPA', source: { kind: 'counter', metric: 'gpa', counterId: 'major-gpa' }, operator: 'gte', value: 2 }], renewalTerms: { Scholarship: { minGpa: 3 } } }
  let run = fresh()
  for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ sap }) })) run = answerSetupPrompt(run, { promptId, value }).run
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.policyData.sap.maxAttemptedCredits, 150)
  assert.equal(resources.policyData.sap.requirements[0].id, 'major-gpa')
  assert.equal(resources.policyData.sap.renewalTerms.Scholarship.minGpa, 3)
  assert.deepEqual(resources.limits.sap.maxAttemptedCredits, { min: 1, max: 1000 })
  assert.match(resources.credentials, /No credential is required/)
  for (const bad of [{ ...sap, maxAttemptedCredits: 0 }, { ...sap, maxAttemptedCredits: 5000 }, { ...sap, requirements: [{ ...sap.requirements[0], id: 'gpa' }] }, { ...sap, renewalTerms: { __proto__: null, constructor: { minGpa: 1 } } }]) {
    let attempt = fresh()
    for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ sap: bad }) })) attempt = answerSetupPrompt(attempt, { promptId, value }).run
    assert.notDeepEqual(adapter.validate(attempt), [], JSON.stringify(bad))
  }
})

test('the access review cadence is recorded inside its limits in the server policy file, with no secret', () => {
  let run = fresh()
  for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ reviewCadence: { intervalDays: 180, graceDays: 7 } }) })) run = answerSetupPrompt(run, { promptId, value }).run
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.deepEqual(resources.reviewCadence, { intervalDays: 180, graceDays: 7 })
  assert.deepEqual(resources.policyData.reviewCadence, resources.reviewCadence)
  assert.match(resources.deployment, /including reviewCadence and campusRules/)
  assert.deepEqual(resources.limits.review.intervalDays, { min: 30, max: 365 })
  assert.deepEqual(resources.limits.review.graceDays, { min: 0, max: 30 })
  assert.match(resources.credentials, /No credential is required/)
  // The cadence is optional: leaving it out records the defaults.
  const plain = answerSetupPrompt(answerSetupPrompt(answerSetupPrompt(fresh(), { promptId: 'institution_policy_file', value: answers.institution_policy_file }).run, { promptId: 'institution_policy_json', value: '{}' }).run, { promptId: 'institution_policy_approved', value: 'yes' }).run
  assert.deepEqual(adapter.install(plain).resources.reviewCadence, { intervalDays: 90, graceDays: 14 })
  for (const bad of [{ intervalDays: 10 }, { intervalDays: 400 }, { graceDays: -1 }, { graceDays: 31 }, { intervalDays: 60.5 }, { surprise: 1 }]) {
    let attempt = fresh()
    for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ reviewCadence: bad }) })) attempt = answerSetupPrompt(attempt, { promptId, value }).run
    assert.notDeepEqual(adapter.validate(attempt), [], JSON.stringify(bad))
  }
})

test('the campus rules are recorded inside their limits in the server policy file, with no secret', () => {
  let run = fresh()
  const campusRules = { roommate: { minScore: 70 }, fine: { lateAfterDays: 14, lateFeePct: 10 }, disclosure: { validHours: 24 }, moderation: { reviewAfterReports: 5 } }
  for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ campusRules }) })) run = answerSetupPrompt(run, { promptId, value }).run
  assert.deepEqual(adapter.validate(run), [])
  const { resources } = adapter.install(run)
  assert.equal(resources.campusRules.roommate.minScore, 70)
  assert.equal(resources.campusRules.roommate.sleepWeight, 3, 'a field left out keeps its default')
  assert.deepEqual(resources.campusRules.fine, { lateAfterDays: 14, lateFeePct: 10 })
  assert.deepEqual(resources.campusRules.disclosure, { validHours: 24 })
  assert.deepEqual(resources.campusRules.moderation, { reviewAfterReports: 5 })
  assert.deepEqual(resources.policyData.campusRules, resources.campusRules)
  assert.deepEqual(resources.limits.campus.fine.lateAfterDays, { min: 7, max: 90 })
  assert.deepEqual(resources.limits.campus.moderation.reviewAfterReports, { min: 1, max: 10 })
  assert.match(resources.credentials, /No credential is required/)
  for (const bad of [{ fine: { lateAfterDays: 3 } }, { fine: { lateFeePct: 150 } }, { roommate: { minScore: 10 } }, { disclosure: { validHours: 500 } }, { moderation: { reviewAfterReports: 0 } }, { moderation: { surprise: 1 } }, { surprise: {} }]) {
    let attempt = fresh()
    for (const [promptId, value] of Object.entries({ ...answers, institution_policy_json: JSON.stringify({ campusRules: bad }) })) attempt = answerSetupPrompt(attempt, { promptId, value }).run
    assert.notDeepEqual(adapter.validate(attempt), [], JSON.stringify(bad))
  }
})
