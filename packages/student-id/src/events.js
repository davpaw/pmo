import { createEvent } from '../../../src/contracts/event.js'

export const CARD_ADVANCED_EVENT = 'identity.card_advanced'

/**
 * A card that moved one production stage, from the answer `advanceCard` gives. The event names the stage and who
 * moved it; it carries no card number. The id is fixed by student, stage and time, so recording a move twice cannot
 * count it twice.
 */
export const cardAdvancedEvent = (step) => {
  if (!step?.studentId || !step.kind) throw new TypeError('A card event needs the student and the stage reached.')
  return createEvent({
    id: `event-card-${step.studentId}-${step.kind}-${Date.parse(step.at)}`, type: CARD_ADVANCED_EVENT,
    entityRefs: [{ type: 'student', id: step.studentId }],
    actor: { kind: 'person', id: step.by }, at: step.at,
    payload: { stage: step.kind },
  })
}

/** Append the event for one accepted move; the argument is `advanceCard(...).event`. */
export const recordCardAdvance = (audit, step) => {
  if (!audit || typeof audit.append !== 'function') throw new TypeError('Recording a card event needs an audit log.')
  const event = cardAdvancedEvent(step)
  audit.append({ event })
  return event
}
