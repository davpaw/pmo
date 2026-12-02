#!/usr/bin/env node
// Check a data dictionary against the dictionary model (step 3.10.1) and the entity design standard (step 3.9.1).
//
//   node scripts/validate-data-dictionary.mjs [dictionary.json] [--entity <id>] [--json] [--warnings] [--strict]
//   node scripts/validate-data-dictionary.mjs --classify <before.json> <after.json> [--upstream]
//   node scripts/validate-data-dictionary.mjs --drift
//   node scripts/validate-data-dictionary.mjs [dictionary.json | --delivered] --layout <entity> [--json]
//
// --layout prints an entity's CSV layout (header row and child files) and its PostgreSQL DDL (step 3.10.15).
// --delivered uses the delivered dictionary of the onboarding entities instead of a file or the built-in sample.
// Masks may be unmasked only for roles the platform knows (KNOWN_PLATFORM_ROLES); others are errors (step 3.10.16).
// With no file it checks a small built-in sample (a person parent, student and section, an address composite and a
// college layer), which keeps the model, the standard and this script honest with each other. It prints each problem
// with the entity or attribute it belongs to, then a summary. --entity prints one entity as resolved, with where each
// attribute came from. --strict turns warnings into failures. --classify compares two versions of an entity
// definition and says whether the change is additive, breaking or refused.
//
// Exit codes: 0 valid (or a change that is not refused); 1 the dictionary has errors (or the change is refused);
// 2 the command line or a file could not be read.
import fs from 'node:fs'
import path from 'node:path'
import { createDictionaryStore, DictionaryStoreError } from '../packages/platform-server/src/dictionary-store.js'
import { checkDictionaryFieldDrift } from '../packages/platform-server/src/dictionary-governance.js'
import { DATA_DICTIONARY_VERSION, classifyChange, csvHeader, postgresDdl, resolveEntity, resolveStorage, validateDictionary } from '../src/contracts/data-dictionary.js'
import { deliveredDictionary } from '../packages/customer-onboarding/src/delivered-dictionary.js'
import { KNOWN_PLATFORM_ROLES } from '../packages/platform-server/src/auth.js'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : null)
const positional = args.filter((item, index) => !item.startsWith('--') && !(index > 0 && ['--entity', '--layout'].includes(args[index - 1])))

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')) } catch (error) {
    console.error(`Could not read ${file} as JSON (${error.code || error.message}).`)
    process.exit(2)
  }
}

if (flag('classify')) {
  const [beforeFile, afterFile] = args.filter((item) => !item.startsWith('--'))
  if (!beforeFile || !afterFile) { console.error('Usage: --classify <before.json> <after.json> [--upstream]'); process.exit(2) }
  const result = classifyChange(readJson(beforeFile), readJson(afterFile), { actor: flag('upstream') ? 'upstream' : 'institution' })
  if (flag('json')) console.log(JSON.stringify(result, null, 2))
  else {
    console.log(`${result.level}`)
    for (const reason of result.reasons) console.log(`  ${reason.level.padEnd(8)} ${reason.path || '(entity)'}  ${reason.code}: ${reason.message}`)
  }
  process.exit(result.level === 'refused' ? 1 : 0)
}

const attr = (name, type, extra = {}) => ({ name, type, cardinality: 'one', description: `The ${name.replace(/_/g, ' ')} of the record.`, classification: 'public', personalData: false, authority: 'source system', retention: 'P7Y', ...extra })
const personal = (name, type, extra = {}) => attr(name, type, { classification: 'identity', personalData: true, ...extra })
const part = (name, type, extra = {}) => ({ name, type, cardinality: 'optional', description: `The ${name.replace(/_/g, ' ')} of an address.`, classification: 'sensitive', personalData: true, ...extra })
const entity = (id, extra = {}) => ({ id, kind: 'delivered', module: 'people', workspace: 'student-services', title: id.replace(/_/g, ' '), description: `The ${id.replace(/_/g, ' ')} entity.`, status: 'approved', version: 1, ...extra })

const SAMPLE = {
  version: DATA_DICTIONARY_VERSION,
  namespace: 'x_sample_',
  types: [{
    id: 'address', title: 'Postal address', description: 'A postal address with its type, effective dates and a preferred flag.',
    parts: [part('address_type', 'string', { cardinality: 'one' }), part('line1', 'string', { cardinality: 'one' }), part('locality', 'string', { cardinality: 'one' }), part('country', 'string', { cardinality: 'one', pattern: '^[A-Z]{2}$' }), part('valid_from', 'date'), part('valid_to', 'date'), part('preferred', 'boolean')],
  }],
  entities: [
    entity('person', {
      abstract: true, owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: true, changesOverTime: true, businessKeys: ['person_id'],
      attributes: [personal('person_id', 'string'), personal('first_name', 'string'), personal('last_name', 'string'), personal('email', 'email', { cardinality: 'optional' }),
        attr('addresses', 'composite', { composite: 'address', cardinality: 'many', maxItems: 5, effectiveDating: true, preferredRule: 'at-most-one', ordering: 'preferred-first', classification: 'sensitive', personalData: true, authority: 'person', protection: { kind: 'encrypt', algorithm: 'AES-256-GCM', keyRef: 'vault://sample/column-keys/people', mask: { rule: 'full', unmaskedFor: ['registrar'] } } })],
    }),
    entity('student', { extends: 'person', module: 'student-records', workspace: 'academic', attributes: [personal('program_code', 'string'), { name: 'email', tightens: true, cardinality: 'one' }] }),
    entity('section', {
      module: 'catalog', workspace: 'academic', owner: 'registrar', source: 'student information system', supply: 'import', holdsPersonalData: false, changesOverTime: true, businessKeys: ['section_id'],
      attributes: [attr('section_id', 'string'), attr('delivery_mode', 'code', { vocabulary: 'delivery-mode' }), attr('capacity', 'integer', { cardinality: 'optional', min: 0 })],
    }),
    entity('x_sample_alumnus', { kind: 'descendant', extends: 'student', module: 'student-records', attributes: [personal('x_sample_class_year', 'integer', { cardinality: 'optional' })] }),
  ],
  extensions: [],
}

