export { projectGraduation, upcomingTerms } from './terms.js'
export { FORECAST_MODEL, FORECAST_FEATURE_SOURCES, forecastCohort, toDemandForecast } from './forecast.js'
export { twinSupply, twinSectionSeats, withAddedSeats } from './supply.js'
export {
  DEFAULT_ADAPTERS, academicAdapter, scheduleAdapter, aidAdapter, accountAdapter, capacityAdapter, createSimulator,
} from './simulate.js'
export { INTERVENTION_KIND, recommendInterventions } from './interventions.js'
export { createCalibration } from './calibration.js'
export { DEMO_COHORT_COURSE_IDS, DEMO_COHORT_DEADLINE, DEMO_COHORT_PROGRAM_ID, buildDemoCohort } from './demo-cohort.js'

export const simulationPackage = {
  name: '@highered/simulation',
  scope: 'shared',
  title: 'Simulation and prediction',
  summary: 'Read-only simulation and prediction: estimates with stated assumptions that never write a record or approve anything.',
  policies: [
    'A simulation reads facts and returns estimates; it never writes to a record or approves anything.',
    'Every forecast states its assumptions; the order students are served in is a placeholder for institutional priority.',
    'Calibration tunes ranking only. A change to a policy threshold is suggested to a person, never applied.',
  ],
}

export default simulationPackage
