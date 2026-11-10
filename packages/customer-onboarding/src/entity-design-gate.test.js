import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ENTITIES } from './templates.js'
import { describeEntity } from './entity-descriptors.js'
import { fingerprintEntity, runEntityDesignGate } from './entity-design-gate.js'
import { MODULE_OWNED_ENTITY_TEMPLATES } from './module-owned-entity-designs.js'

const script = fileURLToPath(new URL('../../../scripts/validate-entity-design.mjs', import.meta.url))
const clone = (value) => structuredClone(value)
const withEntity = (id, template) => ({ ...ENTITIES, [id]: template })
const gate = (input) => runEntityDesignGate(input)

test('the real onboarding entities pass the gate', () => {
  const result = gate()
  assert.deepEqual(result.problems.map((item) => `${item.path} ${item.message}`), [])
  assert.equal(result.checked.length, Object.keys(ENTITIES).length + Object.keys(MODULE_OWNED_ENTITY_TEMPLATES).length)
})

test('a new entity with no design entry fails and says which rule applies', () => {
  const entities = withEntity('clubs', { title: 'Clubs', key: ['club_id'], columns: [{ id: 'club_id', type: 'string', required: true }] })
  const result = gate({ entities, moduleEntities: {} })
  assert.equal(result.ok, false)
  const [item] = result.problems
  assert.equal(item.entity, 'clubs')
  assert.equal(item.rule, 'undescribed')
  assert.match(item.ruleText, /G-001/)
})

test('a described entity missing the envelope and field metadata fails with each missing item named', () => {
  const entities = withEntity('clubs', { title: 'Clubs', key: ['club_id'], columns: [{ id: 'club_id', type: 'string', required: true }] })
  const bare = { id: 'clubs', fields: [{ id: 'club_id', type: 'string' }] }
  const result = gate({ entities, moduleEntities: {}, describe: (id) => (id === 'clubs' ? bare : describeEntity(id)) })
  const messages = result.problems.filter((item) => item.entity === 'clubs').map((item) => `${item.path}: ${item.message}`)
  for (const item of ['owner', 'source', 'supply', 'businessKeys', 'lifecycle', 'internalId', 'version', 'description', 'classification']) {
    assert.ok(messages.some((message) => message.includes(`${item} is required`)), `${item} is named`)
  }
  assert.ok(result.problems.every((item) => item.ruleText))
})

test('a status column with no vocabulary fails', () => {
  const base = describeEntity('students')
  const descriptor = clone(base)
  const field = descriptor.fields.find((item) => item.id === 'status')
  delete field.vocabulary
  field.type = 'string'
  const result = gate({ describe: (id) => (id === 'students' ? descriptor : describeEntity(id)) })
  const item = result.problems.find((entry) => entry.rule === 'vocabulary')
  assert.ok(item, 'a vocabulary problem is reported')
  assert.equal(item.path, 'students.fields.status')
  assert.match(item.message, /status, kind or type/)
})

test('a vocabulary that is not in the registry fails', () => {
  const descriptor = clone(describeEntity('students'))
  descriptor.fields.find((item) => item.id === 'status').vocabulary = 'no-such-code-set'
  const result = gate({ describe: (id) => (id === 'students' ? descriptor : describeEntity(id)) })
  assert.match(result.problems.find((entry) => entry.rule === 'vocabulary').message, /not in the registry/)
})

test('a money column held as a decimal number of dollars fails, and money with no known currency fails', () => {
  const decimal = clone(describeEntity('charges'))
  decimal.fields.find((item) => item.id === 'amount').type = 'number'
  const a = gate({ describe: (id) => (id === 'charges' ? decimal : describeEntity(id)) })
  assert.match(a.problems.find((entry) => entry.rule === 'money').message, /decimal of dollars/)
  const unitless = clone(describeEntity('charges'))
  unitless.fields.find((item) => item.id === 'amount').unit = 'dollars'
  const b = gate({ describe: (id) => (id === 'charges' ? unitless : describeEntity(id)) })
  assert.match(b.problems.find((entry) => entry.rule === 'money').message, /ISO 4217/)
})

test('an exception needs a reason and an existing entity, holds while the entity is unchanged, and is voided by a change', () => {
  const broken = clone(describeEntity('holds'))
  delete broken.owner
  const describe = (id) => (id === 'holds' ? broken : describeEntity(id))
  const fingerprint = fingerprintEntity(ENTITIES.holds, broken)
  const reason = 'Owner not yet assigned; step 3.9.9 assigns it.'
  const held = gate({ describe, exceptions: { holds: { reason, fingerprint } } })
  assert.equal(held.ok, true)
  assert.deepEqual(held.excepted, ['holds'])
  const changed = clone(broken)
  changed.fields[0].description = 'A changed description of the column.'
  const voided = gate({ describe: (id) => (id === 'holds' ? changed : describeEntity(id)), exceptions: { holds: { reason, fingerprint } } })
  assert.equal(voided.ok, false)
  assert.deepEqual(voided.voided, ['holds'])
  const noReason = gate({ describe, exceptions: { holds: { reason: 'later', fingerprint } } })
  assert.ok(noReason.problems.some((item) => item.rule === 'exception' && /no reason/.test(item.message)))
  const unknown = gate({ exceptions: { ghosts: { reason, fingerprint } } })
  assert.ok(unknown.problems.some((item) => item.rule === 'exception' && /does not exist/.test(item.message)))
})

test('the script runs the gate: exit 0 on the real entities', () => {
  const run = spawnSync(process.execPath, [script, '--gate'], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, /Entity design gate: \d+ entities checked, 0 problems/)
})
