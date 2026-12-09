import test from 'node:test'
import assert from 'node:assert/strict'
import { createInboundSms, isStopReply, numberKey } from './sms-inbound.js'
import { createHarness } from './test-harness.js'

// Step 8.27.8: an inbound STOP reply opts a student out; the caller is authenticated; the answer never reveals what is on file.

const TOKEN = 'inbound-test-token-0123456789'
const PATH = '/v1/platform/inbound/sms'
const offers = [
  { studentId: 's1', smsConsent: { active: true, number: '+15551234567' } },
  { studentId: 's2', smsConsent: { active: true, number: '+15557654321' } },
  { studentId: 's3' },
]
const rig = () => {
  const stopped = [], events = []
  const inbound = createInboundSms({ token: TOKEN, offers: () => offers, stop: (id) => stopped.push(id), log: (type, payload) => events.push({ type, ...payload }) })
  const h = createHarness({ apiOptions: { inboundSms: inbound } })
  const post = (body, token = TOKEN) => h.call(null, 'POST', PATH, { body, headers: token === null ? {} : { 'x-internal-token': token } })
  return { stopped, events, post, inbound }
}

test('stop words are whole replies only, in any case, with closing punctuation', () => {
  for (const word of ['STOP', 'stop', ' Stop. ', 'STOPALL', 'unsubscribe', 'Cancel', 'END', 'quit!']) assert.equal(isStopReply(word), true, word)
  for (const word of ['please stop', 'stopping', 'START', 'help', '', null, 'x'.repeat(100)]) assert.equal(isStopReply(word), false, String(word))
})

test('numbers match with or without the plus and punctuation, and a malformed one matches nothing', () => {
  assert.equal(numberKey('+1 (555) 123-4567'), numberKey('15551234567'))
  for (const bad of ['', '123', 'abc', null, undefined, '+0123456789']) assert.equal(numberKey(bad), null, String(bad))
})

test('a missing or wrong token is refused and changes nothing', async () => {
  const { post, stopped } = rig()
  assert.equal((await post({ from: '+15551234567', text: 'STOP' }, null)).status, 401)
  assert.equal((await post({ from: '+15551234567', text: 'STOP' }, 'wrong-token')).status, 401)
  assert.equal((await post({ from: '+15551234567', text: 'STOP' }, '')).status, 401)
  assert.deepEqual(stopped, [])
})

test('with no token configured nobody is authenticated', () => {
  const inbound = createInboundSms({ token: '', offers: () => [], stop: () => assert.fail('stopped') })
  assert.equal(inbound.authentic(''), false)
  assert.equal(inbound.authentic('anything'), false)
})

test('a STOP from a number on file opts that student out; an unknown number and a non-STOP reply change nothing, and all answer alike', async () => {
  const { post, stopped, events } = rig()
  const known = await post({ from: '15551234567', text: 'stop' })
  const unknown = await post({ from: '+15550000000', text: 'STOP' })
  const other = await post({ from: '+15557654321', text: 'thanks' })
  assert.deepEqual(stopped, ['s1'])
  for (const response of [known, unknown, other]) { assert.equal(response.status, 200); assert.deepEqual(response.body, { ok: true }) }
  assert.deepEqual(known.body, unknown.body)
  const everything = JSON.stringify([known, unknown, other, events])
  assert.ok(!/1555|555123|5557654/.test(everything), 'no number appears in an answer or a log')
})

test('a malformed body is answered like any other and stops no one', async () => {
  const { post, stopped } = rig()
  for (const body of [{}, { from: 5, text: 'STOP' }, { from: '+15551234567' }, null]) assert.equal((await post(body)).status, 200)
  assert.deepEqual(stopped, [])
})

test('without an inbound handler the route does not exist', async () => {
  const h = createHarness()
  assert.equal((await h.call(null, 'POST', PATH, { body: { from: '+15551234567', text: 'STOP' } })).status, 404)
})

test('after a STOP from the number on file the reminder service sends that student no text, and still texts the others', async () => {
  const { createReminderService } = await import('./reminders.js')
  const day = (n) => new Date(Date.parse('2026-12-09T17:00:00Z') + n * 86_400_000).toISOString()
  const rows = ['s1', 's2'].map((studentId, i) => ({ studentId, status: 'accepted', deadline: day(5), tasks: { deposit: { status: 'open', dueAt: day(5) } }, smsConsent: { active: true, number: ['+15551234567', '+15557654321'][i] } }))
  const store = new Map(), texted = []
  const service = createReminderService({
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, offers: () => rows, now: () => Date.parse('2026-12-09T15:00:00Z'), utcOffsetMinutes: -300,
    sms: { configured: true, send: async (message) => { texted.push(message.to); return { ok: true } } }, email: { deliver: async () => ({ ok: true, simulated: true }) },
  })
  createInboundSms({ token: TOKEN, offers: () => rows, stop: (id) => service.stop(id) }).handle({ from: '+1 555 123 4567', text: 'Stop' })
  await service.run()
  assert.deepEqual(texted, ['+15557654321'])
})
