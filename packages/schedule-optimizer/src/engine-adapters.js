import { buildOptimizedSchedules, SCHEDULE_SOLVER } from './schedule-optimizer.js'
import { CPSAT_ENGINE_ID, createCpSatEngineAdapter } from './cpsat-adapter.js'
import { createReferenceSolverTransport } from './cpsat-reference-solver.js'

/** The deterministic constraint heuristic, as an engine adapter. */
export const heuristicEngineAdapter = Object.freeze({
  id: SCHEDULE_SOLVER.id,
  title: 'Deterministic constraint heuristic',
  generate: (input) => buildOptimizedSchedules(input),
})

/** The CP-SAT adapter on the in-process reference solver. A real solver service gets its own adapter instance and is added here too. */
export const cpSatReferenceAdapter = createCpSatEngineAdapter({
  id: `${CPSAT_ENGINE_ID}-reference`,
  title: 'CP-SAT adapter on the in-process reference solver',
  transport: createReferenceSolverTransport(),
  runtime: 'reference-stub',
})

/**
 * Every engine the contract is run against. To add an engine, append its adapter here; the contract suite
 * reads this list, so no test changes.
 */
export const ENGINE_ADAPTERS = Object.freeze([heuristicEngineAdapter, cpSatReferenceAdapter])
