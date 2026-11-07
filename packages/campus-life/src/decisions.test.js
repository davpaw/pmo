import test from 'node:test'
import assert from 'node:assert/strict'
import { createCampusLifeDecisionOwner } from './decisions.js'

test('campus owner requires a reported target due for review and separates reporter, author and moderator', () => {
  let tables = {}
  const owner = createCampusLifeDecisionOwner({ createStore: () => ({ execute: (call, decide) => {
    const answer = decide({ tables, ...call, at: '2026-11-06T12:00:00.000Z' })
    if (!answer.result?.ok) throw Object.assign(new Error('refused'), { code: 'REFUSED' })
    tables = { ...tables, ...answer.tables }; return answer
  } }) })
  const run = (key, payload, subject = 'author', actor = { id: 'moderator' }) => owner.actionHandlers[`highered.campus-life.${key}`]({ payload, subject, actor })
  const target = { targetKind: 'event', targetId: 'E1', authorId: 'author', reason: 'spam', evidenceRef: 'published:1' }
  assert.throws(() => run('content-decision', { ...target, decision: 'remove' }), { code: 'TARGET_NOT_LOADED' })
  assert.equal(run('record-intake', target, 'reporter', { id: 'office' }).kind, undefined)
  assert.throws(() => run('record-intake', target, 'reporter'), { code: 'REFUSED' })
  assert.throws(() => run('record-intake', { ...target, authorId: 'other' }, 'reporter2'), { code: 'TARGET_AUTHOR_CONFLICT' })
  assert.throws(() => run('content-decision', { ...target, decision: 'remove' }), { code: 'MODERATION_NOT_DUE' })
  run('record-intake', { ...target, reason: 'safety' }, 'reporter2', { id: 'office' })
  assert.throws(() => run('content-decision', { ...target, decision: 'remove' }, 'author', { id: 'author' }), { code: 'REFUSED' })
  assert.throws(() => run('content-decision', { ...target, decision: 'remove' }, 'author', { id: 'reporter' }), { code: 'REFUSED' })
  assert.equal(run('content-decision', { ...target, decision: 'remove' }).kind, 'content-decided')
  assert.equal(tables.contentTargets[0].visibility, 'hidden')
  assert.ok(tables.contentReports.every((row) => row.decision === 'remove'))
  assert.throws(() => run('content-decision', { ...target, decision: 'remove' }), { code: 'MODERATION_NOT_DUE' })
})