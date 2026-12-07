import test from 'node:test'
import assert from 'node:assert/strict'
import { agreementCurrent, asProposer, createModelGateway, describeModelConfig, resolveModelConfig } from './index.js'

// Step 3.5.8: a person's free text goes only to a provider with a current agreement, a restricted matter never leaves,
// and canary names, amounts and identifiers are masked in what does leave.

const BASE = Object.freeze({
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-primary-test-1111',
  HIGHERED_AI_PRIMARY_MODEL: 'text-a', HIGHERED_AI_PRIMARY_SPEECH_MODEL: 'ears-a',
  HIGHERED_AI_BACKUP_BASE_URL: 'https://backup.example/v1', HIGHERED_AI_BACKUP_API_KEY: 'sk-backup-test-2222', HIGHERED_AI_BACKUP_MODEL: 'text-b',
})
const PRIMARY_AGREED = Object.freeze({ HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://northstar/primary', HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2027-06-30' })
const BACKUP_AGREED = Object.freeze({ HIGHERED_AI_BACKUP_AGREEMENT_REFERENCE: 'agreement://northstar/backup' })
const DAY = Date.parse('2026-12-04T12:00:00Z')
const CATALOG = [
  { id: 'highered.registration.schedule', label: 'See my class schedule', examples: ['What is my schedule?', 'Show my classes'] },
  { id: 'highered.finances.balance', label: 'Check my account balance', examples: ['What do I owe?', 'What is my balance?'] },
  { id: 'highered.aid.status', label: 'Check my financial aid', examples: ['How do I apply for financial aid?'] },
  { id: 'highered.health.appointment', label: 'Book a health appointment', examples: ['I need to see a nurse'] },
]

const recorder = (reply = '{"workUnitId":"highered.registration.schedule","confidence":0.9,"clarify":null}') => {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ host: new URL(url).host, body: init.body ? String(init.body) : '' })
    if (String(url).includes('/audio/transcriptions')) return new Response(JSON.stringify({ text: 'show my schedule' }), { status: 200 })
    return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status: 200 })
  }
  return { calls, fetch }
}
const gatewayFor = (env, rec, now = () => DAY) => createModelGateway({ config: resolveModelConfig(env), fetch: rec.fetch, now })

test('each connection reads its agreement reference and review date, and status shows them without any key', () => {
  const config = resolveModelConfig({ ...BASE, ...PRIMARY_AGREED, HIGHERED_AI_BACKUP_AGREEMENT_REVIEW: 'next spring' })
  const [primary, backup] = config.connections
  assert.deepEqual(primary.agreement, { reference: 'agreement://northstar/primary', reviewBy: '2027-06-30' })
  assert.equal(backup.agreement, null)
  assert.ok(config.issues.some((line) => /backup: the agreement review date is not a YYYY-MM-DD date/.test(line)))
  assert.ok(config.issues.some((line) => /backup: an agreement review date is set without an agreement reference/.test(line)))
  assert.ok(config.warnings.some((line) => /backup has no recorded agreement/.test(line)))
  const described = describeModelConfig(config)
  assert.deepEqual(described.connections.map((item) => item.agreement), [{ reference: 'agreement://northstar/primary', reviewBy: '2027-06-30' }, null])
  assert.doesNotMatch(JSON.stringify(described), /sk-primary|sk-backup/)
  assert.equal(agreementCurrent(primary, '2027-06-30'), true)
  assert.equal(agreementCurrent(primary, '2027-07-01'), false)
})

test('with no agreement, no free text leaves: text is read by the rules, speech, relay and free-text completion are refused', async () => {
  const rec = recorder()
  const gateway = gatewayFor({ ...BASE, HIGHERED_AI_AIROUTER_ENABLED: 'true', HIGHERED_AI_AIROUTER_BASE_URL: 'https://router.example' }, rec)
  const read = await gateway.understand({ text: 'What is my schedule?', catalog: CATALOG })
  assert.equal(read.ok, true)
  assert.equal(read.data.source, 'rules')
  assert.equal(read.data.workUnitId, 'highered.registration.schedule')
  assert.ok(read.route.attempts.every((attempt) => attempt.skipped === 'no_agreement'))
  const heard = await gateway.route({ audio: Buffer.from('fake-audio').toString('base64'), mime: 'audio/webm', catalog: CATALOG })
  assert.equal(heard.code, 'AI_AGREEMENT_REQUIRED')
  assert.equal((await gateway.relay({ request: { operation: 'chat' } })).code, 'AI_AGREEMENT_REQUIRED')
  assert.equal((await gateway.complete({ system: 'Design a report.', user: 'Enrollment by college', freeText: true })).code, 'AI_AGREEMENT_REQUIRED')
  assert.equal(rec.calls.length, 0, 'nothing was sent to any provider')
  // System text that is not a person's free text still uses the model.
  assert.equal((await gateway.complete({ system: 'Write the step-up message.', user: 'Your code is ready.' })).ok, true)
  assert.equal(rec.calls.length, 1)
})

