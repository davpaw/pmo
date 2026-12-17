import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { catalogManagerModule, registrarCatalogModule } from './index.js'
import { RELEASES_MESSAGES } from './releases-copy.js'
import { groupConflicts } from './releases-view.js'

// Step 8.15.12: the Releases screen shows each conflict with its course title and a link to its comparison, the gate result and
// why sending is unavailable, the draft against the published release, a draft-only assistant summary and the release history.
const clock = () => new Date('2026-10-18T14:00:00Z')
const open = (preferences) => createHost({ modules: [catalogManagerModule, registrarCatalogModule], clock, preferences })
const page = (store) => renderAppHtml(store.getState(), store.meta)
const DRAFT = 'v2026.10.18-draft'

test('every open conflict shows its course title, both values and a link to its comparison, and all are counted', () => {
  const out = page(open())
  assert.match(out, /3 open source conflicts in all/)
  assert.equal((out.match(/data-conflict="CONF-/g) ?? []).length, 3)
  assert.match(out, /<strong>NPHS1520<\/strong> · State and Local Framework for Emergency Preparedness/)
  assert.match(out, /Credits: Registrar import says 3; Department submission says 4/)
  assert.doesNotMatch(out, /Neither source is marked as the one that wins/, 'the sentence moved to the page explanation (8.2.41)')
  assert.equal((out.match(/data-action="review-conflict"/g) ?? []).length, 3)
  assert.match(out, /aria-label="Compare NPHS1520 State and Local Framework for Emergency Preparedness in Source review"/)
})

test('the link opens Source review on the chosen conflict and changes no record', () => {
  const store = open()
  const before = JSON.stringify(store.getState().ledger)
  assert.equal(store.reviewConflict('nope').code, 'NOT_FOUND')
  assert.equal(store.reviewConflict('CONF-2').ok, true)
  assert.equal(store.getState().reviewConflictId, 'CONF-2')
  assert.equal(JSON.stringify(store.getState().ledger), before)
  assert.equal(store.navigate('source-review').ok, true)
})

test('the gate result is one line, and the send action is unavailable with the reason until the gate is met', () => {
  const out = page(open())
  assert.match(out, /Gate not met: 3 open source conflicts, 0 allowed\./)
  assert.match(out, /<button[^>]*disabled[^>]*aria-describedby="send-reason-v2026\.10\.18-draft"/)
  assert.match(out, /Too many open source conflicts\./)
  assert.doesNotMatch(out, /data-form="request-publication"/)
})

test('sending needs the person to confirm, and nothing is sent without it', () => {
  const store = open()
  store.setRole('registrar'); store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }); store.setRole('catalog-manager')
  const out = page(store)
  assert.match(out, /Gate met: 3 open source conflicts, 3 allowed\./)
  assert.match(out, /<form data-form="request-publication"[^>]*>[\s\S]*name="confirm" value="yes" required/)
  assert.equal(store.getState().proposals.filter((item) => item.kind === 'catalog-release').length, 0)
  assert.equal(store.requestPublication(DRAFT).ok, true)
  assert.match(page(store), /Waiting for a decision/)
})

const answerOf = (store, text) => { store.ask(text); const { title, lines, action } = store.getState().answer; return { title, text: lines.join('\n'), action } }

test('the draft is compared with the published release by count when asked, and says what the records cannot list', () => {
  assert.doesNotMatch(page(open()), /data-diff/, 'the comparison card left the screen (8.2.41)')
  const answer = answerOf(open(), 'What changed?')
  assert.match(answer.text, /The draft v2026\.10\.18-draft has 2,448 courses; the published release v2026\.08\.30 has 2,448 courses\./)
  assert.match(answer.text, /The course count is the same\./)
  assert.match(answer.text, /3 courses have an open source conflict\./)
  assert.match(answer.text, /cannot be listed by name yet/)
  assert.equal(answer.action.route, 'releases')
})

test('the assistant summary groups conflicts by cause, is only a draft, and is returned when asked', () => {
  const store = open()
  assert.doesNotMatch(page(store), /data-assistant-draft/, 'the draft card left the screen (8.2.41)')
  const answer = answerOf(store, 'Can I publish?')
  assert.match(answer.text, /No value is approved and nothing is sent until you confirm it\./)
  assert.match(answer.text, /Credits: 3 conflicts in NPHS, BUSHRM, SLOVAK\. The department submission and the registrar import differ by 1\./)
  assert.deepEqual(groupConflicts([{ field: 'credits', subject: 'A', values: [{ value: 3 }, { value: 4 }] }, { field: 'credits', subject: 'B', values: [{ value: 3 }, { value: 6 }] }]).map((g) => [g.count, g.low, g.high]), [[2, 1, 3]])
  assert.equal(store.getState().publicationRules.maxOpenConflicts, 0, 'reading the summary changes nothing')
  assert.equal(store.getState().requests.length, 0, 'asking sends nothing')
})

test('the history says who asked and who decided, and what is not held', () => {
  const store = open()
  assert.match(page(store), /No requests yet\./)
  store.setRole('registrar'); store.setPublicationRules({ maxOpenConflicts: 3, maxCourseDropPct: 1 }); store.setRole('catalog-manager')
  const { proposalId } = store.requestPublication(DRAFT)
  assert.match(page(store), /v2026\.10\.18-draft: asked Oct 18, 2026 by /)
  assert.match(page(store), /waiting for the registrar/)
  store.setRole('registrar'); store.decide(proposalId, 'approve', 'Credit differences accepted'); store.setRole('catalog-manager')
  assert.match(page(store), /v2026\.10\.18-draft: approved Oct 18, 2026 by /)
})

test('the screen reads in Spanish with locale numbers, and the messages match key for key', () => {
  const out = page(open({ language: 'es-US', locale: 'es-US' }))
  assert.match(out, /Versiones/)
  assert.match(out, /3 conflictos de fuentes abiertos en total/)
  assert.match(out, /Créditos: Importación del registrador 3; Envío del departamento 4/)
  assert.match(out, /Puerta no cumplida: 3 conflictos de fuentes abiertos, 0 permitidos\./)
  assert.match(out, /2\.?448|2,448/)
  assert.doesNotMatch(out, /\{|\[object|undefined|field\.|conflict\.|assist\./)
  assert.deepEqual(Object.keys(RELEASES_MESSAGES['es-US']).sort(), Object.keys(RELEASES_MESSAGES['en-US']).sort())
})

test('the screen carries no colour literal and no text built from fragments', () => {
  const source = readFileSync(new URL('./releases-view.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(page(open()), /\[object Object\]|NaN/)
})
