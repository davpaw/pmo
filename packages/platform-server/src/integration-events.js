import { createEvent } from '../../../src/contracts/event.js'
import { CAMPUS_CONNECTIONS } from '../../../src/contracts/campus-connections.js'

/**
 * A connected institutional system that failed or returned inconsistent data, as a ledger event (step 8.23.26; decision in step 8.23.20).
 * The event names the system and the kind of failure and nothing the system sent: not a record, not a row, not the validation errors
 * (a feed that fails validation can carry record ids in them, so those never leave the connection). It is about no person and
 * belongs to no protected workspace; the actor is the platform. No published policy governs it yet, so it carries no policy version and
 * is record-and-monitor only, like the other registrar event families.
 *
 * A failure that keeps repeating is recorded once for each system and kind in a quiet period, so an outage is one fact, not a flood.
 */
export const INTEGRATION_FAILED = 'integration.failed'
/** The connection results that mean the system failed or sent something inconsistent. `not_configured` and `invalid_delivery` are the caller's, not the system's. */
export const FAILURE_KINDS = Object.freeze({
  connection_failed: 'failed', provider_refused: 'failed', response_too_large: 'failed', unconfirmed: 'failed',
  invalid_response: 'inconsistent', invalid_feed: 'inconsistent',
})
export const QUIET_PERIOD_MS = 15 * 60 * 1000

export const integrationFailedEvent = ({ system, code, at }) => {
  if (!Object.hasOwn(CAMPUS_CONNECTIONS, system) || !Object.hasOwn(FAILURE_KINDS, code)) return null
  return createEvent({
    id: `event-integration-${system}-${code}-${Math.floor(Date.parse(at) / QUIET_PERIOD_MS)}`, type: INTEGRATION_FAILED,
    entityRefs: [{ type: 'integration', id: system }], actor: { kind: 'system', id: 'platform' }, at,
    payload: { system, title: CAMPUS_CONNECTIONS[system].title, code, kind: FAILURE_KINDS[code] },
  })
}

/** Records the failure once in each quiet period; `audit` is the platform ledger. Returns the event, or null when nothing was recorded. */
export const createIntegrationFailureRecorder = ({ audit, now = () => new Date().toISOString() }) => {
  const last = new Map()
  return ({ system, code } = {}) => {
    const at = now(), event = integrationFailedEvent({ system, code, at })
    if (!event) return null
    const key = `${system}|${FAILURE_KINDS[code]}`, before = last.get(key)
    if (before !== undefined && Date.parse(at) - before < QUIET_PERIOD_MS) return null
    audit.append({ event })
    last.set(key, Date.parse(at))
    return event
  }
}
