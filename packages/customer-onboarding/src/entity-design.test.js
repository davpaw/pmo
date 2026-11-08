import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ENTITIES } from './templates.js'
import { ENTITY_SUPPLY } from './beta-entities.js'
import { PMO_PRIVACY_CLASSES } from '../../../src/contracts/pmo-entities.js'
import { PMO_PRIVACY_ORDER, conformanceFor, pmoPrivacyClassFor, summarizeConformance } from '../../../src/contracts/entity-design.js'

// The conformance report over the real onboarding templates (step 3.9.1). The numbers change as step 3.9.3 retrofits
// the templates, so these tests check that every entity and column is scored and that the report is honest, not what
// the baseline was.
const score = () => Object.keys(ENTITIES).map((name) => conformanceFor({ id: name, entity: ENTITIES[name], supply: ENTITY_SUPPLY[name], provided: [] }))
const script = fileURLToPath(new URL('../../../scripts/validate-entity-design.mjs', import.meta.url))
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })

test('every template entity and every column is scored, and every entity has an owner and a source', () => {
  const reports = score()
  assert.equal(reports.length, Object.keys(ENTITIES).length)
  for (const report of reports) {
    assert.equal(report.columns.length, ENTITIES[report.id].columns.length, report.id)
    assert.ok(report.owner && report.source, `${report.id} has no supply entry (owner and source)`)
    assert.deepEqual(report.businessKeys, ENTITIES[report.id].key, report.id)
  }
})

test('with no envelope stored, every stored entity is missing the required envelope items, and only the items that can exist', () => {
  for (const report of score()) {
    assert.ok(report.envelope.requiredMissing.length > 0, report.id)
    for (const required of ['internalId', 'businessKeys', 'createdAt', 'version', 'lifecycle', 'supersedes']) assert.ok(report.envelope.requiredMissing.includes(required), `${report.id} ${required}`)
    if (report.supply === 'import') assert.ok(report.envelope.requiredMissing.includes('sourceRecordId'), report.id)
  }
})

test('a column with a fixed list of values counts as having a vocabulary, and a free-text status does not', () => {
  const reports = score()
  const column = (entity, id) => reports.find((report) => report.id === entity).columns.find((item) => item.id === id)
  assert.equal(column('students', 'status').expectsVocabulary, true)
  assert.equal(column('students', 'status').hasVocabulary, Boolean(ENTITIES.students.columns.find((item) => item.id === 'status').oneOf))
  assert.equal(column('charges', 'kind').hasVocabulary, true)
  assert.equal(column('charges', 'amount').moneyAsDecimal, true)
})

test('the summary adds up', () => {
  const reports = score()
  const summary = summarizeConformance(reports)
  assert.equal(summary.entities, Object.keys(ENTITIES).length)
  assert.equal(summary.columns, reports.reduce((sum, report) => sum + report.columns.length, 0))
  assert.ok(summary.vocabularyExpectedWithVocabulary <= summary.vocabularyExpected)
  assert.ok(summary.columnsMissingRequired <= summary.columns)
  assert.equal(summary.conformingEntities, reports.filter((report) => report.conforming).length)
})

test('the script reads the baseline with exit 0, enforces with exit 1 until every entity conforms, and refuses an unknown entity', () => {
  const plain = run('--summary')
  assert.equal(plain.status, 0, plain.stderr)
  assert.match(plain.stdout, /entities, \d+ columns/)
  const summary = summarizeConformance(score())
  const enforced = run('--summary', '--enforce')
  assert.equal(enforced.status, summary.conformingEntities < summary.entities ? 1 : 0)
  const unknown = run('--entity', 'not_an_entity')
  assert.equal(unknown.status, 2)
  assert.match(unknown.stderr, /No entity named/)
  const json = JSON.parse(run('--json').stdout)
  assert.equal(json.entities.length, Object.keys(ENTITIES).length)
  const one = run('--entity', 'holds')
  assert.match(one.stdout, /^holds \(import;/m)
  assert.match(one.stdout, /- student_id: missing /)
})

test('the standard\'s privacy order has exactly the classes the PMO public metadata defines, and adopting it cannot widen any of them', () => {
  assert.deepEqual([...PMO_PRIVACY_ORDER].sort(), [...PMO_PRIVACY_CLASSES].sort())
  for (const declared of PMO_PRIVACY_CLASSES) {
    for (const classification of ['public', 'identity', 'sensitive', 'restricted', undefined]) {
      assert.ok(PMO_PRIVACY_ORDER.indexOf(pmoPrivacyClassFor(classification, declared)) <= PMO_PRIVACY_ORDER.indexOf(declared), `${classification}/${declared}`)
    }
  }
})
