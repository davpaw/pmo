import test from 'node:test'
import assert from 'node:assert/strict'
import { checkDictionaryFieldDrift, dictionaryGovernanceReport } from './dictionary-governance.js'

const dictionary = {
  version: 3,
  entities: [{
    id: 'student', kind: 'delivered', owner: 'registrar', description: 'A student definition.', attributes: [
        { name: 'student_id', type: 'string', cardinality: 'one', description: 'Stable identifier.', classification: 'identity', personalData: true, authority: 'student information system', retention: 'P7Y' },
        { name: 'secret_note', type: 'string', cardinality: 'optional', description: 'Optional note.', classification: 'public', personalData: false, authority: 'student information system', retention: 'P7Y' },
    ],
      module: 'student-records', workspace: 'academic', title: 'Student', status: 'approved', version: 1,
      source: 'student information system', supply: 'import', holdsPersonalData: true, changesOverTime: true, businessKeys: ['student_id'],
  }],
}

test('field drift names undocumented fields and accepts only tracked legacy gaps', () => {
  const usages = [
    { entityId: 'student', field: 'student_id', location: 'records.js:10' },
    { entityId: 'student', field: 'legacy_flag', location: 'records.js:11' },
    { entityId: 'student', field: 'new_attribute', location: 'records.js:12' },
  ]
  const result = checkDictionaryFieldDrift(dictionary, usages, {
    legacyGaps: [{ entityId: 'student', field: 'legacy_flag', owner: 'registrar', dueDate: '2027-01-31' }],
  })
  assert.equal(result.ok, false)
  assert.match(result.errors[0].message, /new_attribute/)
  assert.equal(result.warnings[0].owner, 'registrar')
  assert.equal(result.warnings[0].dueDate, '2027-01-31')
  const untracked = checkDictionaryFieldDrift(dictionary, [usages[1]], { legacyGaps: [{ entityId: 'student', field: 'legacy_flag' }] })
  assert.equal(untracked.ok, false)
  assert.equal(untracked.errors[0].code, 'legacy-gap-untracked')
})

test('governance report lists missing owners, descriptions, classifications and legacy remediation without record data', () => {
  const source = structuredClone(dictionary)
  source.entities[0].owner = ''
  source.entities[0].attributes[1].description = ''
  source.entities[0].attributes[1].classification = ''
  source.entities.push({ id: 'course', kind: 'delivered', description: '', attributes: [{ name: 'label', description: '', classification: '' }] })
  const report = dictionaryGovernanceReport(source, {
    generatedAt: '2026-11-28T12:00:00.000Z',
    legacyGaps: [{ entityId: 'student', field: 'legacy_flag', owner: 'registrar', dueDate: '2027-01-31' }],
  })
  assert.equal(report.dictionaryVersion, 3)
  assert.deepEqual(report.counts, {
    'legacy-undocumented-field': 1,
    'missing-attribute-description': 2,
    'missing-classification': 2,
    'missing-entity-description': 1,
    'missing-owner': 2,
  })
  assert.ok(report.findings.some((item) => item.code === 'legacy-undocumented-field' && item.owner === 'registrar' && item.dueDate === '2027-01-31'))
  assert.doesNotMatch(JSON.stringify(report), /record-value|student@example/)
})
