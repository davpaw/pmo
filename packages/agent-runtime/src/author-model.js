import { DEMAND_RANGE, SCENARIO, SIMULATION } from './agents/scheduling-model.js'

/**
 * A stand-in that writes DEMO FIXTURES for the scheduling agent: the same JSON actions a good model would choose, produced by
 * plain rules from the request and what has been read so far. It exists so the committed recordings match the real figures
 * the demo serves. It is never a live model: every recording it makes is stored with source 'authored-fixture', and the
 * proposal says so. A live model replaces these through `npm run agent:record`.
 */

const SEASONS = 'spring|summer|fall|winter'

export const authorAction = ({ request = '', observations = [] } = {}) => {
  const asked = String(request).toLowerCase()
  const season = asked.match(new RegExp(`\\b(${SEASONS})\\b`))?.[1] || 'fall'
  const term = asked.match(new RegExp(`\\b(20\\d{2})[-\\s]?(${SEASONS})\\b`)) ? asked.match(new RegExp(`\\b(20\\d{2})[-\\s]?(${SEASONS})\\b`)).slice(1, 3).join('-') : `2026-${season}`
  const rise = asked.match(/(\d{1,3})\s*(?:%|percent)\s*(?:rise|increase|jump|growth|more|higher)/)
  const level = asked.match(/(\d{2,3})\s*(?:%|percent)\s*(?:of\s+)?demand/)
  const demandPct = rise ? 100 + Number(rise[1]) : level ? Number(level[1]) : null
  if (!/(schedule|plan|section|capacity|demand|seat)/.test(asked) || demandPct === null) {
    return { action: 'decline', reason: 'That is not a schedule plan I can draft: name a term and how much demand to plan for.' }
  }
  if (demandPct < DEMAND_RANGE.min || demandPct > DEMAND_RANGE.max) {
    return { action: 'decline', reason: `Demand must be between ${DEMAND_RANGE.min} and ${DEMAND_RANGE.max} percent.` }
  }
  const read = (workUnitId, match = () => true) => observations.find((item) => item.workUnitId === workUnitId && match(item.args))
  if (!read(SCENARIO, (args) => args.term === term)) return { action: 'read', workUnitId: SCENARIO, args: { term } }
  if (!read(SIMULATION, (args) => args.term === term && args.demandPct === demandPct)) return { action: 'read', workUnitId: SIMULATION, args: { term, demandPct, roomOutage: null } }
  return {
    action: 'propose', term, demandPct, roomOutage: null,
    rationale: `Planning for ${demandPct}% demand in ${term}: the registrar should review capacity and open sections before registration, because the what-if shows seats running short.`,
  }
}

/** A gateway whose `complete` answers with the author stand-in's next action. */
export const createAuthorGateway = () => ({
  complete: async ({ user } = {}) => {
    let turn
    try { turn = JSON.parse(user) } catch { return { ok: false, code: 'AUTHOR_INPUT_INVALID', message: 'The author stand-in needs the agent\'s JSON turn.' } }
    const observations = (turn.observations || []).map((item) => ({ workUnitId: item.workUnitId, args: item.args }))
    return { ok: true, data: { text: JSON.stringify(authorAction({ request: turn.request, observations })) }, route: { connection: 'author', kind: 'author', fallbackUsed: false, label: 'Authoring demo fixtures; not a live model' } }
  },
})
