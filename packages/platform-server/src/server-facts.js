import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'

/**
 * Server-side facts for policy checks.
 *
 * A request body is the caller's word. A threshold in a policy ("a plan on a
 * balance over $5,000 needs the director") is only worth anything if the figure
 * it tests comes from the system of record. This provider answers a propose
 * request with facts read from the same handlers that serve the read paths, so
 * what a policy sees is what the data says, whatever the payload claims.
 *
 * Facts land under `server.<name>` and a policy tests them there, for example
 * `server.account.balanceCents`. A source that has nothing on the person gives
 * `{ found: false }`; a source that fails gives no fact at all. Either way the
 * policy engine treats the fact as missing and fails closed for a trigger.
 * Nothing here writes, and nothing here widens who may be asked about.
 */
const unitsById = new Map(GW_MCP_WORK_UNIT_REGISTRY.map((unit) => [unit.id, unit]))

/** A source is: the propose work units it informs, the read handler it uses, and which parts of the answer become facts. */
export const DEFAULT_FACT_SOURCES = Object.freeze([
  Object.freeze({
    name: 'sap',
    appliesTo: ['highered.student-aid.aid-appeal', 'highered.aid-eligibility.exception-review'],
    read: 'highered.aid-eligibility.eligibility',
    pick: (data) => ({ gpa: data.standing?.gpa, pace: data.standing?.pace }),
  }),
  Object.freeze({
    name: 'account',
    appliesTo: ['highered.finances.payment-plan'],
    read: 'highered.finances.account-balance',
    pick: (data) => ({ balanceCents: data.balanceCents, hasPlan: Boolean(data.plan), verificationPending: Boolean(data.verificationPending) }),
  }),
  Object.freeze({
    name: 'aid',
    appliesTo: ['highered.student-aid.aid-appeal'],
    read: 'highered.student-aid.aid-summary',
    pick: (data) => ({ receivedCents: data.receivedCents, disbursedCents: data.disbursedCents, pendingCount: Array.isArray(data.pending) ? data.pending.length : 0 }),
  }),
])

/**
 * @param {{
 *   readHandlers: Record<string, Function | { run: Function }>,
 *   sources?: readonly { name: string, appliesTo: string[], read: string, pick: (data: any) => object }[],
 *   onError?: (error: unknown, context: { source: string }) => void,
 * }} options
 * @returns {(context: { unit: object, subject: string, actor: object }) => Promise<object>}
 */
export const createServerFactsProvider = ({ readHandlers = {}, sources = DEFAULT_FACT_SOURCES, onError = () => {} } = {}) => async ({ unit, subject, actor }) => {
  const server = {}
  for (const source of sources.filter((item) => item.appliesTo.includes(unit.id))) {
    const entry = readHandlers[source.read]
    const handler = typeof entry === 'function' ? entry : entry?.run
    if (typeof handler !== 'function') continue
    try {
      const data = await handler({ actor, subject, query: {}, unit: unitsById.get(source.read) || unit })
      server[source.name] = data && data.found !== false ? { found: true, ...source.pick(data) } : { found: false }
    } catch (error) {
      onError(error, { source: source.name }) // no fact: the policy engine treats it as missing
    }
  }
  return Object.keys(server).length ? { server } : {}
}
