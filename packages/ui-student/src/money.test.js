import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { toHtml } from '@highered/shared-ui'
import { renderMoney } from './money-view.js'
import { studentModule } from './index.js'
import { ACCEPTANCE_MESSAGES } from './acceptance-copy.js'
import { MONEY_MESSAGES } from './money-copy.js'
import { accountStatus, moneyOf, splitPlan } from './money-model.js'
import { moneyBindings } from './money-actions.js'
import { ACTION_PATHS } from './connected-actions.js'
import { eventsFor } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'
import { formattersFor } from './schedule-model.js'

// Step 8.27.11: the Money screen agrees with itself and with Home, and offers pay or a plan only as confirmed requests.
const clock = () => new Date('2026-12-08T14:00:00Z')
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock, preferences: { language, locale: language } }); store.navigate('money'); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const account = (over = {}) => ({ found: true, studentId: 'student-1', balanceCents: 124000, charges: [{ id: 'c1', term: 'Fall 2026', description: 'Tuition, 15 credits', amountCents: 920000, postedAt: '2026-08-01' }, { id: 'c2', term: 'Fall 2026', description: 'Student fees', amountCents: 64000, postedAt: '2026-08-01' }, { id: 'c3', term: 'Fall 2026', description: 'Dining plan', amountCents: 180000, postedAt: '2026-08-01' }],
  credits: [{ id: 'k1', kind: 'aid', description: 'Federal grant', amountCents: 310000, postedAt: '2026-09-01' }, { id: 'k2', kind: 'aid', description: 'Scholarship', amountCents: 480000, postedAt: '2026-09-01' }, { id: 'k3', kind: 'payment', description: 'Payment received', amountCents: 250000, postedAt: '2026-09-12' }], plan: null, offer: { installments: 3, installmentCents: 41334, totalCents: 124000 }, ...over })
const connected = (resources = {}, extra = {}) => ({ role: 'student', remote: true, route: 'money', preferences: { language: 'en-US', locale: 'en-US' }, scheduleNow: '2026-12-08T14:00:00Z', consent: {}, viewState: {},
  resources: { 'highered.finances.account-balance': { status: 'loaded', data: { data: account() } }, 'highered.student-aid.aid-summary': { status: 'loaded', data: { data: { found: true, receivedCents: 790000, disbursedCents: 790000, awards: [] } } },
    'highered.finances.plan-request-check': { status: 'loaded', data: { data: { found: true, fits: true, schedule: [{ number: 1, dueOn: '2027-01-07', amountCents: 41333 }, { number: 2, dueOn: '2027-02-06', amountCents: 41333 }, { number: 3, dueOn: '2027-03-08', amountCents: 41334 }] } } }, ...resources }, ...extra })

test('the figures add up: charges minus aid and payments is the balance, and the counts match the lists', () => {
  const model = moneyOf(connected())
  assert.equal(model.chargesCents - model.aidCents - model.paidCents, model.balanceCents)
  assert.equal(model.aidCount, model.credits.filter((row) => row.kind === 'aid').length)
  const demoModel = moneyOf({ ...connected(), resources: undefined, preferences: { language: 'en-US', locale: 'en-US' }, scheduleNow: '2026-12-08T14:00:00Z' })
  assert.equal(demoModel.source, 'demo')
  assert.equal(demoModel.chargesCents - demoModel.aidCents - demoModel.paidCents, demoModel.balanceCents)
  assert.equal(demoModel.aidCount, 2); assert.equal(demoModel.aidCents, 790000)
  assert.equal(demoModel.aidOffice.disbursedCents, demoModel.aidCents, 'the demonstration aid office and bill agree')
})

test('a plan splits like the platform: equal parts, the last takes the cents, one part every 30 days', () => {
  assert.deepEqual(splitPlan(124000, 3, '2026-12-08').map((part) => [part.number, part.dueOn, part.cents]), [[1, '2027-01-07', 41333], [2, '2027-02-06', 41333], [3, '2027-03-08', 41334]])
  assert.deepEqual(splitPlan(0, 3, '2026-12-08'), []); assert.deepEqual(splitPlan(1000, 1, '2026-12-08'), [])
})

