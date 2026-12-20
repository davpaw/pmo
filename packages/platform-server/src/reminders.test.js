import test from 'node:test'
import assert from 'node:assert/strict'
import { EMAIL_TEXT, MAX_ATTEMPTS, RETRY_AFTER_MS, SMS_TEXT, createReminderService } from './reminders.js'

// Step 8.27.5: consent, STOP, quiet hours, duplicate suppression, failure, the unset case and email simulation, with fake channels.

const NOON = Date.parse('2026-12-09T15:00:00Z')            // 10:00 in New York
const NIGHT = Date.parse('2026-12-09T03:00:00Z')           // 22:00 the evening before in New York
const NY = -300
const day = (offsetDays) => new Date(Date.parse('2026-12-09T17:00:00Z') + offsetDays * 86_400_000).toISOString()
const offer = (over = {}) => ({ studentId: 's1', status: 'accepted', deadline: day(5), tasks: { deposit: { status: 'open', dueAt: day(5) }, housing: { status: 'completed', dueAt: day(5) } }, smsConsent: { active: true, number: '+15551234567', wordingVersion: 'v1' }, ...over })

const setup = ({ rows = [offer()], clock = NOON, smsOk = true, smsConfigured = true, emails = { s1: 'ana@college.edu' }, emailSimulated = true } = {}) => {
  const store = new Map()
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  const sent = { sms: [], email: [] }, events = []
  let time = clock, smsResult = smsOk ? { ok: true } : { ok: false, code: 'provider_unavailable' }
  const service = createReminderService({
    storage, offers: () => rows, now: () => time, utcOffsetMinutes: NY, emailFor: (id) => emails[id] ?? null, log: (type, payload) => events.push({ type, ...payload }),
    sms: { configured: smsConfigured, send: async (message) => { sent.sms.push(message); return smsResult } },
    email: { deliver: async (message) => { sent.email.push(message); return emailSimulated ? { ok: true, simulated: true } : { ok: true } } },
  })
  return { service, sent, events, store, rows, clock: (value) => { time = value }, failSms: (result) => { smsResult = result } }
}

test('a reminder says only that an item is due, goes to a student with an active opt-in, and is sent once per due date and window', async () => {
  const t = setup()
  const first = await t.service.run()
  assert.deepEqual([first.sent, first.simulated], [1, 1])
  assert.deepEqual(t.sent.sms, [{ to: '+15551234567', text: SMS_TEXT }])
  assert.equal(t.sent.email[0].text, EMAIL_TEXT)
  for (const text of [SMS_TEXT, EMAIL_TEXT]) assert.doesNotMatch(text, /deposit|housing|\$|December|\d{4}/i, 'no amount, task or date')
  const again = await t.service.run()
  assert.deepEqual([again.sent, again.simulated], [0, 0])
  assert.equal(t.sent.sms.length, 1, 'a second run sends nothing')
  // A day before the date is a second window; it is also sent once.
  t.clock(Date.parse(day(0)) + 3600_000 * 0)
  t.clock(Date.parse(day(5)) - 20 * 3600_000)
  const dayBefore = await t.service.run()
  assert.equal(dayBefore.sent, 1); assert.equal(t.sent.sms.length, 2)
  await t.service.run()
  assert.equal(t.sent.sms.length, 2)
})

test('nothing is sent when no item is due soon, the offer is declined or expired, or the date has passed', async () => {
  for (const row of [offer({ status: 'declined' }), offer({ status: 'expired' }), offer({ deadline: day(30), tasks: { deposit: { status: 'open', dueAt: day(30) } } }), offer({ tasks: { deposit: { status: 'open', dueAt: day(-1) } } }), offer({ tasks: { deposit: { status: 'completed', dueAt: day(5) } } })]) {
    const t = setup({ rows: [row] })
    const summary = await t.service.run()
    assert.deepEqual([summary.sent, summary.simulated], [0, 0], JSON.stringify(row.status))
  }
  const open = setup({ rows: [offer({ status: 'open', tasks: {}, deadline: day(3) })] })
  assert.equal((await open.service.run()).sent, 1, 'an unanswered offer is a due item')
})

test('text needs a recorded, active opt-in and a valid number; email does not depend on it', async () => {
  for (const [consent, reason] of [[undefined, 'no_opt_in'], [{ active: false, number: '+15551234567' }, 'opted_out'], [{ active: true, number: '5551234567' }, 'no_valid_number']]) {
    const t = setup({ rows: [offer({ smsConsent: consent })] })
    const summary = await t.service.run()
    assert.equal(t.sent.sms.length, 0, reason)
    assert.equal(summary.refused[reason], 1, reason)
    assert.equal(summary.simulated, 1, 'the email is still simulated')
  }
})

test('STOP is honoured at once and on every later run, whatever the stored consent says', async () => {
  const t = setup()
  assert.equal(t.service.stop('s1').ok, true)
  assert.equal(t.service.isStopped('s1'), true)
  const summary = await t.service.run()
  assert.equal(t.sent.sms.length, 0)
  assert.equal(summary.refused.opted_out, 1)
  t.clock(Date.parse(day(5)) - 20 * 3600_000)
  await t.service.run()
  assert.equal(t.sent.sms.length, 0, 'still none a day before')
  assert.ok(t.events.some((event) => event.type === 'reminder.opted_out'))
})

