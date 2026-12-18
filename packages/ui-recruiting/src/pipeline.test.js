import test from 'node:test'
import assert from 'node:assert/strict'
import { wizardDriver } from './wizard-test-kit.js'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { CAMPAIGN_MESSAGES } from './campaign-copy.js'
import { PIPELINE_MESSAGES, BAND_BELOW } from './pipeline-copy.js'
import { audienceOf, pipelineOf } from './data.js'
import { countText } from './pipeline-view.js'
import { enrollmentManagerModule, recruitingModule, talentLeadModule } from './index.js'

// Step 8.22.7: the Pipeline explains its funnel, starts a campaign from an audience and answers questions with the service's figures.
const clock = () => new Date('2026-10-18T14:00:00Z')
const modules = [recruitingModule, enrollmentManagerModule, talentLeadModule]
const demo = (language = 'en-US') => { const store = createHost({ modules, clock, preferences: { language, locale: language } }); store.navigate('pipeline'); return store }
const page = (store) => { const out = renderAppHtml(store.getState(), store.meta); const from = out.indexOf('data-pipeline'); return out.slice(from, out.indexOf('</section>', out.lastIndexOf('data-audience')) + 10) }
const kindOf = (store, id = 'student') => store.getState().targetKinds.find((kind) => kind.id === id)
const ask = (store, text) => { store.ask(text); return store.getState().answer }
// What the screen no longer carries (stage meanings, who is left out, who approves) is asked for (step 8.2.40).
const said = (store, text) => { const a = ask(store, text); return [a.title, ...(a.lines ?? [])].join('\n') }

test('both languages have the same pipeline messages, merged into the campaign catalogue, and every stage has words and a meaning', () => {
  assert.deepEqual(Object.keys(PIPELINE_MESSAGES['es-US']).sort(), Object.keys(PIPELINE_MESSAGES['en-US']).sort())
  for (const language of ['en-US', 'es-US']) for (const id of Object.keys(PIPELINE_MESSAGES[language])) assert.equal(CAMPAIGN_MESSAGES[language][id], PIPELINE_MESSAGES[language][id])
  const store = demo()
  for (const kind of store.getState().targetKinds) for (const stage of pipelineOf(kind).stages) for (const language of ['en-US', 'es-US']) {
    assert.ok(PIPELINE_MESSAGES[language][`stage.${stage.id}`], `${language} stage ${stage.id}`)
    assert.ok(PIPELINE_MESSAGES[language][`stage.${stage.id}.def`], `${language} definition ${stage.id}`)
  }
  for (const key of ['territory', 'excludeTerritory', 'majorAny', 'source', 'track', 'roleFamily']) assert.ok(PIPELINE_MESSAGES['es-US'][`filter.${key}`])
})

test('stage definitions are answered and the funnel total is reconciled with Match the filter', () => {
  const store = demo()
  const out = page(store)
  const student = kindOf(store), audience = audienceOf(student, 'email'), funnel = pipelineOf(student)
  assert.equal(funnel.total, audience.matched - audience.excludedDuplicates)
  assert.doesNotMatch(out, /data-stage-definitions/, 'the meanings are an answer now, not text on the screen')
  const out2 = said(store, 'What does each stage mean?')
  for (const text of ['Asked for information', 'Has visited, replied or attended', 'Has an application on file']) assert.match(out2, new RegExp(text))
  assert.match(out2, new RegExp(`so it is ${funnel.total}: the ${audience.matched} who match the filter, less ${audience.excludedDuplicates} duplicate records`))
  assert.match(out2, /a later stage can be larger than an earlier one/)
  assert.match(out2, /Change since the last period is not shown/)
})

test('professors get their own stage names and meanings', () => {
  const store = demo(); store.selectTarget('professor')
  const out = page(store)
  assert.match(out, /Interview/); assert.match(said(store, 'What does each stage mean?'), /Invited to or has completed an interview/)
  assert.doesNotMatch(out, /Inquiry/)
})

test('counts follow the locale and a count under ten is shown as a band', () => {
  const state = { preferences: { language: 'en-US', locale: 'en-US' } }
  assert.equal(countText(state, 0), '0'); assert.equal(countText(state, 3), 'Fewer than 10'); assert.equal(countText(state, BAND_BELOW), '10')
  assert.equal(countText({ preferences: { language: 'es-US', locale: 'es-US' } }, 7), 'Menos de 10')
  assert.equal(countText({ preferences: { language: 'en-US', locale: 'de-DE' } }, 12345), '12.345')
  const store = demo(); store.selectTarget('medical')
  const out = page(store)
  assert.match(said(store, 'What does each stage mean?'), /A number under 10 is shown as a band/)
})

