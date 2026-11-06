import { createEvent } from '../../../src/contracts/event.js'

export const CONTENT_DECIDED_EVENT = 'campus_life.content_decided'

/**
 * A reported message or event after review, from the `outcome` that `decideModeration` returns. It names the target, the
 * decision, who decided and what students then see; it never names a reporter. The id is fixed by target, decision and
 * time.
 */
export const contentDecidedEvent = ({ outcome, by, at } = {}) => {
  if (!outcome?.targetKind || !outcome.targetId || !outcome.decision) throw new TypeError('A moderation event needs a target and a decision.')
  if (!by) throw new TypeError('A moderation event names the reviewer.')
  return createEvent({
    id: `event-content-${outcome.targetKind}-${outcome.targetId}-${outcome.decision}-${Date.parse(at)}`, type: CONTENT_DECIDED_EVENT,
    entityRefs: [{ type: outcome.targetKind, id: outcome.targetId }],
    actor: { kind: 'person', id: by }, at, payload: { decision: outcome.decision, visibility: outcome.visibility },
  })
}

const append = (audit, event) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording an event needs an audit log.')
  audit.append({ event })
  return event
}

export const recordContentDecided = (audit, decision) => append(audit, contentDecidedEvent(decision))
