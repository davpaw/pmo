import { createEvent, validateEvent } from '../../../src/contracts/event.js'
import { getEventBackbone } from './event-backbone.js'

/**
 * Experience events: what a person did to reach a task, as opposed to what the
 * institution did about it.
 *
 * `experience.module_workspace_opened` is written when someone opens a module
 * workspace to do a task by walking its screens (the `via: 'module'` route of
 * the screens-avoided metric). It lives in the uncapped event log
 * (`highered-event-log-v1`, a system key that resets never clear), so the
 * metric reads a record instead of assuming a baseline.
 */
export const MODULE_WORKSPACE_OPENED = 'experience.module_workspace_opened'

/** Every event type this file may write; each must pass validateEvent. */
export const EXPERIENCE_EVENT_TYPES = Object.freeze([MODULE_WORKSPACE_OPENED])

const text = (value) => String(value ?? '').trim()

/**
 * Record that a module workspace was opened to do `task`.
 *
 * @param {{
 *   moduleId: string, task: string, actorId?: string, screensUsed?: number,
 *   backbone?: { publish(event: object): unknown }, at?: string,
 * }} opened `screensUsed` is how many module screens this visit took (default 1).
 */
export const recordModuleWorkspaceOpened = ({
  moduleId, task, actorId = '', screensUsed = 1, backbone = getEventBackbone(), at,
} = {}) => {
  if (!text(moduleId)) throw new Error('A module workspace event needs the module id.')
  if (!text(task)) throw new Error('A module workspace event needs the task the person came to do.')
  if (!Number.isInteger(screensUsed) || screensUsed < 1) throw new Error('screensUsed must be a whole number of at least 1.')
  const event = createEvent({
    type: MODULE_WORKSPACE_OPENED,
    entityRefs: [{ type: 'module', id: text(moduleId) }],
    actor: text(actorId) ? { kind: 'person', id: text(actorId) } : { kind: 'system' },
    ...(at ? { at } : {}),
    payload: { via: 'module', moduleId: text(moduleId), task: text(task), screensUsed },
  })
  const problems = validateEvent(event)
  if (problems.length) throw new Error(`Event rejected: ${problems.join('; ')}`)
  backbone.publish(event)
  return event
}
