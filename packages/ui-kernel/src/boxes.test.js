import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost } from './host.js'
import { renderAppHtml } from './shell.js'
import { defineModule } from './part.js'
import { roleOf } from './roles.js'
import { html } from '@highered/shared-ui'
import { routeLabel } from './route-label.js'
import { routeAssistant } from './assistant.js'
import { MAX_BOXES, asksSpecOf, boxesOf, boxesFor } from './asks.js'
import { SHELL_MESSAGES } from './shell-copy.js'

// Step 8.2.21: answer and change boxes drawn from the asks that declare a box, only while permitted and relevant.
const clock = () => new Date('2026-12-17T14:00:00Z')
const label = (key, en, es) => routeLabel(key, { 'en-US': en, 'es-US': es })
const routes = [{ id: 'home', label: 'Home', icon: 'H' }, { id: 'plan', label: 'Plan', icon: 'P' }, { id: 'aid', label: 'Aid', icon: 'A' }]
const views = { home: () => html`<h1>Home</h1>`, plan: () => html`<h1>Plan</h1>`, aid: () => html`<h1>Aid</h1>` }
const mod = (id, role, extra = {}) => defineModule({ id, role: roleOf(role, 'home'), routes, views, ...extra })
const assistant = routeAssistant({ placeholder: 'Ask', hint: 'Try a screen', intents: [] })

const student = mod('box-student', 'student', {
  grants: ['plan.read', 'plan.propose'], assistant,
  platform: { routes: { aid: [{ id: 'aid-read', label: 'Aid', path: '/v1/aid' }] } },
  asks: [
    { id: 'hold', title: label('b.hold', 'A hold blocks registration', 'Una retención bloquea la inscripción'), example: 'Why do I have a hold?', grant: 'plan.read', box: { relevant: (state) => state.facts?.hold === true, values: (state) => [{ label: 'Balance', value: state.facts?.balance ?? '' }], explain: 'Hold <b>explained</b>' } },
    { id: 'swap', kind: 'change', title: 'Swap my lab', example: 'Swap my lab', grant: 'plan.propose', box: true },
    { id: 'override', kind: 'change', title: 'Request an override', example: 'Request an override', grant: 'plan.override', box: true },
    { id: 'aid', title: 'Check my aid', example: 'Check my aid', route: 'aid', reads: ['aid-read'], box: true },
    { id: 'plain', title: 'Show my plan', example: 'Show my plan', grant: 'plan.read' },
    { id: 'throws', title: 'Throws', example: 'Throws', box: { relevant: () => { throw new Error('no record') } } },
  ],
})
const withFacts = (facts) => ({ role: 'student', route: 'home', facts, reads: {} })

test('a box declaration is checked when the module is defined', () => {
  const bad = (box, pattern) => assert.throws(() => mod('bad', 'advisor', { asks: [{ id: 'a', title: 't', example: 'e', box }] }), pattern)
  bad('yes', /not true or an object/)
  bad([], /not true or an object/)
  bad({ relevant: true }, /box relevant that is not a function/)
  bad({ values: 'x' }, /box values that is not a function/)
  bad({ title: 5 }, /box title that is not text/)
  assert.doesNotThrow(() => mod('ok', 'advisor', { asks: [{ id: 'a', title: 't', example: 'e', box: true }, { id: 'b', title: 't', example: 'e', box: { relevant: () => true } }] }))
})

test('a box is drawn only when its ask is permitted and its relevance rule passes', () => {
  const spec = asksSpecOf(student)
  const ids = (state, grants = spec.grants) => boxesOf({ ...spec, grants }, state).map((box) => box.id)
  assert.deepEqual(ids(withFacts({ hold: true })), ['hold', 'swap'], 'a rule that passes, an unruled box, and not the ask without the grant, the plain ask or a rule that throws')
  assert.deepEqual(ids(withFacts({ hold: false })), ['swap'], 'a rule that fails draws nothing')
  assert.deepEqual(ids(withFacts({ hold: true }), []), [], 'with no grants every granted box is withheld')
  assert.deepEqual(ids(withFacts({ hold: true }), ['plan.read']), ['hold'])
  assert.deepEqual(ids({ ...withFacts({}), route: 'aid' }), ['aid'], 'a box is about its own screen')
  for (const status of ['denied', 'session-expired', 'step-up-required']) assert.deepEqual(ids({ ...withFacts({}), route: 'aid', reads: { 'aid-read': { status } } }), [], `a ${status} read withholds the box`)
  assert.deepEqual(boxesOf(null, {}), [])
})

