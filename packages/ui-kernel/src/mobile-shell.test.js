import assert from 'node:assert/strict'
import test from 'node:test'
import { toHtml } from '@highered/shared-ui'
import { createMobileController } from './mobile-runtime.js'
import { SHELL_MESSAGES } from './shell-copy.js'
import { createHost, defineModule, hasMobileShell, html, renderApp, routeAssistant, routeLabel } from './index.js'

// Step 8.2.8: the mobile shell is rendered for a module that declares mobile cards, below 768px, on its landing screen.
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const card = (id, extra = {}) => ({ id, route: 'money', title: label(`c.${id}`, `Card ${id}`, `Tarjeta ${id}`), summary: label(`s.${id}`, `Summary ${id}`, `Resumen ${id}`), questions: [label(`q.${id}`, `What about ${id}?`, `¿Qué hay de ${id}?`)], ...extra })
const base = (extra = {}) => ({
  id: 'shelly', role: { id: 'student', landing: 'home', label: 'Student', person: 'Sam', title: 'Learner' },
  routes: [{ id: 'home', label: label('r.home', 'Home', 'Inicio'), icon: 'H' }, { id: 'money', label: 'Money', icon: 'M' }],
  views: { home: () => html`<h1>Wide home</h1>`, money: () => html`<h1>Money</h1>` }, grants: ['money.read'],
  assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try Money.', intents: [{ id: 'money', match: /money|about/, route: 'money' }] }), ...extra,
})
const optIn = (n = 3, extra = {}) => base({ mobile: { cards: Array.from({ length: n }, (_, i) => card(`c${i + 1}`)) }, ...extra })
const host = (module, preferences) => createHost({ modules: [defineModule(module)], preferences })
const page = (store, options = { narrow: true }, tools = '') => toHtml(renderApp(store.getState(), store.meta, tools, options))
const count = (source, pattern) => (source.match(pattern) || []).length

test('narrow home of an opted-in module: header, hamburger, AI section first, then at most 5 cards, and nothing else', () => {
  const store = host(optIn(5))
  assert.equal(hasMobileShell(store.getState(), store.meta), true)
  const out = page(store)
  assert.equal(count(out, /<h1[ >]/g), 1, 'one h1')
  assert.doesNotMatch(out, /Wide home|compact-topbar|class="topbar"/, 'the module view and the compact header are not on the mobile home')
  assert.match(out, /<button[^>]*data-action="toggle-menu"[^>]*aria-expanded="false"[^>]*aria-controls="mobile-menu"[^>]*aria-label="Menu"/)
  assert.match(out, /<nav class="ds-mobile__menu" id="mobile-menu"[^>]*hidden/)
  assert.ok(out.indexOf('ds-mobile__ai') < out.indexOf('ds-mobile__cards'), 'the AI section comes before the cards')
  assert.ok(out.indexOf('id="mobile-ask-input"') < out.indexOf('ds-mobile__cards'))
  assert.equal(count(out, /class="ds-summary"/g), 5)
  assert.equal(count(out, /data-action="ask-preset" data-text="What about c\d\?"/g), 5 + 5, 'every card has an ask action and each question is suggested in the AI section')
  assert.match(out, /aria-label="Ask about Card c1"|>Ask about Card c1</)
})

test('each card carries its context for the ask action, and the demo host accepts it only for the role\'s own cards', () => {
  const store = host(optIn(2))
  const out = page(store)
  assert.match(out, /data-card-module="shelly" data-card-role="student" data-card-id="c1" data-card-route="money"/)
  const context = { module: 'shelly', role: 'student', card: 'c1', route: 'money' }
  assert.equal(store.ask('What about c1? tell me about money', context).ok, true)
  assert.deepEqual(store.getState().answer.about, context)
  assert.match(page(store), /About: Card c1/)
  store.dismissAnswer()
  store.ask('money', { ...context, card: 'forged' })
  assert.equal(store.getState().answer.about, undefined, 'an unknown card context is ignored')
  store.ask('money', { ...context, route: 'elsewhere' })
  assert.equal(store.getState().answer.about, undefined)
  store.ask('money')
  assert.equal(store.getState().answer.about, undefined, 'a plain ask has no card context')
})

test('the assistant is handed the context as a third argument and adds no authority', () => {
  let seen
  const store = host(optIn(1, { assistant: { ask: (ctx, utterance, about) => { seen = [utterance, about]; return { ok: true, patch: { answer: { kind: 'info', utterance, title: 'T', lines: [], scopesUsed: [], at: ctx.nowIso() } } } } } }))
  store.ask('hello', { module: 'shelly', role: 'student', card: 'c1', route: 'money' })
  assert.deepEqual(seen, ['hello', { module: 'shelly', role: 'student', card: 'c1', route: 'money' }])
  assert.equal(store.getState().role, 'student')
})

