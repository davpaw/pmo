import test from 'node:test'
import assert from 'node:assert/strict'
import { validateIntent } from '../../../src/contracts/intent.js'
import { APPROVER_ACTORS } from './personas.js'
import { createDemoExperience } from './demo.js'

const student = { id: 'student-full', roles: ['student'] }
const HOUR = 60 * 60 * 1000
const setup = async () => {
  const sent = []
  const env = await createDemoExperience({ deliverCode: (message) => sent.push(message) })
  return { ...env, sent }
}
const { advisor, registrar, financial_aid_reviewer: aid, 'institution-admin': admin } = APPROVER_ACTORS
const capacityCard = (env) => env.desk.inbox(registrar).items[0]
const planCard = (env, subjectId = 'student-full') => env.desk.inbox(advisor).items.find((card) => card.subjectId === subjectId)

test('the same request on web and SMS makes the same kind of Intent and Proposal', async () => {
  const env = await setup()
  const before = env.proposals.list().length
  const web = await env.desk.submit({ utterance: 'Switch me to biology and graduate by May 2029', subject: { id: 'enrollee', roles: ['student'] }, channel: 'web' })
  const sms = await env.desk.submit({ utterance: 'Switch me to biology and graduate by May 2029', subject: { id: 'enrollee', roles: ['student'] }, channel: 'sms' })
  assert.equal(web.kind, 'program-change')
  assert.deepEqual(validateIntent(web.intent), [])
  assert.deepEqual(validateIntent(sms.intent), [])
  assert.deepEqual([web.intent.channel, sms.intent.channel], ['web', 'sms'])
  assert.equal(web.proposal.agentId, sms.proposal.agentId)
  assert.deepEqual(web.proposal.steps.map((step) => step.workUnitId), sms.proposal.steps.map((step) => step.workUnitId))
  assert.equal(env.proposals.list().length, before + 2)
  assert.match(web.message, /needs approval from your advisor/)
})

test('an unclear request asks a question and prepares nothing', async () => {
  const env = await setup()
  const before = env.proposals.list().length
  const result = await env.desk.submit({ utterance: 'Switch me to biology', subject: student })
  assert.equal(result.kind, 'clarify')
  assert.match(result.message, /By when/)
  assert.equal(env.proposals.list().length, before)
})

test('questions fall through to the host answer, and are counted when answered', async () => {
  const env = await setup()
  const answered = await env.desk.submit({ utterance: 'What do I need to do next?', subject: student, answer: ({ utterance }) => `Answering: ${utterance}` })
  assert.deepEqual([answered.kind, answered.message], ['answer', 'Answering: What do I need to do next?'])
  assert.equal(env.metrics.summary().byRoute.intent, 1)
  assert.equal((await env.desk.submit({ utterance: 'hello there', subject: student })).kind, 'answer')
})

test('a student can see where a request stands, and in whose hands', async () => {
  const env = await setup()
  const status = await env.desk.submit({ utterance: 'Where is my request?', subject: student })
  assert.equal(status.kind, 'status')
  assert.equal(status.items.length, 1)
  assert.match(status.message, /waiting for approval \(your advisor and financial aid\)/)
  assert.match((await env.desk.submit({ utterance: 'Where is my request?', subject: { id: 'someone-else', roles: ['student'] } })).message, /no open requests/)
})

test('each approver sees only what waits on their role, exceptions first', async () => {
  const env = await setup()
  const advisorInbox = env.desk.inbox(advisor)
  assert.equal(advisorInbox.counts.needsDecision, 2)
  assert.equal(advisorInbox.exceptions.length, 2)
  assert.ok(advisorInbox.items[0].urgency.score >= advisorInbox.items[1].urgency.score)
  assert.deepEqual(env.desk.inbox(registrar).items.map((card) => card.title), ['Prepare optimization inputs'])
  assert.equal(env.desk.inbox(aid).counts.needsDecision, 2)
  assert.equal(env.desk.inbox(admin).empty, true)
})

