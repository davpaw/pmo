#!/usr/bin/env node
// Check the person profile contract (step 7.9.1) and score it against the entity design standard (step 3.9.1).
//
//   node scripts/validate-person-profile.mjs [--enforce-warnings]
//
// Fails when the contract is unsound: the entity descriptor misses a required item of the standard, a code set breaks the
// registry rules, a person field is public or model-eligible, a use or authority is unknown, or the name-use rules are
// inconsistent. Prints the warnings (recommended items still missing) and the gaps in the AI-egress protected-name list
// that step 7.9.5 closes.
import fs from 'node:fs'
import {
  NAME_USE_RULES, PERSON_FIELDS, PERSON_OWNED_FIELDS, PERSON_PROFILE_ENTITY, PERSON_PROFILE_VERSION, PERSON_VOCABULARIES, PROTECTED_NAME_TERMS,
  validatePersonProfileContract,
} from '../src/contracts/person-profile.js'
import { validateEntityDesign } from '../src/contracts/entity-design.js'

const problems = validatePersonProfileContract()
if (problems.length) {
  console.error(`Person profile contract validation failed:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
const design = validateEntityDesign(PERSON_PROFILE_ENTITY)
const count = (key, value) => PERSON_FIELDS.filter((item) => item[key] === value).length
console.log(`Person profile contract ${PERSON_PROFILE_VERSION} validates: ${PERSON_FIELDS.length} fields, ${Object.keys(PERSON_VOCABULARIES).length} code sets, ${Object.keys(NAME_USE_RULES).length} name-use rules.`)
console.log(`Entity design standard: ${design.errors.length} errors, ${design.warnings.length} warnings; ${design.applicable.length} envelope items apply, all provided by the platform.`)
console.log(`Classification: ${count('classification', 'identity')} identity, ${count('classification', 'sensitive')} sensitive, ${count('classification', 'restricted')} restricted, 0 public; none may enter a model without a policy (${PERSON_FIELDS.filter((item) => item.modelUse === 'consent-only').length} only with the person's consent).`)
console.log(`Authority: ${PERSON_OWNED_FIELDS.length} fields are person-owned and refuse any other writer; ${count('authority', 'institution')} institution, ${count('authority', 'source-system')} source-system, ${count('authority', 'person-over-source')} person-over-source.`)

const source = fs.readFileSync(new URL('../src/contracts/ai-context.js', import.meta.url), 'utf8')
const literal = source.match(/const PROTECTED_NAME = \/(.+)\/([a-z]*)\n/)
if (literal) {
  const pattern = new RegExp(literal[1], literal[2])
  const gaps = PERSON_FIELDS.filter((item) => item.classification === 'sensitive' || Object.hasOwn(PROTECTED_NAME_TERMS, item.id)).filter((item) => !pattern.test(`person.${item.id}`)).map((item) => item.id)
  console.log(`Protected-name list: ${gaps.length} sensitive person fields are not matched by the AI-egress pattern, so a gate reports them as unclassified rather than protected_record (they are still withheld). Step 7.9.5 closes: ${gaps.join(', ') || 'none'}.`)
}
if (design.warnings.length) {
  console.log(`Warnings (recommended items not yet present):\n${design.warnings.slice(0, 20).map((entry) => `  - ${entry.path} ${entry.item}`).join('\n')}${design.warnings.length > 20 ? `\n  ... and ${design.warnings.length - 20} more` : ''}`)
  if (process.argv.includes('--enforce-warnings')) process.exit(1)
}