test('opt-in only: other modules, other routes, wide screens and hosts with a header view keep their layout', () => {
  const plain = host(base())
  assert.equal(hasMobileShell(plain.getState(), plain.meta), false)
  assert.doesNotMatch(page(plain), /ds-mobile/, 'a module without mobile cards keeps its header')
  const store = host(optIn(2))
  assert.doesNotMatch(page(store, {}), /ds-mobile/, 'wide: not narrow')
  assert.doesNotMatch(renderApp(store.getState(), store.meta).toString(), /ds-mobile/)
  store.navigate('money')
  assert.equal(hasMobileShell(store.getState(), store.meta), false)
  assert.doesNotMatch(page(store), /ds-mobile/, 'another screen is the module view, reached from a card or the menu')
  assert.match(page(store), /<h1>Money<\/h1>/)
})

test('the menu holds navigation, display choices and the prototype notice; the open state is a presentation choice', () => {
  const store = host(optIn(1))
  const closed = page(store), open = page(store, { narrow: true, menuOpen: true })
  assert.match(open, /aria-expanded="true"/)
  assert.doesNotMatch(open.match(/<nav class="ds-mobile__menu"[^>]*>/)[0], /hidden/)
  assert.match(closed.match(/<nav class="ds-mobile__menu"[^>]*>/)[0], /hidden/)
  assert.match(closed, /data-action="navigate" data-route="money"/)
  assert.match(closed, /id="language-select"/)
  assert.match(closed, /id="text-size-select"/)
  assert.match(closed, /Fixture data, no network/)
  assert.equal(count(closed, /id="language-select"/g), 1, 'no id repeats')
})

test('Spanish: whole translated copy, and the same message keys in both languages', () => {
  const store = host(optIn(2), { language: 'es-US', locale: 'es-US' })
  const out = page(store)
  assert.match(out, /Pregunta al asistente/)
  assert.match(out, /Preguntar sobre Tarjeta c1/)
  assert.match(out, /Abrir Tarjeta c1/)
  assert.match(out, /Resumen c1/)
  assert.match(out, /Tú decides, y nada cambia hasta que lo confirmes/)
  assert.doesNotMatch(out, /Ask the assistant|Ask about/)
  const keys = (lang) => Object.keys(SHELL_MESSAGES[lang]).filter((key) => key.startsWith('mobile.')).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
  assert.ok(keys('en-US').length >= 8)
})

test('G-037: the AI section says the assistant proposes and the person decides; cards add no action of their own', () => {
  const out = page(host(optIn(3)))
  assert.match(out, /The assistant explains and suggests\. You decide/)
  const actions = [...out.matchAll(/data-action="([a-z-]+)"/g)].map((m) => m[1])
  assert.deepEqual([...new Set(actions)].sort(), ['ask-preset', 'navigate', 'open-preferences', 'reset', 'toggle-menu'], 'only ask, open, menu, open the Preferences page (display only) and reset the demo')
})

test('a card the role may not see is withheld and the home says so', () => {
  const store = host(optIn(2, { mobile: { cards: [card('a'), card('b', { grant: 'money.write' })] } }))
  const out = page(store)
  assert.equal(count(out, /class="ds-summary"/g), 1)
  assert.match(out, /Some summaries are not shown because your role cannot see them/)
  assert.doesNotMatch(out, /Card b|Summary b/)
})

test('card text is escaped, and a module may use plain strings', () => {
  const store = host(base({ mobile: { cards: [card('x', { title: '<img src=x onerror=alert(1)>', summary: '<b>Hi</b>', questions: ['Why <script>?'] })] } }))
  const out = page(store)
  assert.doesNotMatch(out, /<img src=x|<script>|<b>Hi/)
  assert.match(out, /&lt;img src=x/)
})

test('degraded runtime: offline the menu and opening a card still work, and asking waits (as the current mobile runtime does)', () => {
  const window = Object.assign(new EventTarget(), { navigator: { onLine: false } })
  const store = host(optIn(1))
  const controller = createMobileController({ store, onChange() {}, windowObject: window, documentObject: Object.assign(new EventTarget(), { visibilityState: 'visible', documentElement: { lang: 'en' } }) })
  const control = (action) => ({ dataset: { action }, disabled: false, closest: (selector) => (selector === 'form[data-form]' ? null : undefined), isButton: true })
  const [menu, open, ask] = ['toggle-menu', 'navigate', 'ask-preset'].map(control)
  controller.start()
  controller.updateControls({ querySelectorAll: () => [menu, open, ask] })
  assert.deepEqual([menu.disabled, open.disabled, ask.disabled], [false, false, true])
  const allowed = (el) => controller.allowEvent({ type: 'click', target: { closest: (s) => (s === '[data-action]' ? el : null) }, preventDefault() {}, stopImmediatePropagation() {} })
  assert.equal(allowed(menu), true)
  assert.equal(allowed(open), true)
  assert.equal(allowed(ask), false)
  assert.match(toHtml(controller.view()), /offline/i)
  controller.stop()
})
