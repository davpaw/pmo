import { buildOptimizedSchedules, SCHEDULE_SOLVER } from './schedule-optimizer.js'

/** The deterministic constraint heuristic, as an engine adapter. */
export const heuristicEngineAdapter = Object.freeze({
  id: SCHEDULE_SOLVER.id,
  title: 'Deterministic constraint heuristic',
  generate: (input) => buildOptimizedSchedules(input),
})

/**
 * Every engine the contract is run against. To add an engine, append its adapter here; the contract suite
 * reads this list, so no test changes.
 */
export const ENGINE_ADAPTERS = Object.freeze([heuristicEngineAdapter])
