import test from 'node:test'
import assert from 'node:assert/strict'
import { APPROVER_ACTORS, PERSONA_TASKS, defaultApproverFor, landingViewFor } from './personas.js'
import { createDemoExperience } from './demo.js'

/**
 * The Phase 6 exit criterion: each persona's top three tasks can be finished
 * from the intent bar or the inbox, with no module screen involved.
 */
const HOUR = 60 * 60 * 1000
const SUBJECTS = {
  student: { id: 'student-full', roles: ['student'] },
}
const subjectFor = (persona) => SUBJECTS[persona] || { id: APPROVER_ACTORS[persona].id, role: persona, roles: [...APPROVER_ACTORS[persona].roles] }

const pick = (cards, work) => {
  const found = cards.find((card) => ({
    'academic-plan': card.plan[0].workUnitId.endsWith('academic-plan'),
    'planning-input': card.plan[0].workUnitId.endsWith('planning-input'),
    'exception-review': card.policyTrace.tasks.some((task) => task.role === 'financial_aid_reviewer'),
    escalated: card.urgency.escalated,
  }[work]))
  assert.ok(found, `the inbox offers a ${work} item`)
  return found
}

const perform = async (env, persona, task) => {
  const actor = APPROVER_ACTORS[persona]
  if (task.kind === 'ask') {
    const result = await env.desk.submit({ utterance: task.utterance, subject: subjectFor(persona), channel: 'web', answer: () => 'Confirm your plan, then check for holds.' })
    assert.equal(result.kind, task.expects)
    assert.ok(result.message.length > 0)
    return
  }
  if (persona === 'institution-admin') {
    env.clock.advance(49 * HOUR)
    env.proposals.escalateOverdue()
  }
  const inbox = env.desk.inbox(actor)
  if (task.kind === 'inbox-view') {
    assert.ok(inbox.items.length > 0, 'something is waiting')
    assert.ok(inbox.exceptions.length > 0, 'exceptions are called out')
    return
  }
  if (task.kind === 'metrics') {
    await env.desk.decide({ proposalId: inbox.items[0].id, action: 'approve', actor, rationale: 'Clearing the escalation.' })
    const summary = env.metrics.summary()
    assert.ok(summary.tasks >= 1 && summary.screensAvoided > 0)
    return
  }
  const card = pick(inbox.items, task.work)
  const changes = task.kind === 'modify' ? [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }] : []
  const result = await env.desk.decide({ proposalId: card.id, action: task.kind, actor, rationale: `Done as ${persona}.`, changes })
  assert.equal(result.ok, true, result.message)
  assert.equal(result.action, task.kind)
}

for (const [persona, tasks] of Object.entries(PERSONA_TASKS)) {
  test(`${persona}: all three top tasks finish from the intent bar or the inbox`, async () => {
    assert.equal(tasks.length, 3)
    for (const task of tasks) {
      assert.ok(['intent', 'inbox'].includes(task.entry), `${task.id} starts at the intent bar or the inbox`)
      const env = await createDemoExperience()
      await perform(env, persona, task)
      const summary = env.metrics.summary()
      assert.equal(summary.byRoute.module, 0, `${task.id} used no module screen`)
      if (task.kind !== 'inbox-view') assert.ok(summary.byRoute.intent + summary.byRoute.inbox >= 1, `${task.id} was recorded as completed`)
    }
  })
}

test('staff land on the inbox and students and guests on the overview', () => {
  assert.equal(landingViewFor({ roles: ['staff'] }), 'inbox')
  assert.equal(landingViewFor({ roles: ['institution-admin'] }), 'inbox')
  assert.equal(landingViewFor({ roles: ['enrollee', 'student'] }), 'overview')
  assert.equal(landingViewFor({ roles: ['guest'] }), 'overview')
  assert.equal(landingViewFor({}), 'overview')
  assert.equal(defaultApproverFor({ roles: ['institution-admin'] }).role, 'institution-admin')
  assert.equal(defaultApproverFor({ roles: ['staff'] }).role, 'advisor')
  assert.equal(defaultApproverFor({ roles: ['guest'] }), null)
})