test('a card carries plan, reasons, policy trace, and simulated impact', async () => {
  const env = await setup()
  const card = capacityCard(env)
  assert.equal(card.plan.length, 3)
  assert.deepEqual(card.plan[0].adjustable.map((field) => field.field), ['sectionsToOpen', 'seatsPerSection'])
  assert.ok(card.rationale.length > 0)
  assert.ok(card.citations.length >= 3 && card.citations.every((citation) => citation.label))
  assert.equal(card.policyTrace.outcome, 'require_approval')
  assert.ok(card.policyTrace.lines.some((line) => /registrar/.test(line)))
  assert.deepEqual(card.policyTrace.tasks.map((task) => task.role), ['registrar', 'registrar', 'registrar'])
  assert.equal(card.impact.simulated, true)
  assert.match(card.impact.highlights[0], /from 10 to 0/)
  assert.ok(card.impact.scenarios.length >= 2)

  const risky = planCard(env, 'enrollee')
  assert.ok(risky.impact.violations.some((violation) => violation.code === 'deadline-missed'))
  assert.ok(risky.urgency.violations >= 1)
})

test('controls say why an action is unavailable instead of failing later', async () => {
  const env = await setup()
  const card = planCard(env)
  assert.equal(env.desk.card(card.id, advisor).controls.approve.enabled, true)
  assert.equal(env.desk.card(card.id, advisor).controls.modify.enabled, false)
  assert.match(env.desk.card(card.id, advisor).controls.modify.reason, /Nothing in this plan can be adjusted/)
  assert.match(env.desk.card(card.id, registrar).controls.approve.reason, /waiting on/)
  assert.match(env.desk.card(card.id, { kind: 'person', id: 'student-full', role: 'advisor', roles: ['advisor'] }).controls.approve.reason, /about yourself/)
})

test('approving needs a reason and the right role, and the audit trail records the decision', async () => {
  const env = await setup()
  const card = planCard(env)
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'approve', actor: advisor, rationale: '  ' })).code, 'RATIONALE_REQUIRED')
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'Looks fine.' })).code, 'NOT_ALLOWED')
  const approved = await env.desk.decide({ proposalId: card.id, action: 'approve', actor: advisor, rationale: 'Plan is sound.' })
  assert.equal(approved.ok, true)
  assert.equal(approved.proposal.status, 'awaiting_approval', 'financial aid still has to review')
  assert.equal(env.desk.inbox(advisor).items.some((item) => item.id === card.id), false, 'it left the advisor inbox')
  assert.equal(env.desk.inbox(aid).items.some((item) => item.id === card.id), true)

  const done = await env.desk.decide({ proposalId: card.id, action: 'approve', actor: aid, rationale: 'Aid is unaffected.' })
  assert.equal(done.proposal.status, 'approved')
  assert.equal(done.card.controls.run.enabled, true)
  const ran = await env.desk.run({ proposalId: card.id, actor: advisor })
  assert.equal(ran.proposal.status, 'executed')
  const types = env.audit.query({ proposalId: card.id }).map((entry) => entry.event.type)
  assert.ok(['proposal.approval_recorded', 'proposal.approved', 'proposal.executed'].every((type) => types.includes(type)))
  assert.equal(env.audit.verify().valid, true)
})

test('declining records the reason and ends the proposal', async () => {
  const env = await setup()
  const card = planCard(env, 'enrollee')
  const declined = await env.desk.decide({ proposalId: card.id, action: 'reject', actor: advisor, rationale: 'The deadline cannot be met.' })
  assert.equal(declined.proposal.status, 'rejected')
  assert.equal(env.desk.inbox(advisor).recent[0].status, 'rejected')
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'approve', actor: advisor, rationale: 'Too late.' })).code, 'NOT_ALLOWED')
})

