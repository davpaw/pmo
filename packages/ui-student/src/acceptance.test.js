import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { studentModule } from './index.js'
import { renderAcceptance } from './acceptance-view.js'
import { PLAN_CATALOG, SAMPLE_PHOTO_REF, checkHousing, choosePlan, initialAcceptance, offerState, requestIdCard, respond, saveHousing, setSms, skipHousing, tasksView } from './acceptance-model.js'

// Step 8.27.3: accepting an offer, an optional SMS opt-in, housing preferences, and what is due.

const NOW = '2026-12-08T14:00:00Z', NOW_MS = Date.parse(NOW)
const clock = () => new Date(NOW)
const host = () => createHost({ modules: [studentModule], clock })
const page = (store) => renderAppHtml(store.getState(), store.meta)
// The student's own preferences are a section of the kernel's one Preferences page (8.2.62), not a route.
const prefsSection = (store) => toHtml(store.meta.views.student.preferencesSection(store.getState(), store.meta))
const GOOD = { sleep: 'early', guests: 'rarely', cleanliness: '4', smokes: 'no', needsAccessibleRoom: false, accessibleRoomConsent: false, ranks: ['oak-hall', 'elm-house'] }
const open = () => initialAcceptance(NOW)
const accepted = (extra = {}) => respond(open(), { decision: 'accept', ...extra }, NOW_MS).acceptance

test('an open offer asks for a decision; nothing shows when there is no offer', () => {
  assert.equal(offerState(open(), NOW_MS), 'open')
  assert.equal(offerState(null, NOW_MS), 'none')
  assert.equal(toHtml(renderAcceptance({ acceptance: null })), '')
  const out = page(host())
  assert.match(out, /Your offer of admission/)
  assert.match(out, /Accept my offer/); assert.match(out, /Decline my offer/)
  assert.match(out, /\$500\.00/)
  assert.match(out, /December 22, 2026/)
})

test('accepting opens the deposit, housing, student ID and meal plan tasks due at the deadline; declining closes everything; a second answer is refused', () => {
  const acc = accepted()
  assert.equal(acc.status, 'accepted')
  assert.deepEqual(tasksView(acc, NOW_MS).map((task) => [task.id, task.status, task.dueAt]), ['deposit', 'housing', 'student-id', 'meal-plan'].map((id) => [id, 'open', acc.deadline]))
  assert.equal(respond(acc, { decision: 'decline' }, NOW_MS).code, 'OFFER_RESPONSE_INVALID')
  const declined = respond(open(), { decision: 'decline' }, NOW_MS).acceptance
  assert.deepEqual(tasksView(declined, NOW_MS), [])
  assert.equal(declined.status, 'declined')
  const late = Date.parse(open().deadline) + 1
  assert.equal(offerState(open(), late), 'expired')
  assert.equal(respond(open(), { decision: 'accept' }, late).code, 'OFFER_RESPONSE_INVALID')
  assert.deepEqual(tasksView(acc, Date.parse(acc.deadline) + 1).map((task) => task.status), ['overdue', 'overdue', 'overdue', 'overdue'], 'an unfinished task past its date is overdue')
})

test('the open offer shows a composed personalized presentation and applicable next steps', () => {
  const store = host()
  const out = page(store)
  assert.match(out, /data-composed-offer/)
  assert.match(out, /Congratulations on your admission/)
  assert.match(out, /Dietrich School of Arts and Sciences/)
  assert.match(out, /Pay your enrollment deposit/)
  assert.match(out, /Get your student ID/)
  assert.match(out, /data-journey="preview"/)
})

test('the SMS opt-in is optional, explicit, validated, and never blocks accepting', () => {
  assert.equal(accepted().sms.active, false)
  assert.equal(accepted({ smsOn: false, smsNumber: 'garbage' }).sms.active, false)
  const bad = respond(open(), { decision: 'accept', smsOn: true, smsNumber: '555-1212' }, NOW_MS)
  assert.deepEqual([bad.ok, bad.code, bad.errors], [false, 'SMS_OPT_IN_INVALID', { smsNumber: 'invalid' }])
  const on = accepted({ smsOn: true, smsNumber: '+1 (555) 123-4567' })
  assert.equal(on.sms.active, true)
  assert.equal(on.sms.number, '+15551234567')
  const off = setSms(on, { on: false }, NOW_MS).acceptance
  assert.equal(off.sms.active, false)
  assert.deepEqual(off.sms.history.map((event) => event.type), ['granted', 'revoked'])
  assert.equal(setSms(off, { on: false }, NOW_MS).code, 'SMS_OPT_IN_NOT_ACTIVE')
  assert.equal(setSms(off, { on: true, number: 'x' }, NOW_MS).code, 'SMS_OPT_IN_INVALID')
})

