import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CAMPAIGN_MESSAGES, CODE_GROUPS, campaignText, codeText, dateOf } from './campaign-copy.js'
import { ORG_LABEL, SECTIONS, MEDIA } from './campaign-fixtures.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.52.10: the campaign views read every word from en-US and es-US catalogues (G-036).
const en = CAMPAIGN_MESSAGES['en-US']; const es = CAMPAIGN_MESSAGES['es-US']

test('both catalogues have the same ids, and no entry is empty', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const catalogue of [en, es]) for (const [id, text] of Object.entries(catalogue)) assert.ok(text.trim(), id)
})

test('every code a view can show has an entry in both locales', () => {
  for (const [group, codes] of Object.entries(CODE_GROUPS)) for (const code of codes) for (const [name, catalogue] of [['en-US', en], ['es-US', es]]) assert.ok(catalogue[`${group}.${code}`], `${name} is missing ${group}.${code}`)
})

test('the code lists match the codes the domain and the fixtures actually define', () => {
  assert.deepEqual([...CODE_GROUPS.org].sort(), Object.keys(ORG_LABEL).sort())
  assert.deepEqual([...CODE_GROUPS.section].sort(), Object.keys(SECTIONS).sort())
  assert.deepEqual([...CODE_GROUPS.media].sort(), Object.keys(MEDIA).sort())
  const found = (file) => [...readFileSync(new URL(`../../recruiting/src/${file}`, import.meta.url), 'utf8').matchAll(/(?:code: |add\(|reason: )'([A-Z_]+)'/g)].map((match) => match[1])
  const gate = new Set(CODE_GROUPS.gate); const clone = new Set(CODE_GROUPS.clone); const review = new Set(CODE_GROUPS.review); const problem = new Set(CODE_GROUPS.problem)
  for (const code of found('campaign-library.js')) assert.ok(clone.has(code) || problem.has(code), `unmapped clone code ${code}`)
  for (const code of found('campaign-package.js')) assert.ok(gate.has(code) || review.has(code) || problem.has(code), `unmapped package code ${code}`)
  const reason = new Set(CODE_GROUPS.reason)
  for (const code of found('campaign-dispatch.js')) assert.ok(reason.has(code) || problem.has(code) || gate.has(code) || false, `unmapped dispatch code ${code}`)
  const finding = new Set(CODE_GROUPS.finding)
  for (const code of found('campaign-report.js')) assert.ok(finding.has(code), `unmapped finding code ${code}`)
})

test('plurals, lists, dates and numbers follow the language and locale', () => {
  const state = { preferences: { language: 'es-US', locale: 'es-US' } }
  assert.equal(campaignText(state, 'card.summary', { channels: 'Correo', snapshot: 'C@v1', count: 1, restricted: 'x' }), 'Correo · cohorte C@v1 (1 persona) · x')
  assert.match(campaignText(state, 'card.summary', { channels: 'Correo', snapshot: 'C@v1', count: 80, restricted: 'x' }), /80 personas/)
  assert.equal(codeText(state, 'channel', 'sms'), 'Mensaje de texto')
  assert.equal(codeText({}, 'channel', 'sms'), 'Text message')
  assert.equal(codeText(state, 'problem', 'SOMETHING_NEW'), 'SOMETHING_NEW', 'an unknown code is shown as itself')
  assert.match(dateOf(state, '2026-12-14T15:00:00Z'), /dic/i)
  assert.match(dateOf({}, '2026-12-14T15:00:00Z'), /Dec/)
  assert.equal(campaignText({ preferences: { language: 'fr-FR' } }, 'pkg.freeze'), 'Freeze package', 'a language with no catalogue falls back to English')
  assert.equal(campaignText({}, 'pkg.cohortOption', { name: '<b>x</b>', id: 'C', version: 1, count: 2 }), '<b>x</b> (C v1, 2 people)', 'plain text is returned unescaped; html`` escapes it once')
})

test('the Campaigns page changes language and shows Spanish words, with no English left in the views', () => {
  const host = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], clock: () => new Date('2026-10-18T14:00:00Z') })
  host.setRole('recruiter'); host.navigate('campaigns')
  const page = (preferences) => { const state = host.getState(); return renderAppHtml({ ...state, preferences }, host.meta) }
  // The Campaigns screen shows one pane at a time (step 8.2.40): Build, Library or Report.
  const pane = (name, preferences) => { host.campaignPane(name); return page(preferences) }
  const english = pane('build', { language: 'en-US', locale: 'en-US' }) + pane('report', { language: 'en-US', locale: 'en-US' }) + pane('library', { language: 'en-US', locale: 'en-US' })
  assert.match(english, /Governed package/); assert.match(english, /Campaign governance report/); assert.match(english, /Package library/)
  const spanish = pane('build', { language: 'es-US', locale: 'es-US' }) + pane('report', { language: 'es-US', locale: 'es-US' }) + pane('library', { language: 'es-US', locale: 'es-US' })
  for (const word of ['Paquete regulado', 'Informe de gobernanza de campañas', 'Biblioteca de paquetes', '¿Para qué cohorte publicada es este paquete?', 'Correo electrónico', 'Crear', 'Biblioteca', 'Informe']) assert.match(spanish, new RegExp(word))
  for (const word of ['Governed package', 'Campaign governance report', 'Package library', 'Freeze package']) assert.doesNotMatch(spanish, new RegExp(word))
})
