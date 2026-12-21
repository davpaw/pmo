import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASKS, asksFor, boxesFor, budgetViolations, createHost, measureMarkup, measureScreen, renderAppHtml } from '@highered/ui-kernel'
import { registrarModule } from './index.js'
import { REGISTRAR_ASKS } from './asks.js'

// Step 8.2.43: the registrar's screens are within the text budget, the asks and boxes read the module's own records, and the prose that
// left the screens is returned by About this page. Owner approved prototype 8.2.43 on 2026-12-20; screens built to match.
const clock = () => new Date('2026-10-18T14:00:00Z')
const standalone = (preferences) => createHost({ modules: [registrarModule], clock, preferences })
const registrar = (preferences) => { const store = standalone(preferences); assert.equal(store.setRole('registrar').ok, true); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const words = (text) => String(text).split(/\s+/).filter(Boolean).length
const LANGUAGES = [['en-US', { language: 'en-US', locale: 'en-US' }], ['es-US', { language: 'es-US', locale: 'es-US' }]]
const SCREENS = ['inbox', 'studio', 'enrollment', 'record-corrections', 'publication-gate', 'scenario-gate', 'questions']

/** The boxes as a person sees them: the hidden explanation and confirmation are opened on request, so they are not counted. */
const visibleBoxes = (store) => {
  const out = page(store), start = out.indexOf('<section class="ask-boxes"')
  if (start < 0) return ''
  const markup = out.slice(start, out.indexOf('</section>', start))
  return markup.replace(/<p class="ds-box__explain"[^>]*hidden>[\s\S]*?<\/p>/g, '').replace(/<div class="ds-box__confirm"[^>]*hidden>[\s\S]*?<\/div>/g, '')
}

test('every screen of the package is within the text budget, in English and Spanish, boxes included', () => {
  for (const [name, preferences] of LANGUAGES) {
    const store = registrar(preferences)
    for (const route of SCREENS) {
      store.navigate(route)
      const label = `${name} ${route}`, screen = measureScreen(store.getState(), store.meta), boxes = measureMarkup(visibleBoxes(store))
      assert.deepEqual(budgetViolations(screen), [], label)
      assert.deepEqual(budgetViolations(boxes), [], `${label} boxes`)
      assert.ok(screen.totalWords + boxes.totalWords <= 120, `${label}: ${screen.totalWords} words on the screen and ${boxes.totalWords} in its boxes`)
      assert.ok(screen.proseWords + boxes.proseWords <= 20, `${label}: prose ${screen.proseWords + boxes.proseWords}`)
    }
  }
})

test('the module declares at most eight asks, each box shows at most four values and every pill is four words or fewer', () => {
  assert.ok(REGISTRAR_ASKS.length >= 1 && REGISTRAR_ASKS.length <= MAX_ASKS)
  for (const [name, preferences] of LANGUAGES) {
    const store = registrar(preferences)
    for (const route of store.meta.routes.registrar) {
      store.navigate(route.id)
      for (const box of boxesFor(store.getState(), store.meta)) {
        assert.ok(box.values.length >= 1 && box.values.length <= 4, `${name} ${box.id}`)
        for (const item of box.values) assert.ok(words(item.label) <= 4, `${name} ${box.id} label ${item.label}`)
      }
    }
    for (const ask of asksFor(store.getState(), store.meta).asks) {
      assert.ok(words(ask.title) <= 4, `${name} title ${ask.title}`)
      assert.ok(words(ask.example) <= 4, `${name} example ${ask.example}`)
    }
  }
})

test('What can I do? gives the registrar their own pills, and every pill reaches the screen it is about, in both languages, changing nothing', () => {
  for (const [name, preferences] of LANGUAGES) {
    const ids = asksFor(registrar(preferences).getState(), registrar(preferences).meta).asks.map((ask) => ask.id)
    assert.deepEqual(ids, ['decisions', 'holds', 'seats', 'policy', 'corrections', 'publication', 'gate', 'questions'], name)
    for (const id of ids) {
      // A fresh host for each ask: the assistant rate-limits a burst of asks from one person.
      const store = registrar(preferences), ask = asksFor(store.getState(), store.meta).asks.find((item) => item.id === id)
      const before = JSON.stringify([store.getState().applications, store.getState().drafts, store.getState().proposals, store.getState().ledger.length])
      assert.equal(store.ask(ask.example, ask.context).ok, true)
      const answer = store.getState().answer
      assert.ok(answer && answer.title !== 'Try asking for a screen', `${name} ${id}: the assistant did not understand its own example`)
      assert.ok(store.meta.routes.registrar.some((item) => item.id === answer.action?.route), `${name} ${id}: the answer opens a screen of the role`)
      assert.equal(JSON.stringify([store.getState().applications, store.getState().drafts, store.getState().proposals, store.getState().ledger.length]), before, `${name} ${id}: an ask changes nothing`)
    }
  }
})

test('the boxes read the module\'s own records: holds, seats, waiting decisions and policy drafts', () => {
  const store = registrar()
  store.navigate('enrollment')
  const boxes = boxesFor(store.getState(), store.meta)
  assert.deepEqual(boxes.map((box) => box.id), ['holds', 'seats'])
  assert.deepEqual(boxes[0].values, [{ label: 'Students blocked', value: '1' }, { label: 'Mine to clear', value: '1' }])
  assert.deepEqual(boxes[1].values, [{ label: 'Seats left', value: '2' }, { label: 'Offers out', value: '1' }])
  store.navigate('inbox')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => [box.id, box.values]), [['decisions', [{ label: 'Decisions', value: '0' }]]])
  store.navigate('studio')
  assert.deepEqual(boxesFor(store.getState(), store.meta).map((box) => [box.id, box.values]), [['policy', [{ label: 'Waiting for you', value: '0' }]]])
  // A figure the screen has not read is not drawn as a zero: connected with nothing read there is no waiting-decisions box.
  const connected = { ...store.getState(), remote: true, resources: {}, applications: [] }
  assert.equal(boxesFor({ ...connected, route: 'inbox' }, store.meta).length, 0)
  // Spanish figures and labels.
  const es = registrar({ language: 'es-US', locale: 'es-US' }); es.navigate('enrollment')
  assert.deepEqual(boxesFor(es.getState(), es.meta)[0].values.map((item) => item.label), ['Estudiantes bloqueados', 'Por quitar'])
})