test('Start a campaign carries the kind and channel into the campaign form', () => {
  const store = demo(); store.selectTarget('international')
  assert.match(page(store), /data-action="start-campaign" data-id="international" data-channel="email"/)
  store.selectTarget('student')
  const result = store.startCampaign('student', 'sms')
  assert.equal(result.ok, true)
  assert.equal(store.getState().route, 'campaigns'); assert.equal(store.getState().activeKindId, 'student')
  assert.deepEqual(store.getState().campaignDraft, { kindId: 'student', channel: 'sms' })
  const out = renderAppHtml(store.getState(), store.meta)
  assert.match(out, /data-campaign-draft="sms"/)
  assert.match(out, /New Student campaign/)
  const wizard = wizardDriver(store, 'campaign:student')
  assert.equal(wizard.step(), 'name')
  wizard.write('name', 'Fall visit')
  assert.equal(wizard.step(), 'channel')
  assert.match(wizard.html(), /data-value="sms" aria-pressed="true"/, 'the channel the pipeline started from is chosen')
  assert.match(wizard.html(), /data-value="email" aria-pressed="false"/)
  assert.equal(store.getState().campaigns.length, 0)
  assert.equal(store.startCampaign('student', 'instagram').ok, false)
  assert.equal(store.startCampaign('nobody', 'sms').ok, false)
  store.selectTarget('international'); assert.equal(store.getState().campaignDraft, null)
})

test('the approver cannot start a campaign', () => {
  const store = demo(); store.setRole('enrollment-manager')
  assert.equal(store.startCampaign('student', 'email').code, 'POLICY_DENIED')
})

test('the audience cards say who approves and why, in words', () => {
  const store = demo()
  const out = page(store)
  assert.match(out, /Approval needed/); assert.match(out, /Recruiter may send/)
  const reach = said(store, 'Who approves a campaign?')
  assert.match(reach, /needs approval from the Enrollment manager: 356 is at or above the limit of 200/)
  assert.match(reach, /The recruiter may send: 161 is below the limit of 200/)
  assert.match(out, /Can be contacted/); assert.match(said(store, 'Who is left out of the audience?'), /356 can be contacted/)
  store.selectTarget('staff')
  assert.match(said(store, 'Who approves a campaign?'), /Every campaign of this kind needs approval from the Talent acquisition lead/)
})

test('plain-language questions about the funnel answer with the service figures, the source and a goal the recruiter confirms', () => {
  const store = demo()
  const student = kindOf(store), funnel = pipelineOf(student)
  const stuck = ask(store, 'Who is stuck between inquiry and applied?')
  assert.match(stuck.title, new RegExp(`${funnel.stages[0].count + funnel.stages[1].count} people for Student`))
  assert.match(stuck.lines.join(' '), new RegExp(`${funnel.stages[0].count} at Inquiry and ${funnel.stages[1].count} at Engaged have not applied. ${funnel.stages[2].count} have applied`))
  assert.match(stuck.lines.join(' '), /Source: the recruiting service, counts as of Oct 18, 2026/)
  assert.match(stuck.lines.join(' '), /You review and confirm it before anything is proposed/)
  assert.equal(stuck.action.route, 'campaigns')
  assert.equal(store.getState().campaigns.length, 0)
  const widen = ask(store, 'What would change if the filter included international?')
  const wider = audienceOf({ ...student, filter: {} }, 'email')
  assert.match(widen.title, /If the Student filter also included International/)
  assert.match(widen.lines.join(' '), new RegExp(`${wider.matched} would match the filter instead of ${audienceOf(student, 'email').matched}, and ${wider.size} could be contacted by Email instead of ${audienceOf(student, 'email').size}`))
  const funnelAnswer = ask(store, 'how many are in the funnel')
  assert.match(funnelAnswer.title, new RegExp(`The Student funnel has ${funnel.total} people`))
  assert.match(funnelAnswer.lines.join(' '), /Inquiry: \d+/)
  store.selectTarget('professor')
  assert.match(ask(store, 'what if the filter included international').lines.join(' '), /does not leave out any territory/)
  assert.match(ask(store, 'who is stuck between inquiry and applied').lines.join(' '), /no inquiry or applied stage/)
})

test('Spanish shows the pipeline and its answers in Spanish', () => {
  const store = demo('es-US')
  const out = page(store)
  assert.match(out, /Embudo/); assert.match(said(store, '¿Qué significa cada etapa?'), /Qué significa cada etapa/); assert.match(said(store, '¿Qué significa cada etapa?'), /Pidió información/)
  assert.match(out, /Audiencia por Correo electrónico/); assert.match(out, /Iniciar Correo electrónico/)
  assert.match(said(store, '¿Quién aprueba una campaña?'), /Territorios excluidos: International/); assert.match(out, /Necesita aprobación/)
  assert.doesNotMatch(out, /Match the filter|Start a|Funnel|Can be contacted|Approval needed/)
  assert.match(ask(store, 'cuántos hay en el embudo').lines.join(' '), /Fuente: el servicio de reclutamiento, cifras al 18 oct 2026/)
  assert.match(ask(store, 'quién está atascado entre consulta y solicitud').lines.join(' '), /sin solicitar|no han solicitado admisión/)
})
