import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvent } from '../../../src/contracts/event.js'
import { CONTENT_DECIDED_EVENT, contentDecidedEvent, decideModeration, recordContentDecided, reportContent } from './index.js'

const reported = () => reportContent([], { targetKind: 'message', targetId: 'M1', reporterId: 'R1', reason: 'spam', at: '2026-11-06T09:00:00Z' }).reports

test('a reviewed report is an event naming the target and the decision, and never the reporter', () => {
  const result = decideModeration(reported(), { targetKind: 'message', targetId: 'M1', decision: 'remove', by: 'mod-1', at: '2026-11-06T10:00:00Z' })
  assert.equal(result.ok, true)
  const events = []
  const event = recordContentDecided({ append: ({ event: next }) => events.push(next) }, { outcome: result.outcome, by: 'mod-1', at: '2026-11-06T10:00:00Z' })
  assert.deepEqual(validateEvent(event), [])
  assert.equal(event.type, CONTENT_DECIDED_EVENT)
  assert.deepEqual(event.entityRefs, [{ type: 'message', id: 'M1' }])
  assert.deepEqual(event.payload, { decision: 'remove', visibility: 'hidden' })
  assert.doesNotMatch(JSON.stringify(event), /R1/)
  assert.equal(contentDecidedEvent({ outcome: result.outcome, by: 'mod-1', at: '2026-11-06T10:00:00Z' }).id, event.id)
  assert.equal(events.length, 1)
})

test('a moderation event needs a target, a decision, a reviewer and an audit log', () => {
  assert.throws(() => contentDecidedEvent({ outcome: { targetKind: 'message', targetId: 'M1' }, by: 'x', at: '2026-11-06T10:00:00Z' }), TypeError)
  assert.throws(() => contentDecidedEvent({ outcome: { targetKind: 'message', targetId: 'M1', decision: 'keep' }, at: '2026-11-06T10:00:00Z' }), TypeError)
  assert.throws(() => recordContentDecided(null, { outcome: { targetKind: 'message', targetId: 'M1', decision: 'keep' }, by: 'x', at: '2026-11-06T10:00:00Z' }), TypeError)
})