test('adjusting revises the same proposal in place, re-simulated, and sends it back for approval', async () => {
  const env = await setup()
  const card = capacityCard(env)
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'modify', actor: registrar, rationale: 'Too many.', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 99 }] })).code, 'INVALID_CHANGE')
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'modify', actor: registrar, rationale: 'Nope.', changes: [{ stepIndex: 0, field: 'courseIds', value: 1 }] })).code, 'NOT_ADJUSTABLE')
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'modify', actor: registrar, rationale: 'Nothing.', changes: [] })).code, 'NO_CHANGES')
  assert.equal(env.proposals.get(card.id).status, 'awaiting_approval', 'failed adjustments change nothing')

  const countBefore = env.proposals.list().length
  const result = await env.desk.decide({ proposalId: card.id, action: 'modify', actor: registrar, rationale: 'The department can staff two sections.', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }] })
  assert.equal(result.ok, true)
  assert.equal(result.proposal.id, card.id, 'the proposal keeps its id')
  assert.equal(result.version, 2)
  const revised = env.proposals.get(card.id)
  assert.equal(revised.status, 'awaiting_approval')
  assert.equal(env.proposals.list().length, countBefore, 'no second proposal is created')
  assert.match(revised.history.at(-1).detail, /Adjusted to version 2: The department can staff two sections\./)
  assert.deepEqual(revised.versions.map((version) => [version.version, version.actor.id]), [[1, revised.agentId], [2, registrar.id]])
  assert.equal(revised.versions[0].steps[0].payload.sectionsToOpen, card.plan[0].adjustable[0].value)
  assert.equal(revised.steps[0].payload.sectionsToOpen, 2)
  assert.equal(revised.simulation.impacts.capacity.sectionsOpened, 4)
  assert.deepEqual(revised.approvals, [], 'approvals never carry over')
  assert.equal(env.desk.inbox(registrar).items[0].id, card.id)
  assert.equal(env.audit.query({ proposalId: card.id }).at(-1).event.type, 'proposal.revised')
  assert.equal((await env.desk.decide({ proposalId: card.id, action: 'modify', actor: advisor, rationale: 'x', changes: [{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }] })).code, 'NOT_ALLOWED')
  assert.equal(env.audit.verify().valid, true)
})

test('overdue approvals escalate to an administrator, who can then decide them', async () => {
  const env = await setup()
  assert.equal(env.desk.inbox(admin).empty, true)
  env.clock.advance(49 * HOUR)
  assert.ok(env.proposals.escalateOverdue().length > 0)
  const inbox = env.desk.inbox(admin)
  assert.ok(inbox.exceptions.length > 0 && inbox.exceptions.every((card) => card.urgency.escalated && card.urgency.overdue))
  const result = await env.desk.decide({ proposalId: inbox.items[0].id, action: 'approve', actor: admin, rationale: 'Unblocking the queue.' })
  assert.equal(result.ok, true)
})

test('an SMS approval needs the proposal-bound code before anything changes', async () => {
  const env = await setup()
  const card = capacityCard(env)
  const ref = card.ref

  assert.equal((await env.gateway.receive({ channel: 'sms', from: '+19990000', text: `APPROVE ${ref} ok` })).code, 'UNKNOWN_SENDER')
  assert.equal((await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${ref}` })).code, 'RATIONALE_REQUIRED')
  assert.equal((await env.gateway.receive({ channel: 'sms', from: '+15550100', text: `APPROVE ${ref} fine` })).code, 'NOT_FOUND')
  assert.equal(env.sent.length, 0, 'no code for an action that could not succeed')

  const direct = await env.desk.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'ok', channel: 'sms' })
  assert.equal(direct.code, 'STEP_UP_REQUIRED')

  const started = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${ref} Rooms are available.` })
  assert.equal(started.ok, true)
  assert.equal(env.sent.length, 1)
  assert.equal(started.reply.includes(env.sent[0].code), false)
  assert.equal(env.proposals.get(card.id).status, 'awaiting_approval', 'the command alone changes nothing')

  const wrong = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `CODE ${env.sent[0].code === '000000' ? '111111' : '000000'}` })
  assert.equal(wrong.code, 'STEP_UP_FAILED')
  assert.equal(env.proposals.get(card.id).status, 'awaiting_approval')

  const confirmed = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `CODE ${env.sent[0].code}` })
  assert.equal(confirmed.ok, true)
  assert.match(confirmed.reply, /approved/)
  assert.equal(env.proposals.get(card.id).status, 'approved')
  assert.equal(env.audit.query({ proposalId: card.id }).some((entry) => entry.event.type === 'proposal.approval_recorded' && entry.event.payload.rationale === 'Rooms are available.'), true)
  assert.equal((await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `CODE ${env.sent[0].code}` })).code, 'NO_CHALLENGE')
})

