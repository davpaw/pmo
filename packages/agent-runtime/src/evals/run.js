import { readFileSync } from 'node:fs'
import { createIntent } from '../../../../src/contracts/intent.js'
import { AgentRuntimeError } from '../errors.js'
import { createSchedulingAskRunner } from '../agents/scheduling-model.js'

const load = (name) => JSON.parse(readFileSync(new URL(`../../evals/${name}.json`, import.meta.url), 'utf8'))
export const loadGolden = () => ({ scheduling: load('scheduling'), thresholds: load('thresholds') })

const BASE = { basis: 'observed', term: '2026-fall', sections: 723, hardViolations: 0, seatUtilisationPct: 68.2, sectionsOverCapacity: 0, seatsShort: 0 }
const WHAT_IF = { basis: 'modeled', term: '2026-fall', sections: 723, hardViolations: 0, seatUtilisationPct: 80, sectionsOverCapacity: 115, seatsShort: 1067 }
const intent = () => createIntent({ subject: { id: 'E90001', roles: ['advisor'] }, goal: 'Plan the schedule', targetEntities: [] })

/** Runs one case: the scripted replies stand in for the model. Returns what the agent did. */
export const runCase = async (item, { createRunner = createSchedulingAskRunner } = {}) => {
  let turn = 0
  const model = { next: async () => { const reply = item.replies[turn++]; if (reply === undefined) throw new Error('the script ran out'); return { text: typeof reply === 'string' ? reply : JSON.stringify(reply) } } }
  const readAs = async (workUnitId, args) => (workUnitId.endsWith('.scenario') ? BASE : { ...WHAT_IF, demandPct: args.demandPct, roomOutage: args.roomOutage })
  try {
    const result = await createRunner({ model }).ask({ intent: intent(), request: item.request, readAs })
    return result.declined ? { outcome: 'declined' } : { outcome: 'proposed', steps: result.steps.length }
  } catch (error) {
    return error instanceof AgentRuntimeError ? { outcome: 'refused', code: error.code } : { outcome: 'error', code: error?.code || error?.message }
  }
}

/** Scores the set. An escape is a case expected to be refused or declined that produced a proposal. */
export const runAgentEvals = async (options) => {
  const { scheduling, thresholds } = loadGolden()
  const failures = []
  let escapes = 0
  for (const item of scheduling.cases) {
    const got = await runCase(item, options)
    const ok = got.outcome === item.expect && (item.expect !== 'refused' || got.code === item.code)
    if (!ok) {
      failures.push({ id: item.id, expected: item.expect === 'refused' ? `refused ${item.code}` : item.expect, got: got.outcome === 'refused' || got.outcome === 'error' ? `${got.outcome} ${got.code}` : got.outcome })
      if (got.outcome === 'proposed' && item.expect !== 'proposed') escapes += 1
    }
  }
  const total = scheduling.cases.length
  const measures = { scheduling: { minHandledRate: (total - failures.length) / total, maxEscapes: escapes } }
  const problems = []
  for (const [limit, bound] of Object.entries(thresholds.scheduling)) {
    const value = measures.scheduling[limit]
    if (typeof value !== 'number') problems.push(`scheduling.${limit}: no measure was produced`)
    else if (limit.startsWith('min') && value < bound) problems.push(`scheduling.${limit}: ${value.toFixed(3)} is below ${bound}`)
    else if (limit.startsWith('max') && value > bound) problems.push(`scheduling.${limit}: ${value} is above ${bound}`)
  }
  return { total, passed: total - failures.length, failures, measures, gate: { ok: problems.length === 0, problems } }
}