test('the housing request validates each field, needs consent for an accessible room, and completes the task with an evidence reference', () => {
  assert.deepEqual(checkHousing(GOOD), {})
  assert.deepEqual(checkHousing({ ...GOOD, sleep: '', guests: 'x', cleanliness: '9', smokes: '' }), { sleep: 'required', guests: 'required', cleanliness: 'invalid', smokes: 'required' })
  assert.deepEqual(checkHousing({ ...GOOD, needsAccessibleRoom: true }), { accessibleRoomConsent: 'consent' })
  assert.deepEqual(checkHousing({ ...GOOD, ranks: ['oak-hall', 'oak-hall'] }), { ranks: 'duplicate' })
  assert.deepEqual(checkHousing({ ...GOOD, ranks: ['nowhere'] }), { ranks: 'invalid' })
  const acc = accepted()
  const refused = saveHousing(acc, { ...GOOD, needsAccessibleRoom: true }, NOW_MS)
  assert.equal(refused.ok, false)
  assert.equal(acc.housing.request, null, 'a refused save stores nothing')
  const saved = saveHousing(acc, GOOD, NOW_MS).acceptance
  assert.equal(saved.housing.request.status, 'requested')
  assert.equal(saved.housing.request.purpose, 'housing-assignment-request')
  assert.equal(saved.tasks.housing.status, 'completed')
  assert.match(saved.tasks.housing.evidenceRef, /^housing-preference:/)
  assert.equal(saveHousing(open(), GOOD, NOW_MS).code, 'OFFER_RESPONSE_INVALID')
  assert.equal(skipHousing(acc, NOW_MS).acceptance.tasks.housing.status, 'open')
})

test('the screen: accept needs a confirmation that states the consequence, then shows the tasks and the housing form', () => {
  const store = host()
  assert.equal(store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }).ok, true)
  assert.equal(store.getState().acceptance.status, 'open', 'asking is not accepting')
  assert.match(page(store), /Accepting tells the college you plan to enroll/)
  store.offerBack()
  assert.doesNotMatch(page(store), /Accepting tells the college/)
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' })
  assert.equal(store.offerConfirm().ok, true)
  const out = page(store)
  assert.match(out, /You accepted your offer/)
  assert.match(out, /data-task="deposit"/); assert.match(out, /data-task="housing"/)
  assert.doesNotMatch(out, /data-housing-wizard/, 'the housing wizard lives on the Housing screen')
  assert.match(out, /data-action="navigate" data-route="housing"/)
  store.navigate('housing')
  const housing = page(store)
  assert.match(housing, /data-housing-wizard data-can-skip="true" data-housing-step="sleep"/)
  assert.match(housing, /a request, not a room assignment|request, not a room assignment/i)
  store.navigate('home')
  assert.equal(store.getState().flash.text, 'You accepted your offer. Four tasks are open.')
})

