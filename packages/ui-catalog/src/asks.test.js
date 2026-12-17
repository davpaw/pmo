import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, MAX_ASKS, MAX_BOXES, TEXT_BUDGET, asksFor, boxesFor, budgetViolations, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { renderDecisionInbox } from '@highered/ui-requests'
import { toHtml } from '@highered/shared-ui'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { CATALOG_ASK_MESSAGES } from './asks-copy.js'
import { renderInbox } from './inbox-view.js'

// Step 8.2.41: asks and boxes for the catalog roles, and every screen of the package within the text budget (docs/plans/TEXT-AUDIT-2026-12-17.md).
// Owner approved prototype 8.2.41 on 2026-12-17 (G-039); the screens are built to match it.
const clock = () => new Date('2026-10-18T14:00:00Z')
const ES = { language: 'es-US', locale: 'es-US' }
const open = (role, route, preferences) => { const store = createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, preferences }); store.setRole(role); store.navigate(route); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const SCREENS = [['catalog-manager', 'releases'], ['catalog-manager', 'source-review'], ['catalog-manager', 'publication-gate'], ['registrar', 'inbox'], ['registrar', 'publication-gate']]

test('every screen of the package is within the text budget in the default state, in en-US and es-US', () => {
  for (const preferences of [undefined, ES]) for (const [role, route] of SCREENS) {
    const store = open(role, route, preferences), m = measureScreen(store.getState(), store.meta)
    assert.deepEqual(budgetViolations(m), [], `${role}/${route}/${preferences?.language ?? 'en-US'}: ${JSON.stringify({ ...m, proseBlocks: m.proseBlocks })}`)
    assert.ok(m.titleWords <= TEXT_BUDGET.titleWords && m.proseWords <= TEXT_BUDGET.proseWords && m.totalWords <= TEXT_BUDGET.totalWords)
  }
})

test('each role declares at most 8 asks, filtered by its grants, and the registrar never sees the manager asks', () => {
  const manager = open('catalog-manager', 'releases'), registrar = open('registrar', 'inbox')
  const mine = asksFor(manager.getState(), manager.meta).asks, theirs = asksFor(registrar.getState(), registrar.meta).asks
  assert.ok(mine.length > 0 && mine.length <= MAX_ASKS)
  assert.ok(theirs.length > 0 && theirs.length <= MAX_ASKS)
  assert.deepEqual(mine.map((ask) => ask.id), ['draft', 'published', 'publish', 'conflicts', 'decide', 'gate', 'exception'])
  assert.deepEqual(theirs.map((ask) => ask.id), ['decisions', 'gate', 'set-gate'])
  assert.deepEqual(mine.filter((ask) => ask.kind === 'change').map((ask) => ask.id), ['publish', 'decide', 'exception'])
  const forged = manager.ask('Suggest a value', { module: 'registrar', role: 'registrar', ask: 'set-gate' })
  assert.equal(forged.code, 'POLICY_DENIED', 'a pill for an ask the role may not run is refused')
})

test('the Releases boxes show the few figures that matter, at most three values each, and nothing else', () => {
  const store = open('catalog-manager', 'releases'), boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => [box.id, box.kind]), [['draft', 'answer'], ['published', 'answer'], ['publish', 'change']])
  assert.ok(boxes.length <= MAX_BOXES && boxes.every((box) => box.values.length >= 1 && box.values.length <= 3))
  assert.deepEqual(boxes[0].values, [{ label: 'Version', value: 'v2026.10.18-draft' }, { label: 'Courses', value: '2,448' }, { label: 'Conflicts', value: '3' }])
  assert.deepEqual(boxes[1].values, [{ label: 'Version', value: 'v2026.08.30' }, { label: 'Courses', value: '2,448' }])
  assert.deepEqual(boxes[2].values, [{ label: 'Gate', value: 'Blocked' }, { label: 'Open conflicts', value: '3' }])
  assert.match(page(store), /data-box="publish"|ds-box--change/, 'the change box is drawn')
  assert.match(page(store), /Needs approval/)
})

