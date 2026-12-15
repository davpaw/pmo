import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { createHost } from './host.js'
import { createApiHost } from './api-host.js'
import { defineModule, definePart } from './part.js'
import { routeLabel } from './route-label.js'
import { SHELL_MESSAGES } from './shell-copy.js'
import { MAX_MOBILE_CARDS, mobileCards } from './index.js'

const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const base = (extra = {}) => ({
  id: 'cardy', role: { id: 'student', landing: 'home', label: 'Student' },
  routes: [{ id: 'home', label: label('route.home', 'Home', 'Inicio') }, { id: 'money', label: 'Money' }],
  views: { home: () => '', money: () => '' }, grants: ['money.read'], ...extra,
})
const card = (id, extra = {}) => ({ id, route: 'money', title: label(`c.${id}`, `Card ${id}`, `Tarjeta ${id}`), summary: 'One line', questions: [label(`q.${id}`, 'What is due?', '¿Qué vence?')], ...extra })
const host = (module) => createHost({ modules: [defineModule(module)] })
const cardsFor = (module, patch = {}, language = 'en-US') => {
  const store = host(module)
  const state = { ...store.getState(), ...patch, preferences: { ...store.getState().preferences, language } }
  return mobileCards(state, store.meta)
}

test('a module with mobile cards yields them, in order, in the person language', () => {
  const module = base({ mobile: { cards: [card('a'), card('b', { summary: (state) => label('s.b', `Role ${state.role}`, `Rol ${state.role}`) })] } })
  const { cards, withheld } = cardsFor(module)
  assert.deepEqual(cards.map((c) => [c.id, c.kind, c.route, c.title]), [['a', 'declared', 'money', 'Card a'], ['b', 'declared', 'money', 'Card b']])
  assert.equal(cards[1].summary, 'Role student')
  assert.deepEqual(cards[0].questions, ['What is due?'])
  assert.deepEqual(cards[0].context, { module: 'cardy', role: 'student', card: 'a', route: 'money' })
  assert.deepEqual(withheld, [])
  const es = cardsFor(module, {}, 'es-US').cards
  assert.deepEqual([es[0].title, es[0].questions[0], es[1].summary], ['Tarjeta a', '¿Qué vence?', 'Rol student'])
})

test('a module without mobile yields one fallback card from its landing route, in en-US and es-US', () => {
  const { cards } = cardsFor(base())
  assert.equal(cards.length, 1)
  assert.deepEqual([cards[0].kind, cards[0].id, cards[0].route, cards[0].title, toHtml(cards[0].summary), cards[0].questions.map(toHtml)], ['fallback', 'fallback:home', 'home', 'Home', 'Open Home.', ['What should I know about Home?']])
  const es = cardsFor(base(), {}, 'es-US').cards[0]
  assert.deepEqual([es.title, toHtml(es.summary), toHtml(es.questions[0])], ['Inicio', 'Abrir Inicio.', '¿Qué debo saber sobre Inicio?'])
})

test('more than 5 cards fails definePart with a clear message; exactly 5 is accepted', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => card(`c${i}`))
  assert.throws(() => defineModule(base({ mobile: { cards: many(MAX_MOBILE_CARDS + 1) } })), /Module cardy declares 6 mobile cards; the most a module may declare is 5/)
  assert.throws(() => definePart(base({ mobile: { cards: many(6) } })), /most a module may declare is 5/)
  assert.equal(defineModule(base({ mobile: { cards: many(5) } })).mobile.cards.length, 5)
})

test('invalid declarations are named: empty, duplicate ids, unknown route, bad text, questions, grant', () => {
  const bad = (cards, pattern) => assert.throws(() => defineModule(base({ mobile: { cards } })), pattern)
  assert.throws(() => defineModule(base({ mobile: {} })), /without a cards list/)
  bad([], /no cards/)
  bad([card('a'), card('a')], /two mobile cards with the id a/)
  bad([card('a', { route: 'nope' })], /route the module does not have: nope/)
  bad([card('a', { title: '' })], /needs a title/)
  bad([card('a', { summary: 7 })], /needs a summary/)
  bad([card('a', { questions: [] })], /1 to 3 suggested questions/)
  bad([card('a', { questions: ['1', '2', '3', '4'] })], /1 to 3 suggested questions/)
  bad([card('a', { reads: 'x' })], /reads that are not read unit ids/)
  bad([card('a', { grant: 3 })], /grant that is not a capability/)
  bad([{ route: 'money' }], /needs an id/)
})

test('the fallback and declared cards respect grants and reads: a denied role gets no card and no data', () => {
  const declared = base({ mobile: { cards: [card('open'), card('money', { grant: 'money.read' }), card('admin', { grant: 'ledger.write' }), card('read', { reads: ['u.balance'] })] } })
  const granted = cardsFor(declared)
  assert.deepEqual(granted.cards.map((c) => c.id), ['open', 'money', 'read'])
  assert.deepEqual(granted.withheld, [{ id: 'admin', reason: 'grant' }])
  for (const status of ['denied', 'session-expired', 'step-up-required']) {
    const result = cardsFor(declared, { reads: { 'u.balance': { status } } })
    assert.deepEqual(result.withheld.map((w) => [w.id, w.reason]), [['admin', 'grant'], ['read', 'denied']], status)
  }
  assert.equal(cardsFor(declared, { reads: { 'u.balance': { status: 'failed' } } }).cards.some((c) => c.id === 'read'), true, 'a failed read exposes nothing, so the card stays')
  const fallback = base({ platform: { roles: ['student'], routes: { home: [{ id: 'cases', label: 'Cases', path: '/v1/cases' }] } } })
  assert.equal(cardsFor(fallback).cards.length, 1)
  const refused = cardsFor(fallback, { resources: { cases: { status: 'denied' } } })
  assert.deepEqual([refused.cards, refused.withheld], [[], [{ id: 'fallback:home', reason: 'denied' }]])
  const secret = 'SECRET-RECORD-VALUE'
  assert.doesNotMatch(JSON.stringify(cardsFor(fallback, { reads: { cases: { status: 'loaded', data: secret } } })), new RegExp(secret), 'the fallback never carries record data')
})

test('the fallback also works in the connected host and on a roleless host', () => {
  const module = defineModule(base({ platform: { roles: ['student'], routes: { home: [{ id: 'cases', label: 'Cases', path: '/v1/cases' }] } } }))
  const api = createApiHost({ modules: [module], platform: { url: 'https://college.example', fetchImpl: async () => ({ status: 200, json: async () => ({}) }) } })
  assert.deepEqual(api.meta.mobile.student.landingReads, ['cases'])
  assert.equal(mobileCards({ role: 'student', preferences: {} }, api.meta).cards[0].kind, 'fallback')
  assert.deepEqual(mobileCards({ role: 'other' }, { mobile: {} }), { cards: [], withheld: [] })
})

test('the fallback copy has en-US and es-US with the same keys (G-036)', () => {
  for (const key of ['mobile.fallback.summary', 'mobile.fallback.ask']) {
    assert.ok(SHELL_MESSAGES['en-US'][key] && SHELL_MESSAGES['es-US'][key], key)
    assert.deepEqual(SHELL_MESSAGES['en-US'][key].match(/\{\w+\}/g), SHELL_MESSAGES['es-US'][key].match(/\{\w+\}/g))
  }
})
