import test from 'node:test'
import assert from 'node:assert/strict'
import { createHost, defineModule, renderAppHtml, roleOf, routeAssistant, routeLabel, routeLabelText } from './index.js'

const decisions = routeLabel('route.decisions', { 'en-US': 'Decisions', 'es-US': 'Decisiones' })
const module = (label) => defineModule({
  id: 'labelled',
  role: roleOf('advisor', 'notes'),
  routes: [{ id: 'notes', label, icon: 'N' }, { id: 'plain', label: 'Plain page', icon: 'P' }],
  views: { notes: () => '<h1>Notes</h1>', plain: () => '<h1>Plain</h1>' },
  assistant: routeAssistant({ placeholder: 'Ask', hint: 'Try', intents: [{ id: 'notes', match: /note/, route: 'notes' }] }),
})
const render = (label, preferences) => {
  const host = createHost({ modules: [module(label)], preferences })
  return { host, html: renderAppHtml(host.getState(), host.meta) }
}

test('a route label message shows the text for the person language and a plain string shows as written', () => {
  const en = render(decisions, { language: 'en-US', locale: 'en-US' }).html
  const es = render(decisions, { language: 'es-US', locale: 'es-US' }).html
  assert.match(en, /Decisions<\/button>/)
  assert.match(es, /Decisiones<\/button>/)
  assert.doesNotMatch(es, /Decisions</)
  for (const html of [en, es]) assert.match(html, /Plain page<\/button>/)
})

test('a language the message lacks falls back to the same language, then to English', () => {
  const regional = routeLabel('route.x', { 'en-US': 'Plans', 'es-US': 'Planes' })
  assert.equal(routeLabelText(regional, 'es-MX'), 'Planes')
  assert.equal(routeLabelText(regional, 'fr-FR'), 'Plans')
  assert.equal(routeLabelText(regional, { preferences: { language: 'es-US', locale: 'es-US' } }), 'Planes')
  assert.equal(routeLabelText('Plain', 'es-US'), 'Plain')
})

test('the assistant names the screen in the language of the person', () => {
  const { host } = render(decisions, { language: 'es-US', locale: 'es-US' })
  host.ask('show my notes')
  assert.equal(host.getState().answer.action.label, 'Open Decisiones')
})

test('only the message key is enumerable, so the Atlas registry records the key and a rename needs no registry edit', () => {
  const renamed = routeLabel('route.decisions', { 'en-US': 'Rulings', 'es-US': 'Fallos' })
  assert.equal(JSON.stringify({ label: decisions }), '{"label":{"messageKey":"route.decisions"}}')
  assert.equal(JSON.stringify(decisions), JSON.stringify(renamed))
})

test('a malformed route label is refused', () => {
  assert.throws(() => routeLabel('', { 'en-US': 'x' }), /needs a key/)
  assert.throws(() => routeLabel('k', { 'es-US': 'x' }), /needs en-US text/)
  assert.throws(() => routeLabel('k', { 'en-US': '' }), /no text/)
  assert.throws(() => module({ messageKey: 'k' }), /neither text nor a route label message/)
})
