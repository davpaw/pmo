import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

export * from './forecasting.js'
export * from './forecast-registry.js'
export * from './schedule-optimizer.js'
export * from './teacher-assignments.js'
export * from './service.js'
export * from './cpsat-model.js'
export * from './cpsat-adapter.js'
export * from './cpsat-reference-solver.js'
export * from './engine-adapters.js'
export * from './engine-contract.js'
export * from './scenario-evaluation.js'
export * from './shadow-term.js'
export * from './student-options.js'

export const scheduleOptimizerModule = {
  name: '@highered/schedule-optimizer',
  scope: 'institution',
  title: 'Schedule optimizer',
  summary: 'Builds governed, demand-aware academic schedule scenarios with hard constraints, simulation evidence, and approval-only Scheduler handoffs.',
  lifecycleModel: STUDENT_LIFECYCLE_STATE_MODEL,
  focusAreas: ['demand_forecasting', 'schedule_optimization', 'room_assignment', 'instructor_assignment', 'capacity_planning', 'scenario_simulation'],
  workflow: {
    label: 'Academic schedule optimization',
    stages: ['snapshot_inputs', 'forecast_demand', 'generate_scenarios', 'simulate_tradeoffs', 'human_approval', 'scheduler_review'],
    owner: 'Registrar and academic planning',
  },
  policies: [
    'Catalog releases, academic requirements, room inventory, and instructor availability are versioned inputs to schedule planning.',
    'Hard constraints are never relaxed silently; each unassigned offering names the constraint combination that prevented assignment.',
    'ML forecasts are auditable estimates with confidence intervals and may not use protected traits or independently publish a schedule.',
    'Only a named human approval can create a Scheduler review handoff, and Scheduler/Registrar remain responsible for final publication and registration validation.',
  ],
}

export default scheduleOptimizerModule

export * from './schedule-stability.js'