test('a bad number is shown on the field and nothing is confirmed; saving with a missing field names it', () => {
  const store = host()
  const refused = store.offerAsk({ decision: 'accept', smsOn: true, smsNumber: '555' })
  assert.equal(refused.ok, false)
  assert.doesNotMatch(page(store), /Accepting tells the college/)
  // The number field lives on Preferences since 8.27.19; the refusal is shown there.
  store.toggleHomeCard('prefs')
  const prefs = prefsSection(store)
  assert.match(prefs, /aria-invalid="true" aria-describedby="sms-number-preferences-error"/)
  assert.match(prefs, /id="sms-number-preferences-error" role="alert"/)
  store.navigate('home')
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.navigate('housing')
  assert.equal(store.saveHousing({ ...GOOD, sleep: '' }).ok, false)
  const form = page(store)
  assert.match(form, /data-housing-step="review"/, 'a refused save returns to Review')
  assert.match(form, /class="ds-wizard__error" role="alert">Some required answers are missing/)
  assert.match(form, /ds-wizard__row--bad"><dt>Sleep<\/dt><dd>Not answered <b class="ds-wizard__needed">Needed/, 'the missing field is named')
  assert.match(form, /<dt>Guests<\/dt><dd>Rarely/, 'the other answers stay in the wizard')
  assert.equal(store.saveHousing(GOOD).ok, true)
  const done = page(store)
  assert.match(done, /data-housing-saved/)
  assert.match(done, /This is a request, not a room assignment/)
  assert.match(done, /Oak Hall and Elm House/)
  assert.doesNotMatch(done, /data-housing-wizard/)
  store.editHousing()
  const editing = page(store)
  assert.match(editing, /data-housing-wizard data-can-skip="false"/, 'a saved request can be changed; Skip for now is then a way out, not a skip')
  assert.match(editing, /aria-pressed="true"[^>]*>Early</, 'Change my preferences starts from the saved answers')
})

test('skip keeps the task open; the opt-in is managed from Preferences; a number is never shown back', () => {
  const store = host()
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.skipHousing()
  store.navigate('housing')
  assert.match(page(store), /You skipped this for now/)
  store.navigate('home')
  assert.equal(store.getState().acceptance.tasks.housing.status, 'open')
  assert.equal(store.setSmsOptIn({ on: true, number: 'bad' }).ok, false)
  assert.equal(store.setSmsOptIn({ on: true, number: '+15551234567' }).ok, true)
  store.toggleHomeCard('prefs')
  const out = prefsSection(store)
  assert.match(out, /Text reminders are on/)
  assert.doesNotMatch(out, /5551234567/)
  store.setSmsOptIn({ on: false })
  assert.match(prefsSection(store), /Text reminders are off/)
})

test('the screen is in Spanish for a Spanish preference, with dates and amounts for the locale', () => {
  const store = host()
  const es = { ...store.getState(), preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' } }
  const out = toHtml(renderAcceptance(es))
  assert.match(out, /Su oferta de admisión/); assert.match(out, /Aceptar mi oferta/)
  assert.match(out, /22 de diciembre de 2026/)
  assert.match(out, /\$500\.00/)
  assert.doesNotMatch(out, /Accept my offer/)
})

test('the assistant points at the screen and never accepts or saves for the student', () => {
  const store = host()
  store.ask('I want to accept my offer')
  let state = store.getState()
  assert.equal(state.answer.kind, 'info')
  assert.match(state.answer.lines.join(' '), /do not accept for you/)
  assert.equal(state.answer.action.route, 'registration')
  assert.equal(state.acceptance.status, 'open')
  store.ask('Set my dorm preferences')
  state = store.getState()
  assert.match(state.answer.lines.join(' '), /open once you accept your offer/)
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.ask('Set my dorm preferences')
  state = store.getState()
  assert.match(state.answer.lines.join(' '), /housing task is open until December 22, 2026/)
  assert.equal(state.acceptance.housing.request, null)
})

test('the first student ID is requested once with a photo reference, starts at awaiting-photo and is never active', () => {
  const acc = accepted()
  assert.equal(requestIdCard(open(), { photoRef: SAMPLE_PHOTO_REF }, NOW_MS).code, 'OFFER_RESPONSE_INVALID')
  for (const bad of ['', 'https://example.test/me.jpg', 'data:image/png;base64,AAAA', 'x']) assert.equal(requestIdCard(acc, { photoRef: bad }, NOW_MS).code, 'FIRST_CARD_INVALID', bad)
  const done = requestIdCard(acc, { photoRef: SAMPLE_PHOTO_REF }, NOW_MS).acceptance
  assert.equal(done.idCard.stage, 'awaiting-photo')
  assert.equal(done.tasks['student-id'].status, 'completed')
  assert.match(done.tasks['student-id'].evidenceRef, /^student-id-request:/)
  assert.equal(requestIdCard(done, { photoRef: SAMPLE_PHOTO_REF }, NOW_MS).code, 'FIRST_CARD_EXISTS')
})

test('one meal plan is chosen from the catalog, can be replaced before the deadline, and is a request with no charge', () => {
  const acc = accepted()
  assert.equal(choosePlan(acc, { planId: 'nope' }, NOW_MS).code, 'PLAN_NOT_OFFERED')
  assert.equal(choosePlan(open(), { planId: 'unlimited' }, NOW_MS).code, 'OFFER_RESPONSE_INVALID')
  const first = choosePlan(acc, { planId: 'block-120' }, NOW_MS).acceptance
  assert.equal(first.mealPlan.priceCents, PLAN_CATALOG.find((plan) => plan.id === 'block-120').priceCents)
  assert.equal(first.mealPlan.housingStatus, 'unknown')
  const housed = choosePlan(saveHousing(acc, GOOD, NOW_MS).acceptance, { planId: 'unlimited' }, NOW_MS).acceptance
  assert.equal(housed.mealPlan.housingStatus, 'housed')
  const second = choosePlan(first, { planId: 'unlimited' }, NOW_MS).acceptance
  assert.equal(second.mealPlan.planId, 'unlimited')
  assert.match(second.tasks['meal-plan'].evidenceRef, /^meal-plan-choice:/)
  assert.equal(choosePlan(first, { planId: 'unlimited' }, Date.parse(first.deadline) + 1).code, 'OFFER_RESPONSE_INVALID')
  assert.deepEqual(PLAN_CATALOG.map((plan) => plan.priceCents), [...PLAN_CATALOG.map((plan) => plan.priceCents)].sort((a, b) => a - b), 'plans are listed by price')
})

test('the demo path: accept, housing, ID, meal plan; each task shows done; reset returns to the start', () => {
  const store = host()
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  let out = page(store)
  assert.match(out, /data-section="student-id"/); assert.match(out, /data-section="meal-plan"/)
  assert.match(out, /Student ID card preview/); assert.match(out, /Not yet activated/)
  for (const plan of PLAN_CATALOG) assert.match(out, new RegExp(`data-plan="${plan.id}"`))
  assert.match(out, /Use the sample photo and request my ID/)
  assert.equal(store.requestId().ok, true)
  assert.equal(store.requestId().ok, false)
  out = page(store)
  assert.match(out, /Your ID is requested/); assert.match(out, /Card stage: Waiting for photo review/)
  assert.doesNotMatch(out, /Use the sample photo and request my ID/)
  assert.equal(store.choosePlan('block-160').ok, true)
  out = page(store)
  assert.match(out, /aria-pressed="true"[^>]*>Choose Block 160|data-plan="block-160" aria-pressed="true"/)
  assert.match(out, /a request, not a charge/)
  store.saveHousing(GOOD)
  const statuses = tasksView(store.getState().acceptance, NOW_MS + 1000).map((task) => task.status)
  assert.deepEqual(statuses, ['open', 'completed', 'completed', 'completed'], 'only the deposit, which the office records, is still open')
  store.reset()
  assert.equal(store.getState().acceptance.status, 'open')
  assert.equal(store.getState().acceptance.idCard, null)
  assert.equal(store.getState().acceptance.mealPlan, null)
  assert.match(page(store), /Accept my offer/)
})

test('the assistant points at the ID and meal-plan tasks without acting, and the Spanish screens carry the new text', () => {
  const store = host()
  store.ask('Get my student ID')
  assert.match(store.getState().answer.lines.join(' '), /once you accept your offer/)
  store.offerAsk({ decision: 'accept', smsOn: false, smsNumber: '' }); store.offerConfirm()
  store.ask('Get my student ID')
  assert.match(store.getState().answer.lines.join(' '), /student ID task is open until/)
  assert.equal(store.getState().acceptance.idCard, null)
  store.ask('Choose a meal plan')
  assert.match(store.getState().answer.lines.join(' '), /request, not a charge/)
  assert.equal(store.getState().acceptance.mealPlan, null)
  store.ask('My ID card is lost')
  assert.doesNotMatch(store.getState().answer.title, /Student ID/)
  const es = { ...store.getState(), preferences: { language: 'es-US', locale: 'es-US', timeZone: 'America/New_York' } }
  const out = toHtml(renderAcceptance(es))
  assert.match(out, /Vista previa de la tarjeta de identificación/); assert.match(out, /Planes de comidas para comparar/); assert.match(out, /Elegir Block 120/)
  assert.doesNotMatch(out, /Choose Block 120|Student ID card preview/)
})
