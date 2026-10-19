#!/usr/bin/env node
// Print the new-customer setup plan, or write the CSV templates.
//   node scripts/onboard-plan.mjs --students 20000 --api 3 --airouter
//   node scripts/onboard-plan.mjs --json
//   node scripts/onboard-plan.mjs --templates ./templates
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildOnboardingPlan, entityNames, renderPlanText, templateCsv } from '../packages/customer-onboarding/src/index.js'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}

if (flag('help')) {
  console.log('Usage: onboard-plan [--name "College"] [--students N] [--api N] [--documents N] [--airouter] [--no-scheduler] [--summary] [--json] [--templates DIR]')
  process.exit(0)
}

const input = {
  institutionName: value('name'),
  students: value('students') === undefined ? undefined : Number(value('students')),
  apiSystems: value('api') === undefined ? undefined : Number(value('api')),
  documents: value('documents') === undefined ? undefined : Number(value('documents')),
  useAIRouter: flag('airouter'),
  scheduler: !flag('no-scheduler'),
}

const directory = value('templates')
if (directory) {
  const target = resolve(directory)
  mkdirSync(target, { recursive: true })
  for (const name of entityNames()) writeFileSync(join(target, `${name}.csv`), templateCsv(name))
  console.log(`Wrote ${entityNames().length} templates to ${target}`)
  process.exit(0)
}

const plan = buildOnboardingPlan(input)
console.log(flag('json') ? JSON.stringify(plan, null, 2) : renderPlanText(plan, { detail: !flag('summary') }))
for (const issue of plan.profile.issues) console.error(issue)