test('box rules: a box is drawn only when it is about the screen and its rule says so, and the values follow the records', () => {
  const store = open('catalog-manager', 'releases')
  store.setRole('registrar'); store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }); store.setRole('catalog-manager')
  assert.deepEqual(boxesFor(store.getState(), store.meta).find((box) => box.id === 'publish').values[0], { label: 'Gate', value: 'Met' })
  assert.equal(store.requestPublication('v2026.10.18-draft').ok, true)
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['published'], 'no draft is left, so the draft and publish boxes go')
  store.navigate('source-review')
  const review = boxesFor(store.getState(), store.meta)
  assert.deepEqual(review.map((box) => box.id), ['conflicts', 'decide'])
  assert.deepEqual(review[0].values, [{ label: 'Waiting', value: '3' }, { label: 'Decided', value: '0' }])
  assert.deepEqual(review[1].values, [{ label: 'Course', value: 'NPHS1520' }, { label: 'Suggested', value: 'Registrar value 3' }])
  store.decideConflicts(['CONF-1', 'CONF-2', 'CONF-3'], 'approve:Registrar import', 'Matches the record', true)
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['conflicts'], 'nothing waits, so the decide box goes')
  store.navigate('publication-gate')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => box.id), ['gate'], 'the exception box needs a failing draft')
  const fresh = open('catalog-manager', 'publication-gate')
  const boxes = boxesFor(fresh.getState(), fresh.meta)
  assert.deepEqual(boxes.map((box) => box.id), ['gate', 'exception'])
  assert.deepEqual(boxes[0].values, [{ label: 'Conflicts allowed', value: '0' }, { label: 'Drop allowed', value: '1%' }, { label: 'Held drafts', value: '1' }])
  assert.deepEqual(boxes[1].values, [{ label: 'Draft', value: 'v2026.10.18-draft' }, { label: 'Check', value: 'Conflicts' }])
  fresh.requestGateException('v2026.10.18-draft', 'Please allow it', true)
  assert.deepEqual(boxesFor(fresh.getState(), fresh.meta).map((box) => box.id), ['gate'], 'once asked, the exception box goes')
})

test('the registrar boxes follow the decision queue and the limits, and a box on another screen is not drawn', () => {
  const store = open('registrar', 'inbox')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => [box.id, box.kind]), [['decisions', 'answer']])
  assert.deepEqual(boxesFor(store.getState(), store.meta)[0].values, [{ label: 'Waiting', value: '0' }, { label: 'Decided', value: '0' }])
  store.navigate('publication-gate')
  const boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => [box.id, box.kind]), [['gate', 'answer'], ['set-gate', 'change']])
  assert.deepEqual(boxes[1].values, [{ label: 'Conflicts allowed', value: '0' }, { label: 'Drop allowed', value: '1%' }, { label: 'Last change', value: 'Initial' }])
  store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 2 })
  assert.deepEqual(boxesFor(store.getState(), store.meta)[1].values[2], { label: 'Last change', value: 'Oct 18, 2026' })
})

test('a change box is only a proposal: asking changes no record and decides nothing', () => {
  const store = open('catalog-manager', 'releases')
  const before = JSON.stringify([store.getState().ledger, store.getState().requests, store.getState().sourceDecisions, store.getState().publicationRules, store.getState().proposals])
  for (const id of ['publish', 'decide', 'exception']) {
    const ask = asksFor(store.getState(), store.meta).asks.find((item) => item.id === id)
    assert.equal(store.ask(ask.example, ask.context).ok, true, id)
    assert.ok(store.getState().answer.lines.length > 0, `${id} answers`)
  }
  assert.equal(JSON.stringify([store.getState().ledger, store.getState().requests, store.getState().sourceDecisions, store.getState().publicationRules, store.getState().proposals]), before)
})

test('every ask example is answered by the module for its own screen, in en-US and es-US', () => {
  for (const preferences of [undefined, ES]) for (const [role, route] of [['catalog-manager', 'releases'], ['registrar', 'inbox']]) {
    const store = open(role, route, preferences), asks = asksFor(store.getState(), store.meta).asks
    for (const ask of asks) {
      assert.ok(ask.example.split(/\s+/).length <= 4, `${ask.id} pill text is four words or fewer`)
      assert.equal(store.ask(ask.example, ask.context).ok, true)
      const answer = store.getState().answer
      assert.notEqual(answer.title, 'Try asking for a screen', `${role}/${ask.id}/${preferences?.language ?? 'en-US'} is understood`)
      assert.equal(answer.action.route, ask.route, `${role}/${ask.id} opens the screen it is about`)
    }
  }
})

