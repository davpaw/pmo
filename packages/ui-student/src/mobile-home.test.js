import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost, mobileCards, renderApp } from '@highered/ui-kernel'
import { STUDENT_READS, interpret, studentModule } from './index.js'
import { CARD_KINDS } from './logic.js'
import { MOBILE_MESSAGES } from './mobile-copy.js'
import { acceptanceText } from './acceptance-copy.js'

// Step 8.27.28: the student's mobile home, from the module's own data, in two languages, with every card answerable.
const clock = () => new Date('2026-10-18T14:00:00Z')
const host = (language = 'en-US') => createHost({ modules: [studentModule], clock, preferences: { language, locale: language, timeZone: 'America/New_York', textSize: 1, dir: 'ltr' } })
const allowed = (store) => { for (const [scope, on] of Object.entries(store.getState().consent)) if (!on) store.toggleConsent(scope); return store }
const cardsOf = (store) => mobileCards(store.getState(), store.meta)

test('the student declares at most five mobile cards, each opening one of its own screens, reads matching the screens', () => {
  const { cards } = studentModule.mobile
  assert.ok(cards.length >= 1 && cards.length <= 5)
  const routes = studentModule.routes.map((route) => route.id)
  for (const card of cards) { assert.ok(routes.includes(card.route), card.id); assert.equal(card.questions.length, 1); assert.ok(card.reads.length) }
  assert.deepEqual(cards.map((card) => card.id).sort(), Object.keys(CARD_KINDS).sort(), 'every card has an answer kind')
  assert.equal(cards.find((card) => card.id === 'balance').reads[0], STUDENT_READS.balance)
})

test('the mobile messages are whole, with the same keys in English and Spanish', () => {
  assert.deepEqual(Object.keys(MOBILE_MESSAGES['es-US']).sort(), Object.keys(MOBILE_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const [key, text] of Object.entries(MOBILE_MESSAGES[language])) { assert.ok(text.trim(), key); assert.doesNotMatch(text, /#[0-9a-f]{3,6}\b/i) }
})

test('the card summaries come from the module data in the student language, with formatted dates, times and amounts', () => {
  const en = cardsOf(host('en-US')).cards, es = cardsOf(host('es-US')).cards
  assert.deepEqual(en.map((card) => card.id), ['next-class', 'balance', 'offer', 'decision', 'degree'])
  assert.deepEqual(en.map((card) => card.title), ['Next class', 'Balance', 'Your offer', 'Open decision', 'Degree progress'])
  assert.deepEqual(es.map((card) => card.title), ['Próxima clase', 'Saldo', 'Su oferta', 'Decisión pendiente', 'Avance del título'])
  const by = (cards, id) => cards.find((card) => card.id === id).summary
  assert.match(by(en, 'balance'), /^\$1,240\.00 due October 30$/)
  assert.match(by(es, 'balance'), /\$1,240\.00 con vencimiento el 30 de octubre/)
  assert.match(by(en, 'offer'), /^Needs an answer by .+\. The deposit is \$[\d,.]+\.$/)
  assert.match(by(es, 'offer'), /^Necesita una respuesta antes del .+\. El depósito es /)
  assert.match(by(en, 'degree'), /^17 credits left to finish your degree$/)
  assert.match(by(es, 'degree'), /^17 créditos para terminar su título$/)
  assert.match(by(en, 'decision'), /^No request is waiting for a decision$/)
  assert.match(by(en, 'next-class'), /(today at \d{1,2}:\d{2}|on \w+, \w+ \d+ at \d{1,2}:\d{2})/)
  assert.match(by(es, 'next-class'), /(hoy a las|el .+ a las)/)
})

test('an open request shows as an open decision', () => {
  const store = host()
  assert.equal(store.ask('Switch me to computer science and graduate by May 2029').ok, true)
  assert.match(cardsOf(store).cards.find((card) => card.id === 'decision').summary, /^1 request is waiting for a decision$/)
})

test('each card is answerable through the AI, in either language, with or without the card context', () => {
  for (const language of ['en-US', 'es-US']) for (const card of cardsOf(host(language)).cards) {
    const store = allowed(host(language)), found = cardsOf(store).cards.find((item) => item.id === card.id)
    assert.equal(store.ask(found.questions[0], found.context).ok, true, `${language} ${card.id} with the card`)
    const withCard = store.getState().answer
    assert.deepEqual(withCard.about, found.context)
    assert.notEqual(withCard.title, undefined)
    const plain = allowed(host(language))
    plain.ask(found.questions[0])
    assert.equal(plain.getState().answer.kind, withCard.kind, `${language} ${card.id}: the suggested question alone gets the same kind of answer`)
    assert.notEqual(plain.getState().answer.kind, 'generic')
  }
})

test('a card ask follows the card, not the words, and asks only what the assistant already may answer', () => {
  const store = allowed(host('es-US')), card = cardsOf(store).cards.find((item) => item.id === 'balance')
  store.ask('hola', card.context)
  assert.match(store.getState().answer.title, /1,240/)
  // The consent check still applies: the answer is blocked until the student turns the permission on themselves.
  const off = host(); if (off.getState().consent['ai-context:financial']) off.toggleConsent('ai-context:financial')
  off.ask('anything', cardsOf(off).cards.find((item) => item.id === 'balance').context)
  assert.equal(off.getState().answer.kind, 'blocked')
  // A context that is not one of the student's cards is ignored.
  const other = allowed(host()); other.ask('What do I owe?', { module: 'student', role: 'student', card: 'payroll', route: 'money' })
  assert.equal(other.getState().answer.about, undefined)
})

test('the suggested questions are read as the same intents in Spanish', () => {
  assert.equal(interpret(MOBILE_MESSAGES['es-US']['mobile.balance.question']), 'owe')
  assert.equal(interpret(MOBILE_MESSAGES['es-US']['mobile.decision.question']), 'status')
  assert.equal(interpret(MOBILE_MESSAGES['es-US']['mobile.degree.question']), 'left')
  assert.equal(interpret(MOBILE_MESSAGES['es-US']['mobile.next-class.question']), 'schedule')
  for (const kind of ['owe', 'status', 'left', 'schedule']) assert.equal(interpret(MOBILE_MESSAGES['en-US'][`mobile.${{ owe: 'balance', status: 'decision', left: 'degree', schedule: 'next-class' }[kind]}.question`]), kind)
})

test('a card is withheld when the platform denied the read behind its screen', () => {
  const store = host(), state = { ...store.getState(), reads: { [STUDENT_READS.balance]: { status: 'denied' } } }
  const { cards, withheld } = mobileCards(state, store.meta)
  assert.deepEqual(cards.map((card) => card.id), ['next-class', 'offer', 'decision', 'degree'])
  assert.deepEqual(withheld, [{ id: 'balance', reason: 'denied' }])
})

test('the narrow home is the mobile shell: one h1, the AI first, five cards each asked about and opened, no compact header', () => {
  const store = host(), out = toHtml(renderApp(store.getState(), store.meta, '', { narrow: true }))
  assert.equal((out.match(/<h1[ >]/g) || []).length, 1)
  assert.doesNotMatch(out, /compact-topbar/)
  assert.ok(out.indexOf('ds-mobile__ai') < out.indexOf('ds-mobile__cards'))
  assert.equal((out.match(/class="ds-summary"/g) || []).length, 5)
  assert.equal((out.match(/data-card-id="/g) || []).length, 5)
  assert.equal(acceptanceText(store.getState(), 'mobile.balance.zero'), 'Nothing owed')
})
