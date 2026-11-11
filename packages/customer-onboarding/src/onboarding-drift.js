import { SETUP_COVERAGE } from './setup-coverage.js'
import { ENTITIES, API_FEEDS } from './templates.js'
import { buildOnboardingPlan } from './plan.js'
import { DINING_LOCATION_IMPORT_SCHEMA, DINING_MENU_IMPORT_SCHEMA } from '../../../src/contracts/dining-imports.js'

// Feed templates use the actual published JSON schemas; SIS feeds target CSV entity templates.
export const FEED_TEMPLATES = {
  dining_locations: { template: DINING_LOCATION_IMPORT_SCHEMA, key: ['location_id'], wave: 1, importType: 'dining_location' },
  dining_menus: { template: DINING_MENU_IMPORT_SCHEMA, key: ['menu_id'], wave: 2, importType: 'dining_menu' },
  sis_edfi: { entities: ['terms', 'students', 'sections', 'enrollments'] },
}
export const FEED_EXCEPTIONS = {
  sis_edfi: 'Ed-Fi is a composite read-only connector, not one record type: its keys, templates and waves belong to terms, students, sections and enrollments.',
}

/** Compare independently collected setup/API capabilities with explicit onboarding ownership. */
export function onboardingDrift({ setup = {}, acceptedEntities = Object.keys(ENTITIES), acceptedFeeds = Object.keys(API_FEEDS), coverage = SETUP_COVERAGE, entities = ENTITIES, feeds = API_FEEDS, feedTemplates = FEED_TEMPLATES, exceptions = FEED_EXCEPTIONS } = {}) {
  const problems = []
  const plan = buildOnboardingPlan({ entities: Object.keys(entities), feeds: Object.keys(feeds), scheduler: true, useAIRouter: true })
  const steps = new Set(plan.steps.map(item => item.id))
  for (const [module, inventory] of Object.entries(setup)) {
    const item = coverage[module]
    if (!item || !steps.has(item.step)) problems.push(`setup ${module}: missing onboarding item`)
    for (const kind of ['prompts', 'environment']) {
      for (const setting of inventory[kind] || []) if (!item?.[kind]?.includes(setting)) problems.push(`setup ${module}.${setting}: missing ${kind} coverage`)
      for (const setting of item?.[kind] || []) if (!inventory[kind]?.includes(setting)) problems.push(`setup ${module}.${setting}: stale ${kind} coverage`)
    }
  }
  for (const module of Object.keys(coverage)) if (!setup[module]) problems.push(`setup ${module}: stale adapter coverage`)
  const checkEntity = (name) => {
    const entity = entities[name]
    if (!entity?.columns?.length || !entity?.key?.length || !Number.isInteger(entity.wave) || entity.wave < 1) problems.push(`entity ${name}: template, key and wave required`)
    else for (const key of entity.key) if (!entity.columns.some(column => column.id === key && column.required)) problems.push(`entity ${name}: key ${key} must be a required template column`)
    for (const phase of ['convert', 'stage', 'review', 'publish']) if (!steps.has(`ingest.${name}.${phase}`)) problems.push(`entity ${name}: missing ${phase} plan item`)
  }
  for (const name of acceptedEntities) checkEntity(name)
  for (const name of acceptedFeeds) {
    const spec = feedTemplates[name]
    if (!feeds[name] || !steps.has(`ingest.${name}.import`) || !steps.has(`ingest.${name}.publish`)) problems.push(`feed ${name}: missing onboarding item`)
    if (spec?.entities) {
      if (!exceptions[name]?.trim()) problems.push(`feed ${name}: composite exception needs a reason`)
      for (const entity of spec.entities) checkEntity(entity)
    } else if (!spec?.template?.properties || !spec?.key?.length || !Number.isInteger(spec.wave) || spec.wave < 1) problems.push(`feed ${name}: template, key and wave required`)
    else for (const key of spec.key) if (!spec.template.properties[key] || !spec.template.required?.includes(key)) problems.push(`feed ${name}: key ${key} missing from template`)
  }
  for (const [name, reason] of Object.entries(exceptions)) if (!acceptedFeeds.includes(name) || !reason.trim()) problems.push(`feed ${name}: stale or unexplained exception`)
  return problems
}
