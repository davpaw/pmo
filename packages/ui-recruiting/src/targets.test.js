import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { wizardDriver } from './wizard-test-kit.js'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { APPROVER_MESSAGES } from './approver-copy.js'
import { LIMITS_MESSAGES } from './limits-copy.js'
import { PIPELINE_MESSAGES } from './pipeline-copy.js'
import { TARGETS_MESSAGES } from './targets-copy.js'
import { lookupCatalog } from './catalog.js'
import { audienceOf } from './data.js'
import { enrollmentManagerModule, patchFromFields, recruitingModule, talentLeadModule } from './index.js'

// Step 8.22.8: the recruiter's Targets and Cohorts screens, split by job, with values to choose, an audience check and a confirmed publish.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const demo = (route, language = 'en-US') => { const store = createHost({ modules, clock, preferences: { language, locale: language } }); store.navigate(route); return store }
const page = (store) => renderAppHtml(store.getState(), store.meta)
const screen = (store, marker) => { const out = page(store); const from = out.indexOf(marker); return out.slice(from, out.indexOf('<aside', from) > 0 ? out.indexOf('<aside', from) : undefined) }
const kindOf = (store, id = 'student') => store.getState().targetKinds.find((kind) => kind.id === id)
const patchOf = (store, change = {}, id = 'student') => ({ ...patchFromFields(kindOf(store, id), { label: kindOf(store, id).label, summary: kindOf(store, id).summary, 'channel-email': 'on', 'channel-sms': 'on', notices: kindOf(store, id).notices.join('\n'), excludeTerritory: ['International'], majorAny: [] }), ...change })

test('every message catalogue has the same ids in both languages and no id is defined twice', () => {
  const sets = { approver: APPROVER_MESSAGES, limits: LIMITS_MESSAGES, pipeline: PIPELINE_MESSAGES, targets: TARGETS_MESSAGES }
  const seen = new Map()
  for (const [name, set] of Object.entries(sets)) {
    assert.deepEqual(Object.keys(set['es-US']).sort(), Object.keys(set['en-US']).sort(), name)
    for (const id of Object.keys(set['en-US'])) { assert.equal(seen.has(id), false, `${id} is in ${seen.get(id)} and ${name}`); seen.set(id, name) }
    for (const language of ['en-US', 'es-US']) for (const id of Object.keys(set[language])) assert.equal(CAMPAIGN_MESSAGES[language][id], set[language][id])
  }
  const base = readFileSync(new URL('./campaign-copy.js', import.meta.url), 'utf8')
  for (const id of seen.keys()) assert.equal(new RegExp(`^    '${id.replace(/\./g, '\\.')}':`, 'm').test(base), false, `${id} also in the base catalogue`)
})