test('demo: the due date is the date the Registration and events list shows, and the late fee names it', () => {
  const store = demo(), state = store.getState(), out = page(store)
  const day = eventsFor(state).find((item) => item.id === 'payment-due').day
  const written = plainOf(formattersFor(state).date(day, { dateStyle: 'long' }))
  assert.ok(out.includes(`Due ${written}`), 'the balance names the same day as the events list')
  assert.match(out, /data-money-late/); assert.ok(out.includes(`after ${written}`))
  assert.match(out, /\$1,240\.00/); assert.match(out, /2 awards applied/)
  assert.doesNotMatch(out, /minus aid/, 'how the balance is worked out is in the page explanation (8.2.38)')
  assert.doesNotMatch(out, /data-money-actions/, 'the demonstration offers no pay or plan')
  assert.equal((out.match(/<h1/g) ?? []).length, 1)
})

test('es-US: the whole screen is in Spanish with the locale\'s money and dates', () => {
  const out = page(demo('es-US'))
  assert.match(out, /Lo que debe/); assert.match(out, /Ayuda aplicada/); assert.match(out, /Vence el /)
  assert.doesNotMatch(out, /What you owe|Aid applied/)
})

test('the English and Spanish catalogs have the same keys and are in the shared catalog', () => {
  assert.deepEqual(Object.keys(MONEY_MESSAGES['es-US']).sort(), Object.keys(MONEY_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const key of Object.keys(MONEY_MESSAGES[language])) assert.equal(ACCEPTANCE_MESSAGES[language][key], MONEY_MESSAGES[language][key])
})

test('without Financial permission the assistant button explains how to allow it; with it, it asks', () => {
  const off = page(demo())
  assert.match(off, /data-money-assistant="off"/); assert.match(off, /Review Financial permission/); assert.match(off, /data-action="grant-and-ask"/); assert.match(off, /data-route="trust"/)
  const store = demo(); store.toggleConsent('ai-context:financial')
  const on = page(store)
  assert.match(on, /data-money-assistant="on"/); assert.match(on, /data-action="ask-preset"/); assert.doesNotMatch(on, /cannot see your bill/)
})

test('connected: figures come from the platform; no due date or late fee is invented without a plan', () => {
  const state = connected(), out = toHtml(renderMoney(state))
  assert.match(out, /No due date is published yet/); assert.doesNotMatch(out, /data-money-late|late fee/)
  assert.match(out, /data-money-actions/); assert.match(out, /Pay \$1,240\.00 now/); assert.match(out, /Set up a payment plan/)
  assert.match(out, /Part 1: \$413\.33, due January 7, 2027/); assert.match(out, /Part 3: \$413\.34, due March 8, 2027/)
  assert.doesNotMatch(out, /Alex Rivera/)
  const model = moneyOf(state)
  assert.equal(model.dueOn, null); assert.equal(model.lateFeeCents, null)
  assert.equal(model.offer.installments, 3)
})

test('connected: an active plan shows its progress and the next part; a disagreement between the aid office and the bill is said', () => {
  const state = connected({ 'highered.finances.account-balance': { status: 'loaded', data: { data: account({ plan: { installments: 3, paid: 1, installmentCents: 41334, nextDueAt: '2027-01-07' } }) } }, 'highered.student-aid.aid-summary': { status: 'loaded', data: { data: { found: true, receivedCents: 900000, disbursedCents: 700000, awards: [] } } } })
  const out = toHtml(renderMoney(state))
  assert.match(out, /data-money-plan="active"/); assert.match(out, /1 of 3 payments made/); assert.match(out, /due January 7, 2027/); assert.doesNotMatch(out, /Set up a payment plan/)
  assert.match(out, /data-money-aid-note="differs"/); assert.match(out, /\$7,000\.00 paid out and your bill shows \$7,900\.00 applied/)
  const model = moneyOf(state)
  assert.equal(model.plan.paid, 1); assert.equal(model.dueOn, '2027-01-07'); assert.equal(model.offer, null)
  assert.equal(model.aidOffice.disbursedCents, 700000)
})

test('connected: the account read decides what is shown when it is not ready', () => {
  assert.equal(accountStatus(connected()), 'ready')
  assert.equal(accountStatus(connected({ 'highered.finances.account-balance': { status: 'loading' } })), 'loading')
  assert.equal(accountStatus(connected({ 'highered.finances.account-balance': { status: 'no-result', data: { data: { found: false } } } })), 'none')
  assert.equal(accountStatus(connected({ 'highered.finances.account-balance': { status: 'not-loaded' } })), 'unavailable')
  assert.equal(moneyOf(connected({ 'highered.finances.account-balance': { status: 'no-result', data: { data: { found: false } } } })), null)
  assert.match(toHtml(renderMoney(connected({ 'highered.finances.account-balance': { status: 'not-loaded' } }))), /not a zero balance/)
  assert.match(toHtml(renderMoney(connected({ 'highered.finances.account-balance': { status: 'no-result', data: { data: { found: false } } } }))), /No bill is on file/)
})

const harness = (state, answer = { status: 202, body: { proposal: { id: 'p' } } }) => {
  const box = { state }, calls = []
  return { box, calls, store: { getState: () => box.state, setViewState: (patch) => { box.state = { ...box.state, viewState: { ...box.state.viewState, ...patch } }; return { ok: true } }, change: async (path, body) => { calls.push([path, body]); return typeof answer === 'function' ? answer(path, body) : answer } } }
}

test('connected: pay and plan are reviewed first, then sent to the governed finance paths, and never without review', async () => {
  const { box, calls, store } = harness(connected())
  assert.deepEqual(await moneyBindings.click['money-send'](store), { ok: false, code: 'NOT_CONFIRMED' }, 'no send without a review')
  await moneyBindings.click['money-ask'](store, { dataset: { what: 'pay' } })
  assert.equal(box.state.viewState.moneyUi.confirm, 'pay'); assert.equal(calls.length, 0)
  assert.deepEqual(await moneyBindings.click['money-send'](store), { ok: true })
  assert.deepEqual(calls[0], [ACTION_PATHS.payment, { payload: { amountCents: 124000 }, goal: 'Request a payment of my balance' }])
  await moneyBindings.click['money-ask'](store, { dataset: { what: 'plan' } })
  await moneyBindings.click['money-send'](store)
  assert.deepEqual(calls[1], [ACTION_PATHS.paymentPlan, { payload: { installments: 3 }, goal: 'Request a payment plan for my balance' }])
  assert.equal(ACTION_PATHS.payment, '/v1/finances/payment'); assert.equal(ACTION_PATHS.paymentPlan, '/v1/finances/payment-plan')
  assert.equal(box.state.viewState.moneyUi.notice.kind, 'sent')
})

test('connected: a refusal is shown and nothing else is sent; a zero balance or the demonstration offers nothing', async () => {
  const { box, store } = harness(connected(), { status: 403, body: { error: { code: 'CONSENT_REQUIRED' } } })
  await moneyBindings.click['money-ask'](store, { dataset: { what: 'pay' } })
  assert.deepEqual(await moneyBindings.click['money-send'](store), { ok: false, code: 'CONSENT_REQUIRED' })
  assert.equal(box.state.viewState.moneyUi.notice.code, 'CONSENT_REQUIRED')
  const zero = harness(connected({ 'highered.finances.account-balance': { status: 'loaded', data: { data: account({ balanceCents: 0 }) } } }))
  assert.deepEqual(await moneyBindings.click['money-ask'](zero.store, { dataset: { what: 'pay' } }), { ok: false, code: 'NOT_AVAILABLE' })
  const local = harness({ ...connected(), remote: false, resources: undefined })
  assert.deepEqual(await moneyBindings.click['money-ask'](local.store, { dataset: { what: 'pay' } }), { ok: false, code: 'NOT_AVAILABLE' })
  assert.deepEqual(await moneyBindings.click['money-ask'](store, { dataset: { what: 'refund' } }), { ok: false, code: 'NOT_AVAILABLE' })
})

test('the Money route reads the account, the aid summary and the plan check, and allows only the two finance request paths', () => {
  assert.deepEqual(studentModule.platform.screens.money.reads.map((read) => read.id), ['highered.finances.account-balance', 'highered.student-aid.aid-summary', 'highered.finances.plan-request-check', 'highered.student-aid.disbursement'])
  assert.equal(studentModule.platform.routes.money, undefined)
  for (const path of [ACTION_PATHS.payment, ACTION_PATHS.paymentPlan]) assert.equal(studentModule.platform.domain.allows(path, 'POST'), true)
  assert.equal(studentModule.platform.domain.allows('/v1/finances/refund', 'POST'), false)
})