if (flag('drift')) {
  const storage = new Map()
  const store = createDictionaryStore({ storage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  } })
  store.load(SAMPLE)
  const normal = checkDictionaryFieldDrift(SAMPLE, [{ entityId: 'section', field: 'section_id', location: 'dictionary drift probe' }])
  const legacy = checkDictionaryFieldDrift(SAMPLE, [{ entityId: 'section', field: 'legacy_flag', location: 'dictionary drift probe' }], {
    legacyGaps: [{ entityId: 'section', field: 'legacy_flag', owner: 'registrar', dueDate: '2027-01-31' }],
  })
  let writeRejected = false
  try {
    store.writeRecord('section', { section_id: 'sample', undocumented_field: 'do-not-print' })
  } catch (error) {
    writeRejected = error instanceof DictionaryStoreError && error.code === 'RECORD_INVALID' && error.message.includes('undocumented_field')
  }
  const drift = checkDictionaryFieldDrift(SAMPLE, [{ entityId: 'section', field: 'undocumented_field', location: 'dictionary drift probe' }])
  if (!normal.ok || !legacy.ok || legacy.warnings[0]?.owner !== 'registrar' || !writeRejected || drift.ok || !drift.errors[0]?.message.includes('undocumented_field')) {
    console.error('Dictionary drift gate failed: new undocumented fields must be named and rejected; legacy gaps need an owner and due date.')
    process.exit(1)
  }
  console.log('Dictionary drift gate passed: described fields resolve; new undocumented fields are named and rejected; legacy gaps are warnings with owner and due date.')
  process.exit(0)
}

const source = flag('delivered') ? deliveredDictionary() : positional[0] ? readJson(positional[0]) : SAMPLE
const layoutOf = value('layout')
if (layoutOf) {
  const storage = resolveStorage(source, layoutOf)
  if (!storage.ok || !storage.csv) {
    for (const item of storage.problems) console.error(`ERROR  ${item.path}  ${item.code}: ${item.message}`)
    if (storage.ok) console.error(`${layoutOf} is abstract: it is never stored, so it has no layout.`)
    process.exit(1)
  }
  if (flag('json')) console.log(JSON.stringify({ csv: storage.csv, relational: storage.relational, warnings: storage.warnings }, null, 2))
  else {
    console.log(`${storage.csv.fileName}\n  ${csvHeader(storage.csv)}`)
    for (const child of storage.csv.children) console.log(`${child.fileName}\n  ${csvHeader({ ...child, dialect: storage.csv.dialect })}`)
    console.log(`\n${postgresDdl(storage.relational)}`)
    for (const item of storage.warnings) console.log(`-- warn ${item.path}  ${item.code}: ${item.message}`)
  }
  process.exit(0)
}
const result = validateDictionary(source, { roles: KNOWN_PLATFORM_ROLES })
const only = value('entity')

if (only) {
  const resolved = resolveEntity(source, only)
  if (!resolved.ok) {
    for (const item of resolved.errors) console.error(`ERROR  ${item.path}  ${item.code}: ${item.message}`)
    process.exit(1)
  }
  if (flag('json')) console.log(JSON.stringify(resolved.entity, null, 2))
  else {
    const { entity: resolvedEntity } = resolved
    console.log(`${resolvedEntity.id}  (${resolvedEntity.chain.map((item) => item.id).join(' > ')})  module ${resolvedEntity.module}, workspace ${resolvedEntity.workspace}`)
    for (const attribute of resolvedEntity.attributes) {
      const origin = attribute.origin
      const where = `${origin.layer}:${origin.entity}${origin.extension ? `+${origin.extension}` : ''}${origin.tightenedBy ? ` tightened by ${origin.tightenedBy.join(',')}` : ''}`
      console.log(`  ${attribute.name.padEnd(22)} ${(attribute.type === 'composite' ? `composite:${attribute.composite}` : attribute.type).padEnd(20)} ${attribute.cardinality.padEnd(9)} ${attribute.classification.padEnd(10)} ${where}`)
    }
  }
  process.exit(0)
}

if (flag('json')) {
  console.log(JSON.stringify({ ok: result.ok, errors: result.errors, warnings: result.warnings, entities: result.entities.map((item) => item.id) }, null, 2))
} else {
  for (const item of result.errors) console.log(`ERROR  ${item.path || '(dictionary)'}  ${item.code}: ${item.message}`)
  if (flag('warnings')) for (const item of result.warnings) console.log(`warn   ${item.path || '(dictionary)'}  ${item.code}: ${item.message}`)
  console.log(`${flag('delivered') ? 'delivered dictionary' : positional[0] ? path.basename(positional[0]) : 'built-in sample'}: ${result.entities.length} entities resolved, ${result.errors.length} errors, ${result.warnings.length} warnings${result.warnings.length && !flag('warnings') ? ' (list them with --warnings)' : ''}`)
}
process.exit(result.errors.length || (flag('strict') && result.warnings.length) ? 1 : 0)