test('every domain error code and every field the screens can show has words in both languages', () => {
  const targets = readFileSync(new URL('../../recruiting/src/targets.js', import.meta.url), 'utf8')
  const codes = new Set([...targets.matchAll(/error\('([A-Z_]+)'/g)].map((match) => match[1])); codes.add('FIELD_LOCKED'); codes.delete('PRESET')
  for (const language of ['en-US', 'es-US']) {
    for (const code of codes) assert.ok(TARGETS_MESSAGES[language][`target.error.${code}`], `${language} ${code}`)
    for (const field of ['id', 'territory', 'source', 'intendedMajor', 'stage', 'term', 'headcount', 'modeled', 'basis']) assert.ok(TARGETS_MESSAGES[language][`field.${field}`], `${language} ${field}`)
    for (const code of ['PROMPT_REQUIRED', 'POLICY_REFUSAL', 'OTHER']) assert.ok(TARGETS_MESSAGES[language][`cohorts.error.${code}`], code)
  }
})

test('each job has its own heading: kind settings, a new kind, and a pointer to the Cohorts page', () => {
  const store = demo('targets')
  const out = screen(store, 'data-targets')
  assert.equal((out.match(/<h1/g) ?? []).length, 1)
  assert.match(out, /<h1[^>]*>Targets<\/h1>/)
  assert.match(out, /<h2[^>]*>Student: kind settings<\/h2>/)
  assert.match(out, /<h2[^>]*>Add a target kind<\/h2>/)
  assert.match(out, /<h2[^>]*>Cohorts<\/h2>[\s\S]*data-route="cohorts"/)
  assert.doesNotMatch(out, /Cohort builder|Preview cohort|AI suggest/)
})

test('comma lists are replaced by values chosen from the platform lists, and nothing a kind holds is lost', () => {
  const store = demo('targets')
  const out = screen(store, 'data-targets')
  const catalog = lookupCatalog()
  assert.doesNotMatch(out, /comma list|list="t-|<datalist/)
  const wizard = wizardDriver(store, 'target:student')
  wizard.edit('filter-excludeTerritory')
  const territories = wizard.html()
  assert.match(territories, /data-value="International" aria-pressed="true"/)
  for (const territory of catalog.excludeTerritory) assert.match(territories, new RegExp(`data-value="${territory}"`))
  wizard.edit('filter-source')
  assert.match(wizard.html(), /Choose one, or none for any value\./)
  assert.doesNotMatch(wizard.html(), /aria-pressed="true"/, 'a kind with no source filter starts on Any')
  store.selectTarget('medical')
  const medical = wizardDriver(store, 'target:medical')
  medical.edit('filter-majorAny')
  for (const part of ['Health', 'Nutrition', 'Exercise', 'Biochem', 'Microbiology']) assert.match(medical.html(), new RegExp(`data-value="${part}" aria-pressed="true"`))
  assert.match(medical.html(), /data-value="Accounting, BSBA" aria-pressed="false"/)
  const round = patchFromFields(kindOf(store, 'medical'), { label: 'Medical', summary: 's', 'channel-email': 'on', majorAny: ['Health', 'Nutrition'], notices: 'Unsubscribe link' })
  assert.deepEqual(round.filter, { majorAny: ['Health', 'Nutrition'] })
  assert.deepEqual(patchFromFields(kindOf(store), { majorAny: 'a, b' }).filter, { majorAny: ['a', 'b'] })
})

test('Check the audience shows who the edited settings reach and who is left out, before anything is saved', () => {
  const store = demo('targets')
  assert.doesNotMatch(screen(store, 'data-targets'), /Choose Check the audience to see who the settings would reach before you save/, 'the hint is the page explanation now')
  store.ask('About this page')
  assert.match(page(store), /Choose Check the audience to see who the settings would reach, and who is left out for consent, before you save/)
  const patch = patchOf(store, { filter: { excludeTerritory: ['International'], source: 'Campus visit' } })
  const result = store.previewTarget('student', patch)
  assert.equal(result.ok, true)
  const wider = { ...kindOf(store), ...patch }
  const email = audienceOf(wider, 'email')
  const out = screen(store, 'data-targets')
  assert.match(out, /Who these settings would reach/)
  assert.match(out, new RegExp(`data-channel="email"[\\s\\S]*?${email.matched}[\\s\\S]*?${email.excludedDuplicates}[\\s\\S]*?${email.excludedNoConsent}[\\s\\S]*?<strong>${email.size}</strong>[\\s\\S]*?${audienceOf(kindOf(store), 'email').size}`))
  const checked = wizardDriver(store, 'target:student'); checked.edit('filter-source')
  assert.match(checked.html(), /data-value="Campus visit" aria-pressed="true"/, 'the wizard shows the settings that were checked')
  assert.deepEqual(kindOf(store).filter, { excludeTerritory: ['International'] })
  assert.equal(store.getState().ledger.some((item) => item.action.startsWith('policy.')), false)
  assert.equal(store.configureTarget('student', patch).ok, true)
  assert.equal(kindOf(store).filter.source, 'Campus visit')
  assert.equal(store.getState().targetPreview, null)
})

test('a change the rules refuse is explained in words when it is checked, and nothing is saved', () => {
  const store = demo('targets')
  const result = store.previewTarget('student', patchOf(store, { channels: [] }))
  assert.equal(result.ok, false)
  assert.match(screen(store, 'data-targets'), /Choose at least one channel this kind is allowed to use/)
  assert.doesNotMatch(screen(store, 'data-targets'), /Choose at least one channel from:/)
  store.setRole('enrollment-manager')
  assert.equal(store.previewTarget('student', {}).code, 'POLICY_DENIED')
})

test('a sentence in the prompt becomes a plain-language filter with its count and is not published until it is confirmed', () => {
  const store = demo('cohorts')
  assert.equal(store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source', fields: ['id', 'territory', 'source'] }).ok, true)
  const out = screen(store, 'data-cohorts')
  assert.match(out, /<h1[^>]*>Cohorts<\/h1>/)
  assert.match(out, /The filter, in plain words/)
  assert.match(out, /Territory: International/); assert.match(out, /Source: Website inquiry/)
  assert.doesNotMatch(out, /\{"territory"/)
  assert.match(out, /\d+ rows? reached, from the Recruiting prospects source/)
  assert.match(out, /Duplicate records are already left out of this count/)
  assert.match(out, /every package that uses it still goes to its approvers before anything can be sent/)
  assert.match(out, /name="confirm" required/)
  const refused = store.publishCohort({ name: 'International web', confirmed: false })
  assert.equal(refused.ok, false)
  assert.equal(store.getState().publishedCohorts.length, 0)
  assert.match(screen(store, 'data-cohorts'), /Confirm that you reviewed the filter before publishing/)
  const published = store.publishCohort({ name: 'International web', confirmed: true })
  assert.equal(published.ok, true)
  assert.equal(store.getState().publishedCohorts.length, 1)
  assert.ok(store.getState().ledger.some((item) => item.action === 'cohort.published'))
  assert.match(screen(store, 'data-cohorts'), /International web · CHRT-0001 version 1 · Recruiting prospects · \d+ rows?/)
})

test('a request for names, contact details or health information is refused in words', () => {
  const store = demo('cohorts')
  assert.equal(store.previewCohort({ prompt: 'list the email address of every prospect' }).ok, false)
  assert.match(screen(store, 'data-cohorts'), /Names, contact details, health and other protected details cannot be used/)
  assert.equal(store.previewCohort({ prompt: '' }).ok, false)
  assert.match(screen(store, 'data-cohorts'), /Describe the group in a sentence/)
  assert.equal(store.getState().cohortPreview, null)
})

test('the approver does not see the recruiter settings', () => {
  const store = demo('targets'); store.setRole('enrollment-manager'); store.navigate('targets')
  assert.doesNotMatch(screen(store, 'data-approval-limits'), /kind settings/)
})

test('Spanish shows both screens in Spanish with no English labels', () => {
  const store = demo('targets', 'es-US')
  store.previewTarget('student', patchOf(store, { filter: { excludeTerritory: ['International'], source: 'Campus visit' } }))
  const out = screen(store, 'data-targets')
  assert.match(out, /Destinatarios/); assert.match(out, /Student: ajustes del tipo/)
  store.ask('Acerca de esta página'); assert.match(page(store), /Elija Comprobar la audiencia/)
  const spanishWizard = wizardDriver(store, 'target:student'); spanishWizard.edit('filter-excludeTerritory')
  assert.match(spanishWizard.html(), /Territorios excluidos/); spanishWizard.toReview()
  assert.match(spanishWizard.html(), /Comprobar la audiencia/); assert.match(spanishWizard.html(), /Guardar ajustes/)
  assert.doesNotMatch(spanishWizard.html(), /Check the audience|Save settings|Review your answers|Step \d/)
  assert.match(out, /A quién llegarían estos ajustes/); assert.match(out, /Agregar un tipo de destinatario/); assert.match(out, /Abrir Cohortes/)
  assert.doesNotMatch(out, /kind settings|Check the audience|Add a target kind|Who it reaches|Save settings|comma/)
  store.navigate('cohorts')
  store.previewCohort({ domain: 'recruiting', prompt: 'show international prospects from website source' })
  const cohorts = screen(store, 'data-cohorts')
  assert.match(cohorts, /Cohortes/); assert.match(cohorts, /El filtro, en palabras claras/); assert.match(cohorts, /Territorio: International/); assert.match(cohorts, /Revisar y publicar/); assert.match(cohorts, /He revisado el filtro/)
  assert.doesNotMatch(cohorts, /Describe a cohort|Preview cohort|Publish cohort|The filter, in plain words|Sample rows/)
})