test('with nothing relevant the home draws the ask box and pills and no box', () => {
  const quiet = mod('box-quiet', 'advisor', { grants: [], assistant, asks: [{ id: 'a', title: 'A', example: 'A', box: { relevant: () => false } }, { id: 'b', title: 'B', example: 'B' }] })
  const store = createHost({ modules: [quiet], clock })
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-container="ask-first"/)
  assert.match(out, /class="ask-first__lead"/)
  assert.doesNotMatch(out, /ask-boxes|ds-box/)
  assert.deepEqual(boxesFor(store.getState(), store.meta), [])
})

test('an answer box is read only; a change box says Needs approval and Run it only opens the confirm panel', () => {
  const store = createHost({ modules: [student], clock })
  store.setRole('student')
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-container="boxes"/)
  const swap = out.slice(out.lastIndexOf('<article', out.indexOf('data-box="swap"')), out.indexOf('</article>', out.indexOf('data-box="swap"')))
  assert.match(swap, /ds-box--change/)
  assert.match(swap, /Needs approval/)
  assert.match(swap, /<button type="button" class="ds-button ds-button--primary" data-action="box-run" data-box="swap" aria-controls="box-swap-confirm" aria-expanded="false"\s*>Run it<\/button>/, 'Run it does not ask; it opens the confirm panel')
  assert.match(swap, /id="box-swap-confirm"[^>]*hidden/)
  const confirm = swap.slice(swap.indexOf('ds-box__confirm'))
  assert.match(confirm, /data-action="ask-preset" data-text="Swap my lab" data-ask-id="swap"/, 'only the confirm button asks')
  assert.match(swap, /Nothing has changed/)
  assert.match(swap, /This should be different/)
  assert.match(swap, /Explain/)
  // An answer box only reads information: no Run it, Explain or This should be different (8.2.63).
  const held = renderAppHtml({ ...store.getState(), facts: { hold: true, balance: '$5' } }, store.meta)
  const hold = held.slice(held.lastIndexOf('<article', held.indexOf('data-box="hold"')), held.indexOf('</article>', held.indexOf('data-box="hold"')))
  assert.match(hold, /ds-box--answer/)
  assert.doesNotMatch(hold, /Run it|Explain|This should be different|box-run|box-explain|box-different/)
  assert.match(hold, /data-action="ask-preset"/, 'its example pill still asks')
  assert.match(swap, /aria-label="Example asks"/)
  // Every box is also an ask: it is one of the pills What can I do? answers with.
  store.ask('What can I do?')
  const options = renderAppHtml(store.getState(), store.meta)
  const pills = options.slice(options.indexOf('class="ask-pills"'), options.indexOf('</ul>', options.indexOf('class="ask-pills"')))
  for (const box of boxesFor(store.getState(), store.meta)) assert.match(pills, new RegExp(`data-ask-id="${box.id}"`), `${box.id} is reachable by asking`)
  assert.match(pills, /data-ask-id="swap"/)
})

test('the boxes use the person language and escape every text a module supplies', () => {
  const store = createHost({ modules: [mod('box-escape', 'student', { grants: [], assistant, asks: [{ id: 'x', title: '<img src=x onerror=alert(1)>', example: '"><script>1</script>', box: { explain: '<script>2</script>', values: () => [{ label: '<b>l</b>', value: '<i>v</i>' }] } }] })], clock })
  const out = renderAppHtml(store.getState(), store.meta)
  assert.doesNotMatch(out, /<img src=x|<script>|<b>l<|<i>v</)
  assert.match(out, /&lt;img src=x/)
  const spanish = createHost({ modules: [student], clock, preferences: { language: 'es-US', locale: 'es-US' } })
  const es = renderAppHtml({ ...spanish.getState(), preferences: { ...spanish.getState().preferences, language: 'es-US', locale: 'es-US' } }, spanish.meta)
  assert.match(es, /Requiere aprobación/)
  assert.match(es, /Esto debería ser distinto/)
  assert.match(es, /Ejecutar/)
})

test('at most MAX_BOXES boxes are drawn at once', () => {
  const asks = Array.from({ length: 8 }, (_, index) => ({ id: `a${index}`, title: `A${index}`, example: `A${index}`, box: true }))
  const store = createHost({ modules: [mod('box-many', 'advisor', { grants: [], assistant, asks })], clock })
  assert.equal(boxesFor(store.getState(), store.meta).length, MAX_BOXES)
})

test('box messages exist in en-US and es-US with the same keys', () => {
  const keys = (language) => Object.keys(SHELL_MESSAGES[language]).filter((key) => key.startsWith('boxes.')).sort()
  assert.deepEqual(keys('en-US'), keys('es-US'))
  assert.ok(keys('en-US').length >= 13)
})