test('only a connection with an agreement receives free text; the one without is skipped and recorded', async () => {
  const rec = recorder()
  const read = await gatewayFor({ ...BASE, ...BACKUP_AGREED }, rec).understand({ text: 'Show my classes please', catalog: CATALOG })
  assert.equal(read.data.source, 'model')
  assert.deepEqual(rec.calls.map((call) => call.host), ['backup.example'])
  assert.deepEqual(read.route.attempts, [{ connection: 'primary', ok: false, skipped: 'no_agreement' }, { connection: 'backup', ok: true }])
})

test('an agreement past its review date stops free text until it is reviewed', async () => {
  const rec = recorder()
  const env = { ...BASE, ...PRIMARY_AGREED, HIGHERED_AI_ORDER: 'primary' }
  const late = gatewayFor(env, rec, () => Date.parse('2027-07-01T09:00:00Z'))
  const read = await late.understand({ text: 'Show my classes', catalog: CATALOG })
  assert.equal(read.data.source, 'rules')
  assert.equal(rec.calls.length, 0)
  await gatewayFor(env, rec).understand({ text: 'Show my classes', catalog: CATALOG })
  assert.equal(rec.calls.length, 1)
})

const CANARY_NAMES = /Priya|Raman|Jordan|Okafor|Nguyen/
const CANARY_HEALTH = /bipolar|diagnos|migraine|therap|pregnan|medication/i

test('canary diagnoses typed into free text never reach an outbound request', async () => {
  const rec = recorder()
  const gateway = gatewayFor({ ...BASE, ...PRIMARY_AGREED, ...BACKUP_AGREED }, rec)
  for (const text of [
    'Dr. Priya Raman says my bipolar diagnosis means I need an extension',
    'My migraines are getting worse, can I book a health appointment?',
    'I am pregnant and need to change my housing',
    'My therapist wants me to drop a class',
  ]) {
    const read = await gateway.understand({ text, catalog: CATALOG })
    assert.equal(read.ok, true, text)
    assert.equal(read.route.withheld, 'restricted_text', text)
    assert.equal(read.data.source, 'rules', text)
  }
  assert.equal((await gateway.complete({ system: 'Answer.', user: 'Summarise my medication history', freeText: true })).code, 'AI_SENSITIVE_TEXT')
  const proposer = asProposer(gateway)
  await assert.rejects(proposer({ question: 'Students with a bipolar diagnosis by college' }), /restricted matter/)
  assert.equal(rec.calls.length, 0)
  assert.doesNotMatch(JSON.stringify(rec.calls), CANARY_HEALTH)
})

test('canary names, amounts and identifiers are masked in what does leave, and everyday requests still reach the model', async () => {
  const rec = recorder()
  const gateway = gatewayFor({ ...BASE, ...PRIMARY_AGREED, ...BACKUP_AGREED }, rec)
  await gateway.understand({ text: 'Can my roommate Jordan Okafor see my schedule? I owe $1,250.50 and my id is S12345678', catalog: CATALOG })
  await gateway.understand({ text: 'Professor Nguyen moved my class, what is my schedule now?', catalog: CATALOG })
  const sent = rec.calls.map((call) => JSON.parse(JSON.parse(call.body).messages[1].content).request)
  assert.deepEqual(sent, [
    'Can my roommate [name] see my schedule? I owe [amount] and my id is [id]',
    '[name] moved my class, what is my schedule now?',
  ])
  assert.doesNotMatch(JSON.stringify(rec.calls), CANARY_NAMES)
  // No false positives on ordinary words: "aid", "paid", "said" and "financial" are not restricted.
  for (const text of ['How do I apply for financial aid?', 'I paid my bill but it still shows a hold', 'My advisor said to check my balance']) {
    const read = await gateway.understand({ text, catalog: CATALOG })
    assert.equal(read.route.withheld, undefined, text)
  }
  assert.equal(rec.calls.length, 5)
  // A titled name in a report question is masked; the report's own capitalised labels are kept.
  await asProposer(gateway)({ question: 'Ask Dr. Raman for Fall Enrollment by College' })
  assert.match(rec.calls.at(-1).body, /Ask \[name\] for Fall Enrollment by College/)
})

test('redactText uses the dictionary-owned rules: the phone format it used to leak is masked, and a college\'s own rules are added', async () => {
  const { redactText } = await import('./index.js')
  const { maskingRulesFromAttributes } = await import('../../../src/contracts/data-dictionary.js')
  assert.equal(redactText('call +1 (555) 867 5309 or e@school.edu'), 'call [phone] or [email]')
  assert.equal(redactText('owes $500 to Dr. Raman'), 'owes $500 to Dr. Raman', 'identifiers only: amounts and names are not masked here')
  const { rules } = maskingRulesFromAttributes([{ name: 'permit', type: 'string', personalData: true, pattern: '^PRM-\\d{5}$' }])
  assert.equal(redactText('permit PRM-12345', { rules }), 'permit [id]')
})
