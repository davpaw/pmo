#!/usr/bin/env node
// Score the onboarding entity templates against the entity design standard (step 3.9.1).
//
//   node scripts/validate-entity-design.mjs [--entity students] [--summary] [--json] [--enforce]
//   node scripts/validate-entity-design.mjs --gate
//
// --gate runs the entity design gate (step 3.9.5) over the described entities (the templates with their design
// metadata): it prints each problem with the rule that applies and exits 1 if there is any. Use it in npm test and in
// the pull request checks. The other options below read the 3.9.1 baseline, which scores the bare templates.
//
// By default it prints, for each entity, the required envelope items and entity declarations that are missing, and for
// each column the required field metadata that is missing, then a summary. It exits 0 so the baseline can be read. With
// --enforce it exits 1 if any entity or column is missing a required item (the gate in step 3.9.5 turns that on for
// new and changed entities). The envelope is supplied by the platform when a record is stored; PROVIDED lists what the
// platform stores today, which is nothing until step 3.9.4.
import { ENTITIES } from '../packages/customer-onboarding/src/templates.js'
import { ENTITY_SUPPLY } from '../packages/customer-onboarding/src/beta-entities.js'
import { ENTITY_DESIGN_VERSION, conformanceFor, summarizeConformance, validateEntityDesign } from '../src/contracts/entity-design.js'

const PROVIDED = []

if (process.argv.includes('--gate')) {
  const { runEntityDesignGate } = await import('../packages/customer-onboarding/src/entity-design-gate.js')
  const result = runEntityDesignGate()
  console.log(`Entity design gate: ${result.checked.length} entities checked, ${result.problems.length} problems${result.excepted.length ? `; excepted (unchanged, with a reason): ${result.excepted.join(', ')}` : ''}.`)
  for (const item of result.problems) console.error(`- ${item.path || item.entity}: ${item.message}\n    Rule: ${item.ruleText}`)
  process.exit(result.ok ? 0 : 1)
}

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const only = args.includes('--entity') ? args[args.indexOf('--entity') + 1] : null
if (only && !ENTITIES[only]) {
  console.error(`No entity named ${only}. The entities are: ${Object.keys(ENTITIES).join(', ')}.`)
  process.exit(2)
}

const names = Object.keys(ENTITIES).filter((name) => !only || name === only)
const reports = names.map((name) => conformanceFor({ id: name, entity: ENTITIES[name], supply: ENTITY_SUPPLY[name], provided: PROVIDED }))
const summary = summarizeConformance(reports)

// The standard must accept a fully described entity; this keeps the contract and the report honest with each other.
const probe = validateEntityDesign({
  id: 'probe', owner: 'o', source: 's', supply: 'import', businessKeys: ['k'], holdsPersonalData: false, changesOverTime: false,
  envelope: ['internalId', 'businessKeys', 'createdAt', 'updatedAt', 'sourceSystem', 'sourceRecordId', 'loadId', 'version', 'lifecycle', 'supersedes'],
  fields: [{ id: 'k', type: 'string', description: 'A key.', classification: 'public', personalData: false }],
})
if (!probe.ok) {
  console.error(`The standard rejects a complete entity:\n- ${probe.errors.map((entry) => entry.message).join('\n- ')}`)
  process.exit(2)
}

if (flag('json')) {
  console.log(JSON.stringify({ version: ENTITY_DESIGN_VERSION, summary, entities: reports }, null, 2))
} else {
  console.log(`Entity design standard ${ENTITY_DESIGN_VERSION}: ${summary.entities} entities, ${summary.columns} columns.`)
  if (!flag('summary')) {
    for (const report of reports) {
      const traits = `${report.traits.holdsPersonalData ? 'personal data' : 'no personal data'}, ${report.traits.changesOverTime ? 'changes over time' : 'static'}`
      console.log(`\n${report.id} (${report.supply}; key ${report.businessKeys.join(', ')}; ${traits}; inferred)`)
      console.log(`  envelope: ${report.envelope.requiredMissing.length} of ${report.envelope.applicable} applicable items required and missing: ${report.envelope.requiredMissing.join(', ') || 'none'}`)
      console.log(`  declarations missing: ${report.declarationsMissing.join(', ') || 'none'}`)
      for (const column of report.columns) {
        const notes = [column.expectsVocabulary && !column.hasVocabulary ? 'no vocabulary' : '', column.moneyAsDecimal ? 'money as decimal' : ''].filter(Boolean)
        console.log(`  - ${column.id}: ${column.missing.length ? `missing ${column.missing.join(', ')}` : 'complete'}${notes.length ? ` (${notes.join('; ')})` : ''}`)
      }
    }
  }
  console.log('\nSummary')
  console.log(`  entities conforming: ${summary.conformingEntities} of ${summary.entities}`)
  console.log(`  entities holding personal data (inferred): ${summary.entitiesHoldingPersonalData}; changing over time (inferred): ${summary.entitiesChangingOverTime}`)
  console.log(`  columns missing at least one required item: ${summary.columnsMissingRequired} of ${summary.columns}`)
  console.log(`  columns with any constraint: ${summary.columnsWithConstraint} of ${summary.columns}`)
  console.log(`  status, kind and type columns: ${summary.vocabularyExpected}; with a vocabulary: ${summary.vocabularyExpectedWithVocabulary}`)
  console.log(`  money columns held as a decimal: ${summary.moneyAsDecimal}`)
  console.log(`  required envelope items missing in total: ${summary.envelopeRequiredMissingTotal}`)
  console.log(`  missing by field item: ${Object.entries(summary.missingByFieldItem).map(([item, count]) => `${item} ${count}`).join(', ') || 'none'}`)
  console.log(`  missing by envelope item: ${Object.entries(summary.missingByEnvelopeItem).map(([item, count]) => `${item} ${count}`).join(', ') || 'none'}`)
}

if (flag('enforce') && summary.conformingEntities < summary.entities) {
  console.error(`\n${summary.entities - summary.conformingEntities} of ${summary.entities} entities do not meet the standard (--enforce).`)
  process.exit(1)
}
