import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { SCHEDULE_OPTIONS, CS_SCHEDULE_OPTIONS } from './data.js'
import { REGISTRATION_MESSAGES } from './registration-copy.js'
import { scheduleMessage } from './schedule-copy.js'
import { datesOf, ruleIds } from './registration-model.js'
import { registrationBindings } from './registration-actions.js'
import { studentModule } from './index.js'

// Step 8.27.15: every option on one table, rules in plain words, dates apart from past ones, and a confirmed pick.
const clock = () => new Date('2026-12-08T14:00:00Z')
const demo = (language = 'en-US') => { const store = createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York' } }); store.navigate('registration'); store.setRegistrationUi({ pending: null, sent: null, notice: null, compare: true, dates: true }); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const press = (store, id, option) => registrationBindings.click[id](store, { dataset: { option } })

test('both languages have the same registration messages', () => {
  assert.deepEqual(Object.keys(REGISTRATION_MESSAGES['es-US']).sort(), Object.keys(REGISTRATION_MESSAGES['en-US']).sort())
})

test('every rule, check and option the data holds has words in both languages', () => {
  const all = [...SCHEDULE_OPTIONS, ...CS_SCHEDULE_OPTIONS]
  for (const language of ['en-US', 'es-US']) for (const option of all) {
    assert.ok(REGISTRATION_MESSAGES[language][`registration.name.${option.id}`], `${language} name ${option.id}`)
    for (const rule of option.rules) assert.ok(REGISTRATION_MESSAGES[language][`registration.rule.${rule.id}`], `${language} rule ${rule.id}`)
    for (const item of option.trace) assert.ok(REGISTRATION_MESSAGES[language][`registration.check.${item.id}`], `${language} check ${item.id}`)
  }
  for (const language of ['en-US', 'es-US']) for (const id of ['current', 'computer-science']) assert.ok(REGISTRATION_MESSAGES[language][`registration.group.${id}.title`])
})

test('the rule levels are plain words and no label says Hard or Soft', () => {
  for (const language of ['en-US', 'es-US']) for (const [key, value] of Object.entries(REGISTRATION_MESSAGES[language])) assert.doesNotMatch(value, /\b(Hard|Soft)\b/, `${language} ${key}`)
  assert.deepEqual(ruleIds(SCHEDULE_OPTIONS, 'must'), ['evening', 'credits'])
  assert.ok(ruleIds(SCHEDULE_OPTIONS, 'nice').includes('friday'))
  for (const option of SCHEDULE_OPTIONS) for (const rule of option.rules) assert.ok(['must', 'nice', 'note'].includes(rule.level))
})

test('all options are on one table, with must-meet and nice-to-have rules, credits and no Hard or Soft', () => {
  const html = page(demo())
  assert.equal((html.match(/data-option-head=/g) ?? []).length, 3)
  assert.match(html, /data-registration-compare/)
  assert.match(html, /Must meet/); assert.match(html, /Nice to have/); assert.match(html, /No class after 5 pm/)
  assert.match(html, /data-credits="A"[^>]*>15</); assert.match(html, /data-credits="C"[^>]*>18</)
  assert.doesNotMatch(html, /\bHard\b|\bSoft\b|\[object Object\]|undefined/)
  assert.match(html, /Fall schedule options/)
})

test('Spanish shows the same table in Spanish', () => {
  const html = page(demo('es-US'))
  assert.match(html, /Debe cumplir/); assert.match(html, /Preferible/); assert.match(html, /Viernes libre/)
  assert.doesNotMatch(html, /Must meet|Nice to have/)
})

test('dates are in date order, past ones are apart, and each coming date says where to go next', () => {
  const state = demo().getState(), { upcoming, past } = datesOf(state)
  assert.deepEqual(upcoming.map((event) => event.id), ['advising-check-in', 'registration-closes', 'payment-due'])
  assert.deepEqual(past.map((event) => event.id), ['registration-opens'])
  assert.equal(upcoming.find((event) => event.id === 'payment-due').route, 'money')
  assert.equal(upcoming.find((event) => event.id === 'advising-check-in').route, 'academic-support')
  assert.equal(upcoming[1].days, 12)
  const html = page(demo())
  assert.match(html, /data-registration-past/)
  assert.match(html, /Past dates \(1\)/)
  assert.match(html, /12 days left/)
})

test('choosing shows the effect and saves only after the confirmation', () => {
  const store = demo()
  assert.equal(press(store, 'registration-pick', 'B').ok, true)
  assert.equal(store.getState().selectedOption, null)
  const html = page(store)
  assert.match(html, /data-registration-confirm="B"/)
  assert.match(html, /Option B is 14 credits, compared with 15 credits this term/)
  assert.match(html, /nothing is charged now/)
  assert.equal(store.chooseOption('B').ok, true)
  assert.equal(store.getState().selectedOption, 'B')
  assert.equal(store.getState().registrationUi.pending, null)
  assert.match(store.getState().flash?.text ?? store.getState().flash?.message ?? JSON.stringify(store.getState().flash), /Option B saved/)
})

test('cancelling the confirmation keeps the earlier pick, and an unknown option is refused', () => {
  const store = demo()
  store.chooseOption('A')
  press(store, 'registration-pick', 'C')
  assert.equal(store.getState().registrationUi.pending, 'C')
  registrationBindings.click['registration-cancel'](store)
  assert.equal(store.getState().registrationUi.pending, null)
  assert.equal(store.getState().selectedOption, 'A')
  assert.equal(press(store, 'registration-pick', 'Z').code, 'UNKNOWN_OPTION')
})

test('the saved message is in the student language', () => {
  const store = demo('es-US')
  store.chooseOption('A')
  assert.match(JSON.stringify(store.getState().flash), /Opción A guardada/)
  assert.equal(scheduleMessage(store.getState(), 'registration.flash', { id: 'A' }), 'Opción A guardada. Usted la confirma cuando abra la inscripción.')
})
