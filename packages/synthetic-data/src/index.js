export { PITT_CATALOG, planFor, schoolOfSubject } from './catalog.js'
export { generateDataset, defaultDataset, DEFAULT_SEED, DEFAULT_AS_OF } from './generate.js'
export { createServices, SERVICE_IDS } from './services/index.js'
export { createServiceFacade } from './services/facade.js'
export { YIELD } from './services/academic-services.js'
export { SAP_RULE } from './services/student-services.js'
export { demonstrationApplicants, DEMONSTRATION_APPLICANT_STAGES } from './demonstration-applicants.js'
export { generatePersonProfileFixtures, PERSON_PROFILE_RATES } from './person-profiles.js'
export { DEFAULT_POPULATION_TARGETS, POPULATION_CATEGORIES, validatePopulationManifest, createPopulationManifest, adjustPopulationManifest, filterPopulationManifest, populationVariance } from './population.js'
export { CCAC_CATALOG_FACTS, generateContinuingEducationScenario } from './continuing-education.js'

export const syntheticDataPackage = Object.freeze({
  name: '@highered/synthetic-data',
  scope: 'shared',
  title: 'Synthetic institution',
  summary: 'Seeded synthetic institution grounded in the Pitt course catalog, with one read-only service per GW MCP workspace.',
  policies: ['Every record is generated from a seed; no real person or institution data is held.'],
})

export default syntheticDataPackage
