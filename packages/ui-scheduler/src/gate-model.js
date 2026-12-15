import { SCENARIO_GATE_CEILINGS } from '@highered/schedule-optimizer'
import { TERM, scheduleData } from './data.js'

/** The assumptions behind a scenario, as the whole-message id and values the screen says them with. */
export const assumptionsOf = (scenario) => (scenario.roomOutage
  ? { id: 'sent.assumptionsRoom', values: { demand: scenario.demandPct, room: scenario.roomOutage } }
  : { id: 'sent.assumptions', values: { demand: scenario.demandPct } })

/** What a scenario was checked against when it was sent. Older records without it are checked again against the limit now. */
export const checkedOf = (state, scenario) => {
  if (scenario.checked) return scenario.checked
  const view = scheduleData().simulate({ term: scenario.term, demandPct: scenario.demandPct, roomOutage: scenario.roomOutage || null })
  return factsOf(view, state.scenarioGate.maxUnassignedPct)
}

export const factsOf = (view, limitPct) => ({
  sections: view.sections, unassigned: view.unassigned, unassignedPct: view.unassignedPct, hardViolations: view.hardViolations, limitPct,
  unassignedSections: view.unassignedSections.slice(0, 8).map((item) => ({ id: item.id, courseId: item.courseId, reason: item.reason })),
})

/** The smallest limit, in steps of half a percent, that lets a percentage of unassigned sections through. */
const roundUpHalf = (value) => Math.ceil(value * 2) / 2

/**
 * What the assistant proposes about the scenario the scheduler is trying now: leave the limit, raise it to the smallest value that
 * lets the scenario through (and say what that costs), or say that no limit would help. It proposes only; the registrar saves.
 */
export const suggestLimit = (state) => {
  const { demandPct, roomOutage } = state.whatIf
  const view = scheduleData().simulate({ term: TERM, demandPct, roomOutage: roomOutage || null })
  const limit = state.scenarioGate.maxUnassignedPct, ceiling = SCENARIO_GATE_CEILINGS.maxUnassignedPct
  const scenario = { demandPct, roomOutage: roomOutage || '' }
  if (view.hardViolations > state.scenarioGate.maxHardViolations) return { kind: 'hard', scenario, count: view.hardViolations }
  if (view.unassignedPct <= limit) return { kind: 'admitted', scenario, limit }
  if (view.unassignedPct > ceiling) return { kind: 'ceiling', scenario, pct: view.unassignedPct, ceiling }
  const proposed = roundUpHalf(view.unassignedPct)
  const allowedNow = Math.floor((limit / 100) * view.sections)
  return { kind: 'raise', scenario, pct: view.unassignedPct, proposed, extra: Math.max(view.unassigned - allowedNow, 1) }
}

/** The whole message that says a scenario's assumptions, in the person's language. */
export const assumptionText = (state, say, percent, scenario) => {
  const { id, values } = assumptionsOf(scenario)
  return say(id, { ...values, demand: percent(state, scenario.demandPct) })
}

/** The assistant's words for a suggestion, as whole messages. Used on the screen and in its answer. */
export const suggestionLines = (state, say, percent) => {
  const suggestion = suggestLimit(state), assumptions = assumptionText(state, say, percent, suggestion.scenario)
  switch (suggestion.kind) {
    case 'hard': return [say('assist.hard', { assumptions, count: suggestion.count })]
    case 'admitted': return [say('assist.admitted', { assumptions, limit: percent(state, suggestion.limit) })]
    case 'ceiling': return [say('assist.ceiling', { assumptions, pct: percent(state, suggestion.pct), ceiling: percent(state, suggestion.ceiling) })]
    default: return [say('assist.raise', { assumptions, pct: percent(state, suggestion.pct), proposed: percent(state, suggestion.proposed), extra: suggestion.extra })]
  }
}