test('the answers use the records and are written in the person’s language', () => {
  const es = open('catalog-manager', 'releases', ES)
  es.ask('¿Qué cambió?')
  assert.match(es.getState().answer.lines.join(' '), /El borrador v2026\.10\.18-draft tiene 2\.?448 cursos|2,448 cursos/)
  es.ask('¿Puedo publicar?')
  assert.match(es.getState().answer.lines.join(' '), /No se cumple la puerta: Demasiados conflictos de fuentes abiertos\./)
  es.ask('Sugerir un valor')
  assert.match(es.getState().answer.lines.join(' '), /Valor propuesto: el Valor del registrador \(3\)/)
  const registrar = open('registrar', 'inbox')
  registrar.ask('What is allowed?')
  assert.match(registrar.getState().answer.lines.join(' '), /Up to 0 open source conflicts and 1% of published courses removed\./)
})

test('About this page returns the explanation cut from each screen, in en-US and es-US, and the explanations fit the limit', () => {
  const expected = {
    releases: [/A draft release goes to the registrar only when the gate is met/, /Un borrador pasa al registrador solo cuando se cumple la puerta/],
    'source-review': [/The assistant only suggests a source from the held values/, /El asistente solo sugiere una fuente/],
    'publication-gate': [/A draft over a limit cannot go\./, /Un borrador que supera un límite no puede pasar\./],
  }
  for (const [route, [en, es]] of Object.entries(expected)) {
    for (const [preferences, pattern, about] of [[undefined, en, 'About this page'], [ES, es, 'Acerca de esta página']]) {
      const store = open('catalog-manager', route, preferences)
      store.ask(about)
      assert.match(page(store), pattern, `${route}/${preferences?.language ?? 'en-US'}`)
    }
  }
  for (const preferences of [undefined, ES]) {
    const store = open('registrar', 'inbox', preferences)
    store.ask(preferences ? 'Acerca de esta página' : 'About this page')
    assert.match(page(store), preferences ? /Abrir el plan de un estudiante queda registrado/ : /Opening a student plan is logged and the student can see it/)
  }
  for (const language of ['en-US', 'es-US']) for (const [key, text] of Object.entries(CATALOG_ASK_MESSAGES[language])) {
    if (key.startsWith('explain.') || key.startsWith('box.')) assert.ok(text.split(/\s+/).length <= 80, `${language}/${key}`)
  }
  assert.deepEqual(Object.keys(CATALOG_ASK_MESSAGES['es-US']).sort(), Object.keys(CATALOG_ASK_MESSAGES['en-US']).sort())
})

test('notices a person must read stay on screen: the paused note, the typo flag, the blocked reason and the consent', () => {
  const releases = page(open('catalog-manager', 'releases'))
  assert.match(releases, /Too many open source conflicts\./, 'why sending is unavailable stays visible')
  const review = open('catalog-manager', 'source-review')
  review.reviewConflict('CONF-3')
  assert.match(page(review), /role="status">Check: 10 credits is unusually high\./)
  const met = open('catalog-manager', 'releases')
  met.setRole('registrar'); met.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }); met.setRole('catalog-manager')
  assert.match(page(met), /<label><input type="checkbox" name="confirm" value="yes" required \/> I confirm sending\.<\/label>/)
})

test('the Decisions screen is the shared inbox with only its two long sentences replaced, and the sentences are in the explanation', () => {
  for (const preferences of [undefined, ES]) {
    const store = open('registrar', 'inbox', preferences), state = store.getState()
    const shared = toHtml(renderDecisionInbox(state)), ours = toHtml(renderInbox(state))
    assert.notEqual(ours, shared)
    assert.doesNotMatch(ours, /is logged and the student can see it|queda registrado y el estudiante puede verlo/)
    assert.match(shared, /Select a request to review it\. Opening a student’s plan is logged and the student can see it\./, 'the shared wording the replacement relies on is unchanged')
    assert.match(ours, /Select a request\.|Elija una solicitud\./)
    assert.equal(ours.replace(/<p class="muted">(?:Select a request\.|Elija una solicitud\.)<\/p>/, ''), shared.replace(/<p class="muted">Select a request to review it\. Opening a student’s plan is logged and the student can see it\.<\/p>/, '').replace(/<p class="muted">Opening a student plan is logged and the student can see it\.<\/p>/, '').replace(/<p class="muted">Abrir el plan de un estudiante queda registrado y el estudiante puede verlo\.<\/p>/, ''), 'nothing else differs')
  }
})
