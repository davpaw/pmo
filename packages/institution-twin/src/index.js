export { ENTITY_TYPES, RELATIONS, validateRelation, validateEntityRef } from './entities.js'
export { createGraph } from './graph.js'
export {
  DEFAULT_PROJECTIONS, lifecycleProjection, aidRiskProjection, sectionDemandProjection, programProjection, financeProjection,
} from './projections.js'
export { createInstitutionTwin } from './twin.js'
export { buildTwinSeed, buildDemoTwinSeed, DEMO_CATALOG } from './seed.js'
export { connectTwin, getDemoTwin } from './live.js'

export const institutionTwinPackage = {
  name: '@highered/institution-twin',
  scope: 'shared',
  title: 'Institution twin',
  summary: 'A live model of the institution: typed entities and relationships, with read models folded from events so any workspace can see what another changed.',
  policies: [
    'The twin never writes to the systems it observes; workspaces emit events and the twin folds them in.',
    'State is a pure fold of the seed and the event log, so it can be rebuilt and queried as of any time.',
    'Only relations listed in the model can be created, so nothing invents a connection the institution has not agreed to.',
    'A student stage is derived by the lifecycle contract, never stored on an event.',
    'A scenario load or reset starts a new timeline; it does not delete history.',
  ],
}

export default institutionTwinPackage