test('when the provider cannot send the code, the SMS decision is denied and nothing changes', async () => {
  for (const deliverCode of [() => ({ ok: false, reason: 'provider_unavailable' }), () => { throw new Error('provider down') }]) {
    const env = await createDemoExperience({ deliverCode })
    const card = capacityCard(env)
    const started = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${card.ref} Rooms are available.` })
    assert.equal(started.ok, false)
    assert.equal(started.code, 'STEP_UP_UNAVAILABLE')
    assert.match(started.reply, /nothing was approved/)
    assert.equal(env.stepUp.active({ actorId: registrar.id }), null)
    assert.equal(env.proposals.get(card.id).status, 'awaiting_approval')
    assert.equal((await env.gateway.receive({ channel: 'sms', from: '+15550101', text: 'CODE 123456' })).code, 'NO_CHALLENGE')
    assert.equal(env.audit.query({ proposalId: card.id }).some((entry) => entry.event.type === 'step_up.delivery_failed'), true)
    const direct = await env.desk.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'ok', channel: 'sms' })
    assert.equal(direct.code, 'STEP_UP_REQUIRED')
  }
})

test('the provider is told where to send the code, the code reuse is refused, and each rejection is audited', async () => {
  const env = await setup()
  const card = capacityCard(env)
  await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${card.ref} Rooms are available.` })
  assert.equal(env.sent[0].destination, '+15550101')

  await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `CODE ${env.sent[0].code === '000000' ? '111111' : '000000'}` })
  await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `CODE ${env.sent[0].code}` })
  const types = env.audit.query({ proposalId: card.id }).map((entry) => entry.event.type)
  assert.deepEqual(types.filter((type) => type.startsWith('step_up.')), ['step_up.issued', 'step_up.code_rejected', 'step_up.verified'])
  const text = JSON.stringify(env.audit.query({ proposalId: card.id }).map((entry) => entry.event))
  assert.equal(text.includes(env.sent[0].code), false)
  assert.equal(text.includes('+15550101'), false)
})

test('a code issued for one action cannot authorise another', async () => {
  const env = await setup()
  const card = capacityCard(env)
  const challenge = await env.stepUp.issue({ actorId: registrar.id, proposalId: card.id, action: 'approve', channel: 'sms' })
  const { token } = env.stepUp.verify({ challengeId: challenge.challengeId, code: env.sent[0].code })
  const swapped = await env.desk.decide({ proposalId: card.id, action: 'reject', actor: registrar, rationale: 'Changed my mind.', channel: 'sms', stepUpToken: token })
  assert.equal(swapped.code, 'STEP_UP_REQUIRED')
  assert.equal(env.proposals.get(card.id).status, 'awaiting_approval')
})

test('voice uses the same path, and SMS free text reaches the same desk', async () => {
  const env = await setup()
  const voice = await env.gateway.receive({ channel: 'voice', from: '+15550101', text: 'what needs my approval' })
  assert.match(voice.reply, /1 need your decision/)
  assert.equal((await env.gateway.receive({ channel: 'sms', from: '+15550101', text: 'inbox' })).reply, voice.reply)
  const review = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: 'Which students are at risk of not graduating on time?' })
  assert.match(review.reply, /already waiting/)
  assert.ok(review.reply.length <= 320)
})

