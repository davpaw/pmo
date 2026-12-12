import test from 'node:test'
import assert from 'node:assert/strict'
import { batchingNotes, BATCHING_TIP } from './plan-batching.js'

const step = (id) => ({ id, title: id, summary: 's', status: 'roadmap' })
const planOf = (...ids) => ({ workstreams: [{ id: '6', epics: [{ id: '6.1', steps: ids.map(step) }] }, { id: '7', epics: [{ id: '7.1', steps: [step('7.1.1')] }] }] })
const base = planOf('6.1.1')
const pr = (number, ids, extra = {}) => ({ number, kind: 'plan', state: 'OPEN', draft: false, blocks: ids.map((id) => ({ id, proposed: true })), ...extra })
const prs = (...list) => ({ pullRequests: list })

test('a lone added step is warned about when another open plan PR adds steps to the same epic', () => {
  const notes = batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2'), pullRequests: prs(pr(70, ['6.1.3'])) })
  assert.equal(notes.length, 1)
  assert.match(notes[0], /^warning: .*6\.1\.2.*epic 6\.1.*#70/)
})

test('no warning when it adds several steps, or nothing overlaps, or the other PR is not an open plan PR', () => {
  assert.deepEqual(batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2', '6.1.3'), pullRequests: prs(pr(70, ['6.1.4'])) }), [])
  assert.deepEqual(batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2'), pullRequests: prs(pr(70, ['7.1.2'])) }), [], 'a different epic')
  for (const other of [{ state: 'MERGED' }, { state: 'CLOSED' }, { draft: true }, { kind: 'delivery' }]) {
    assert.deepEqual(batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2'), pullRequests: prs(pr(70, ['6.1.3'], other)) }), [])
  }
  assert.deepEqual(batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2'), pullRequests: null }), [], 'no PR data, no note')
})

test('a branch whose own PR is already listed is not warned about itself', () => {
  assert.deepEqual(batchingNotes({ basePlan: base, plan: planOf('6.1.1', '6.1.2'), pullRequests: prs(pr(71, ['6.1.2'])) }), [])
})

test('the batching tip names the one-PR habit', () => {
  assert.match(BATCHING_TIP, /batch related steps into one plan PR/)
})