test('the studio keeps its policies, drafts and review controls and loses only the explanation paragraphs', () => {
  const store = registrar(); store.navigate('studio')
  const out = page(store)
  assert.match(out, /Credit overload review/); assert.match(out, /18 credits/); assert.match(out, /Version 3/); assert.match(out, /Guard policy/)
  assert.doesNotMatch(out, /Institution policy\. Purpose|A load above the limit needs advisor approval/)
})

test('Enrollment opens a student on request: the checklist and the reason form are not on screen until Clear hold or Checklist is chosen', () => {
  const store = registrar(); store.navigate('enrollment')
  let out = page(store)
  assert.doesNotMatch(out, /data-form="clear-hold"|data-checklist=/)
  assert.match(out, /data-action="enrollment-open" data-id="[^"]+" aria-expanded="false">Clear hold/); assert.match(out, />Checklist</)
  assert.doesNotMatch(out, /What these words mean|Holds are kept apart/)
  const app = store.getState().applications.find((item) => (item.holds ?? []).length)
  store.setEnrollmentUi({ ...store.getState().enrollmentUi, open: app.id })
  out = page(store)
  assert.match(out, /data-form="clear-hold"/); assert.match(out, /data-checklist=/); assert.match(out, /Reason \(student sees it\)/); assert.match(out, />Close</)
})

test('About this page is not fixed text: no route declares an explanation and the local demo says it is unavailable, in English and Spanish', () => {
  const unavailable = { 'en-US': /The explanation is not available right now/, 'es-US': /La explicación no está disponible ahora/ }
  for (const [name, preferences] of LANGUAGES) {
    const store = registrar(preferences)
    for (const route of SCREENS) {
      assert.equal(store.meta.routes.registrar.find((item) => item.id === route).explain, undefined, `${name} ${route} declares fixed text`)
      store.navigate(route); store.ask(name === 'en-US' ? 'About this page' : 'Acerca de esta página')
      assert.match(page(store), unavailable[name], `${name} ${route}`)
    }
  }
})