test('a capacity review is not repeated while one is already waiting', async () => {
  const env = await setup()
  const before = env.proposals.list().length
  const again = await env.desk.submit({ utterance: 'Where are the capacity bottlenecks?', subject: { id: registrar.id, role: 'registrar', roles: ['registrar'] } })
  assert.equal(again.kind, 'capacity-review')
  assert.equal(env.proposals.list().length, before)
})

test('the inbox and the metric survive a reload through shared storage', async () => {
  const { createMemoryStorage } = await import('@highered/demo-state')
  const storage = createMemoryStorage()
  const first = await createDemoExperience({ storage })
  const card = first.desk.inbox(registrar).items[0]
  await first.desk.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'Yes.' })
  const second = await createDemoExperience({ storage })
  assert.equal(second.proposals.get(card.id).status, 'approved')
  assert.equal(second.proposals.list().length, first.proposals.list().length, 'restored, not re-seeded')
  assert.equal(second.metrics.summary().byRoute.inbox, 1)
  await first.desk.submit({ utterance: 'Switch me to biology and graduate by May 2029', subject: { id: 'enrollee', roles: ['student'] } })
  second.sync()
  assert.equal(second.proposals.list().length, first.proposals.list().length)
})

test('the SMS and voice approval prompt says what approving does, from the injected notice, and never "before this takes effect"', async () => {
  const outbox = 'Approving records this decision and sends it to student accounts to carry out in the billing system. It does not change the student\'s account by itself.'
  const seen = []
  const env = await createDemoExperience({ deliverCode: () => {}, effectNotice: (proposal) => { seen.push(proposal.id); return outbox } })
  const card = capacityCard(env)
  const approve = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${card.ref} Rooms are available.` })
  assert.ok(approve.reply.includes('sends it to student accounts'))
  assert.match(approve.reply, /reply CODE <digits>/, 'the instruction is kept')
  assert.deepEqual(seen, [card.id])
  const voice = await env.gateway.receive({ channel: 'voice', from: '+15550101', text: `APPROVE ${card.ref} Rooms are available.` })
  assert.ok(voice.reply.includes('does not change the student\'s account by itself'))
  const reject = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `REJECT ${card.ref} Not now.` })
  assert.equal(reject.reply.includes('student accounts'), false, 'declining is not what the notice describes')

  const direct = await env.desk.decide({ proposalId: card.id, action: 'approve', actor: registrar, rationale: 'ok', channel: 'sms' })
  assert.equal(direct.code, 'STEP_UP_REQUIRED')
  assert.ok(direct.message.includes('sends it to student accounts'))
  for (const text of [approve.reply, voice.reply, reject.reply, direct.message]) assert.equal(/before this takes effect/i.test(text), false)
})

test('a long notice is shortened so the text message still carries the instruction, and without a notice nothing false is said', async () => {
  const env = await createDemoExperience({ deliverCode: () => {}, effectNotice: () => 'It sends this to the office. '.repeat(40) })
  const card = capacityCard(env)
  const sms = await env.gateway.receive({ channel: 'sms', from: '+15550101', text: `APPROVE ${card.ref} Rooms are available.` })
  assert.ok(sms.reply.length <= 320)
  assert.match(sms.reply, /reply CODE <digits> using the code sent to your registered device\. It expires at \d\d:\d\d UTC\.$/)

  const plain = await setup()
  const direct = await plain.desk.decide({ proposalId: capacityCard(plain).id, action: 'approve', actor: registrar, rationale: 'ok', channel: 'sms' })
  assert.equal(direct.code, 'STEP_UP_REQUIRED')
  assert.equal(/takes effect/i.test(direct.message), false)
})
