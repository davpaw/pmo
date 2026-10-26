import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAdmissionsCriteria, resolveInstitutionPolicyData } from '../src/contracts/front-door-policies.js'
import { createInstitutionSapPolicies, resolveSapThresholds } from '../src/contracts/money-policies.js'
import { PROTECTED_DUTY_PAIRS, resolveDutyMatrix } from '../src/contracts/services-policies.js'
import { resolveConductStandard } from '../src/contracts/campus-policies.js'
import { validatePolicy } from '../src/contracts/policy.js'
import { MODULE_DESIGNS } from '../src/contracts/module-designs.js'

test('institution bootstrap defaults preserve the existing admissions, SAP, duty and conduct decisions', () => {
  const data = resolveInstitutionPolicyData()
  assert.deepEqual(data.admissions, { minGpa: 3 })
  assert.deepEqual(data.sap, { minGpa: 2, minPace: 67 })
  assert.deepEqual(data.dutyMatrix, PROTECTED_DUTY_PAIRS)
  assert.equal(data.conduct.highRiskTermCount, 1)
  assert.ok(data.conduct.riskTerms.includes('unsafe'))
  assert.ok(Object.isFrozen(data) && Object.isFrozen(data.conduct.riskTerms))
})

test('malformed and unknown policy settings are refused rather than ignored or coerced', () => {
  for (const input of [null, [], { version: 2 }, { typo: true }, { sap: null }, { admissions: { minGpa: '3' } }, { conduct: { riskTerms: [''] } }]) assert.throws(() => resolveInstitutionPolicyData(input))
  for (const minGpa of [-1, 4.1, NaN, Infinity]) assert.throws(() => resolveAdmissionsCriteria({ minGpa }))
  assert.throws(() => resolveSapThresholds({ minPace: 101 }))
  assert.deepEqual(resolveSapThresholds({ minGpa: 0, minPace: 0 }), { minGpa: 0, minPace: 0 })
  assert.throws(() => resolveConductStandard({ highRiskTermCount: 0.5 }))
  assert.deepEqual(resolveConductStandard({ riskTerms: ['  Hazing ', 'hazing'] }).riskTerms, ['hazing'])
})

test('an institution duty matrix retains the protected floor and snapshots additional pairs', () => {
  const extra = [['advisor', 'registrar']]
  const matrix = resolveDutyMatrix(extra)
  extra[0][0] = 'changed'
  assert.equal(matrix.length, 4)
  assert.deepEqual(matrix[3], ['advisor', 'registrar'])
  assert.throws(() => resolveDutyMatrix([['advisor', 'registrar'], ['registrar', 'advisor']]))
  assert.throws(() => resolveDutyMatrix([['advisor', 'advisor']]))
  assert.throws(() => resolveDutyMatrix([['', 'advisor']]))
})

test('SAP bootstrap produces valid shared policies using trusted standing and custom thresholds', () => {
  const policies = createInstitutionSapPolicies({ minGpa: 2.7, minPace: 75 })
  assert.deepEqual(policies.map((item) => item.conditions[0].value), [2.7, 75])
  for (const item of policies) {
    assert.deepEqual(validatePolicy(item), [])
    assert.equal(item.appliesWhen, 'conditions_unmet')
    assert.match(item.conditions[0].source.path, /^server\.sap\./)
    assert.equal(item.approverRole, 'financial_aid_reviewer')
  }
})

test('the module design records no longer claim the five implemented policy data gaps', () => {
  assert.equal(JSON.stringify(MODULE_DESIGNS).includes('4.7.10'), false)
})
