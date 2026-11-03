import assert from 'node:assert/strict'
import test from 'node:test'
import { createProposalExecutor } from './api.js'

test('proposal executor dispatches every granted step to its owning handler', async () => {
  const calls = []
  const executor = createProposalExecutor({
    'highered.registration.waitlist': ({ step }) => { calls.push(step.workUnitId); return { status: 'recorded' } },
  })
  const proposal = { id: 'proposal-1', status: 'approved', steps: [{ workUnitId: 'highered.registration.waitlist', payload: {} }] }
  const result = await executor({ proposal, grant: { workUnitIds: ['highered.registration.waitlist'] }, actor: { id: 'person-1' } })
  assert.deepEqual(calls, ['highered.registration.waitlist'])
  assert.equal(result.results[0].status, 'recorded')
  await assert.rejects(createProposalExecutor({})({ proposal, grant: { workUnitIds: ['highered.registration.waitlist'] }, actor: { id: 'person-1' } }), (error) => error.code === 'ACTION_HANDLER_MISSING')
})
