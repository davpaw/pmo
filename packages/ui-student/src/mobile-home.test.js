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
  assert.match(by(en, 'balance'), /^Demonstration data: \$1,240\.00 due October 30$/)
  assert.match(by(es, 'balance'), /^Datos de demostración: \$1,240\.00 con vencimiento el 30 de octubre$/)
  assert.match(by(en, 'offer'), /^Demonstration data: Needs an answer by .+\. The deposit is \$[\d,.]+\.$/)
  assert.match(by(es, 'offer'), /^Datos de demostración: Necesita una respuesta antes del .+\. El depósito es /)
  assert.match(by(en, 'degree'), /^Demonstration data: 17 credits left to finish your degree$/)
  assert.match(by(es, 'degree'), /^Datos de demostración: 17 créditos para terminar su título$/)
  assert.match(by(en, 'decision'), /^Demonstration data: No request is waiting for a decision$/)
  assert.match(by(en, 'next-class'), /^Demonstration data: .*(today at \d{1,2}:\d{2}|on \w+, \w+ \d+ at \d{1,2}:\d{2})/)
  assert.match(by(es, 'next-class'), /^Datos de demostración: .*(hoy a las|el .+ a las)/)
})

test('an open request shows as an open decision', () => {
  const store = host()
  assert.equal(store.ask('Switch me to computer science and graduate by May 2029').ok, true)
  assert.match(cardsOf(store).cards.find((card) => card.id === 'decision').summary, /^Demonstration data: 1 request is waiting for a decision$/)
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

// Step 8.27.54: connected, every card is a field the platform returned for the signed-in student, or says it is not available.
const connect = (store, resources, now = '2026-10-18T14:00:00.000Z') => ({ ...store.getState(), scheduleNow: now, resources })
const loaded = (data) => ({ status: 'loaded', data: { data } })
const FIELDS = () => ({
  'highered.registration.schedule': loaded({ found: true, campusTimeZone: { zone: 'America/New_York', source: 'registrar' }, meetings: [
    { id: 'm1', courseId: 'BIO 210', days: ['Tu', 'Th'], start: '09:30', end: '10:45' },
    { id: 'm2', courseId: 'CHE 101', days: ['M'], start: '08:00', end: '08:50' },
    { id: 'm3', courseId: 'ART 100', days: ['Su'], start: '08:00' },
  ] }),
  'highered.finances.account-balance': loaded({ found: true, balanceCents: 45025, charges: [{ id: 'c1', description: 'Tuition', amountCents: 45025 }], credits: [], plan: { installments: 3, paid: 0, installmentCents: 15008, nextDueAt: '2026-11-15' } }),
  'highered.enrollment.offer': loaded({ found: true, offerId: 'o-9', status: 'open', deadline: '2026-11-01T00:00:00.000Z', depositCents: 25000, tasks: {} }),
  proposals: loaded({ proposals: [{ id: 'p1', status: 'awaiting_approval' }, { id: 'p2', status: 'awaiting_approval' }, { id: 'p3', status: 'executed' }] }),
  'highered.academics.degree-progress': loaded({ found: true, major: 'Biology', creditsEarned: 100, creditsToGraduate: 120, creditsLeft: 20, coreRequired: 10, coreDone: 6, coreRemaining: [] }),
})
const summaries = (store, state) => Object.fromEntries(mobileCards(state, store.meta).cards.map((card) => [card.id, card.summary]))

test('a connected card reads the fields the platform returned, never the demonstration state, and carries no demonstration label', () => {
  for (const [language, expected] of [['en-US', {
    'next-class': /^CHE 101 on Monday, Oct 19 at 8:00\sAM$/, balance: /^\$450\.25 due November 15$/, offer: /^Needs an answer by October 31, 2026\. The deposit is \$250\.00\.$/,
    decision: /^2 requests are waiting for a decision$/, degree: /^20 credits left to finish your degree$/,
  }], ['es-US', {
    'next-class': /^CHE 101 el lunes, 19 de oct a las 8:00/, balance: /^\$450\.25 con vencimiento el 15 de noviembre$/, offer: /^Necesita una respuesta antes del 31 de octubre de 2026\. El depósito es \$250\.00\.$/,
    decision: /^2 solicitudes esperan una decisión$/, degree: /^20 créditos para terminar su título$/,
  }]]) {
    const store = host(language), shown = summaries(store, connect(store, FIELDS()))
    for (const [id, pattern] of Object.entries(expected)) { assert.match(shown[id], pattern, `${language} ${id}`); assert.doesNotMatch(shown[id], /emonstrat/i, `${language} ${id}`) }
  }
  // None of the demonstration figures leaks into the connected cards (the demonstration state is still in the store).
  const store = host(), shown = summaries(store, connect(store, FIELDS()))
  assert.ok(store.getState().acceptance && Array.isArray(store.getState().proposals))
  assert.doesNotMatch(Object.values(shown).join(' '), /1,240|17 credits|Demonstration/)
})

test('a connected card with no loaded read says it is not available, and the platform holding nothing says so honestly', () => {
  const store = host(), none = summaries(store, connect(store, {}))
  assert.match(none['next-class'], /^Your schedule is not available yet/)
  assert.match(none.balance, /^Your balance is not available yet/)
  assert.match(none.offer, /^Your offer is not available yet/)
  assert.match(none.decision, /^Your requests are not available yet/)
  assert.match(none.degree, /^Your degree progress is not available yet/)
  const empty = summaries(store, connect(store, { ...FIELDS(), 'highered.registration.schedule': { status: 'no-result', data: { found: false } }, 'highered.enrollment.offer': { status: 'no-result', data: { found: false } }, proposals: loaded({ proposals: [] }) }))
  assert.equal(empty['next-class'], 'No schedule is on file for you.')
  assert.equal(empty.offer, 'No offer is on file for you.')
  assert.equal(empty.decision, 'No request is waiting for a decision')
  const spanish = host('es-US'), es = summaries(spanish, connect(spanish, {}))
  assert.match(es.offer, /^Su oferta aún no está disponible/)
})

test('a connected offer the server reports as expired or accepted shows where it stands', () => {
  const store = host(), at = (offer) => summaries(store, connect(store, { ...FIELDS(), 'highered.enrollment.offer': loaded({ found: true, offerId: 'o', depositCents: 0, tasks: {}, deadline: '2026-11-01T00:00:00.000Z', ...offer }) })).offer
  assert.equal(at({ status: 'expired' }), 'The answer date has passed.')
  assert.equal(at({ status: 'accepted' }), 'Accepted. Open it to see your tasks.')
  assert.equal(at({ status: 'declined' }), 'Declined.')
})

test('the connected next class follows the recorded campus zone into the student time zone, and keeps the college clock with none', () => {
  const store = host()
  const state = connect(store, FIELDS())
  const west = { ...state, preferences: { ...state.preferences, timeZone: 'America/Los_Angeles' } }
  assert.match(summaries(store, west)['next-class'], /^CHE 101 on Monday, Oct 19 at 5:00\sAM$/)
  const unzoned = { ...state.resources, 'highered.registration.schedule': loaded({ found: true, meetings: [{ id: 'm', courseId: 'BIO 210', days: ['Su'], start: '16:00' }] }) }
  assert.match(summaries(store, { ...west, resources: unzoned })['next-class'], /^BIO 210 today at 4:00\sPM$/)
  assert.match(summaries(store, connect(store, { ...FIELDS(), 'highered.registration.schedule': loaded({ found: true, meetings: [] }) }))['next-class'], /^No class in the next seven days/)
})

test('a card is withheld when the connected read behind it was denied, including the requests read the host keys as proposals', () => {
  const store = host(), state = connect(store, { ...FIELDS(), proposals: { status: 'denied' }, 'highered.finances.account-balance': { status: 'denied' } })
  const { cards, withheld } = mobileCards(state, store.meta)
  assert.deepEqual(cards.map((card) => card.id), ['next-class', 'offer', 'degree'])
  assert.deepEqual(withheld.map((item) => item.id).sort(), ['balance', 'decision'])
})

test('the connected Home loads the cards reads, quietly, so no extra card is drawn on the wide Home', () => {
  const home = studentModule.platform.routes.home, quiet = home.filter((resource) => resource.quiet).map((resource) => resource.id).sort()
  assert.deepEqual(quiet, ['account-preferences', 'highered.academics.degree-progress', 'highered.finances.account-balance', 'highered.registration.schedule', 'proposals'], 'Your requests loads quietly: the Ask panel shows it (8.2.64); the preferences kept on the account load quietly for the Preferences page (8.27.48)')
  for (const card of studentModule.mobile.cards) for (const id of card.reads) assert.ok(id === 'platform.proposals' || home.some((resource) => resource.id === id), `${card.id} reads ${id} on Home`)
})