test('nothing is sent in quiet hours; the reminder waits and goes out when they end, once', async () => {
  const t = setup({ clock: NIGHT })
  const quiet = await t.service.run()
  assert.equal(t.sent.sms.length + t.sent.email.length, 0)
  assert.equal(quiet.deferred, 2)
  t.clock(NOON)
  const morning = await t.service.run()
  assert.equal(morning.sent, 1); assert.equal(t.sent.sms.length, 1)
})

test('a failing proxy is retried after a pause, at most four times, and is then reported failed', async () => {
  const t = setup({ smsOk: false })
  const first = await t.service.run()
  assert.equal(first.failed, 1)
  assert.equal((await t.service.run()).failed, 0, 'not again at once')
  assert.equal(t.sent.sms.length, 1)
  let time = NOON
  for (let n = 1; n < MAX_ATTEMPTS; n++) { time += RETRY_AFTER_MS + 1; t.clock(time); await t.service.run() }
  assert.equal(t.sent.sms.length, MAX_ATTEMPTS)
  time += RETRY_AFTER_MS + 1; t.clock(time); await t.service.run()
  assert.equal(t.sent.sms.length, MAX_ATTEMPTS, 'no fifth try')
  assert.ok(t.events.some((event) => event.type === 'reminder.failed' && event.code === 'provider_unavailable'))
  t.failSms({ ok: true })
})

test('with the text proxy not configured nothing is sent and the refusal is logged once; the email still goes (simulated)', async () => {
  const t = setup({ smsConfigured: false })
  await t.service.run(); await t.service.run(); await t.service.run()
  assert.equal(t.sent.sms.length, 0)
  assert.equal(t.events.filter((event) => event.type === 'reminder.refused' && event.reason === 'sms_not_configured').length, 1)
  assert.equal(t.events.filter((event) => event.type === 'reminder.simulated').length, 1)
})

test('the ledger never holds a number, an address or the message text', async () => {
  const t = setup()
  await t.service.run(); t.service.stop('s2')
  const everything = JSON.stringify([t.events, [...t.store.values()]])
  assert.doesNotMatch(everything, /5551234567|ana@college|college\.edu|Sign in/)
  assert.ok(t.events.length >= 2 && t.events.every((event) => /^[0-9a-f]{16}$/.test(event.student)), 'students are referred to by a hash')
})

// Step 8.27.49: reminders follow the channels the student kept on their account.
const withChoices = (choices, over = {}) => {
  const t = setup(over)
  const store = new Map(), storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  const sent = { sms: [], email: [] }, events = []
  const service = createReminderService({
    storage, offers: () => t.rows, now: () => NOON, utcOffsetMinutes: NY, emailFor: () => 'ana@college.edu', log: (type, payload) => events.push({ type, ...payload }),
    choicesFor: (id) => choices[id] ?? null,
    sms: { configured: true, send: async (message) => { sent.sms.push(message); return { ok: true } } },
    email: { deliver: async (message) => { sent.email.push(message); return { ok: true } } },
  })
  return { service, sent, events }
}

test('a student who chose in-app only gets no email and no text', async () => {
  const t = withChoices({ s1: { email: false, text: false, inApp: true } })
  const summary = await t.service.run()
  assert.deepEqual([t.sent.sms.length, t.sent.email.length, summary.sent], [0, 0, 0])
  assert.equal(summary.refused.not_chosen, 2)
  assert.ok(t.events.every((event) => event.type === 'reminder.refused' && event.reason === 'not_chosen'))
})

test('email only reaches a student who chose email, and a text still needs the Home opt-in as well as the choice', async () => {
  const emailOnly = withChoices({ s1: { email: true, text: false, inApp: false } })
  await emailOnly.service.run()
  assert.deepEqual([emailOnly.sent.sms.length, emailOnly.sent.email.length], [0, 1])
  const textChosen = withChoices({ s1: { email: false, text: true, inApp: false } })
  await textChosen.service.run()
  assert.deepEqual([textChosen.sent.sms.length, textChosen.sent.email.length], [1, 0])
  const noOptIn = withChoices({ s1: { email: false, text: true, inApp: false } }, { rows: [offer({ smsConsent: null })] })
  const summary = await noOptIn.service.run()
  assert.equal(noOptIn.sent.sms.length, 0, 'choosing text here never turns texts on')
  assert.equal(summary.refused.no_opt_in, 1)
})

test('with no choices kept the defaults apply, and the audit names the channel and whether it was chosen, never the message', async () => {
  const none = withChoices({})
  await none.service.run()
  assert.deepEqual([none.sent.sms.length, none.sent.email.length], [1, 1])
  assert.ok(none.events.filter((event) => event.type === 'reminder.sent').every((event) => event.choice === 'default'))
  const chosen = withChoices({ s1: { email: true, text: true, inApp: false } })
  await chosen.service.run()
  const sentEvents = chosen.events.filter((event) => event.type === 'reminder.sent')
  assert.deepEqual(sentEvents.map((event) => [event.channel, event.choice]).sort(), [['email', 'chosen'], ['sms', 'chosen']])
  for (const event of chosen.events) assert.doesNotMatch(JSON.stringify(event), /ana@|\+1555|due\./i)
})
