import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost } from '@highered/ui-kernel'
import { admissionsModule } from './index.js'
import { renderApplications } from './views.js'

// Step 8.9.17: the count and grade scale are explained, a suggestion shows what it used and did not see, and a request for missing
// items is drafted for the officer to edit and is sent only by the officer's own button.
const stateWith = (language, edit = (apps) => apps) => {
  const base = createHost({ modules: [admissionsModule], preferences: { language, locale: language, textSize: 1, dir: 'ltr' } }).getState()
  return { ...base, selectedApplicationId: 'app-priya', applications: edit(base.applications.map((app) => structuredClone(app))) }
}
const missingTranscript = (apps) => { const priya = apps.find((app) => app.id === 'app-priya'); priya.file = { ...priya.file, transcript: false, recommendation: false }; return apps }

test('the count says what it counts and the grade average shows its scale', () => {
  const html = toHtml(renderApplications(stateWith('en-US')))
  assert.match(html, /2 applications ready to decide/)
  assert.match(html, /5 applications in total/)
  assert.match(html, /Grade average 3\.9 on a 4\.0 scale/)
  // The rule sentences come from the lifecycle records and stay English until that package is translated.
  assert.doesNotMatch(toHtml(renderApplications(stateWith('es-US'))).replace(/<li data-rule>[\s\S]*?<\/li>/g, ''), /Grade average|Ready to decide/)
})

test('a suggestion lists the evidence it used and what it did not see, and records nothing', () => {
  const full = toHtml(renderApplications(stateWith('en-US')))
  assert.match(full, /Evidence used: Transcript, Personal essay, and Recommendation letter\./)
  assert.match(full, /Not available to the assistant: nothing in the file items is missing\./)
  assert.match(full, /Nothing is recorded until you choose a button below\./)
  const gap = toHtml(renderApplications(stateWith('en-US', missingTranscript)))
  assert.match(gap, /Evidence used: Personal essay\./)
  assert.match(gap, /Not available to the assistant: Transcript and Recommendation letter\./)
  assert.match(gap, /data-suggestion="request-info"/)
})

test('a missing-information request is drafted for editing, in the officer\'s language, and is sent only by the officer\'s own button', () => {
  const en = toHtml(renderApplications(stateWith('en-US', missingTranscript)))
  assert.match(en, /<textarea[^>]*name="reason"[^>]*>Please send your Transcript and Recommendation letter so we can finish reviewing your application\.<\/textarea>/)
  assert.match(en, /nothing is sent until you choose Ask for more information/)
  assert.match(en, /<form data-form="application-decision"/)
  assert.equal((en.match(/type="submit"/g) || []).length, 4, 'the form still sends only through its own buttons')
  const es = toHtml(renderApplications(stateWith('es-US', missingTranscript)))
  assert.match(es, /Envía tu Expediente académico y Carta de recomendación para que podamos terminar de revisar tu solicitud\./)
  assert.match(es, /no se envía nada hasta que elijas Pedir más información/)
  // A complete file has nothing to draft.
  assert.match(toHtml(renderApplications(stateWith('en-US'))), /<textarea[^>]*name="reason"[^>]*><\/textarea>/)
})

test('the request text is escaped and carries no applicant data beyond the item names', () => {
  const html = toHtml(renderApplications(stateWith('en-US', (apps) => { apps.find((app) => app.id === 'app-priya').name = '<img src=x onerror=alert(1)>'; return missingTranscript(apps) })))
  assert.doesNotMatch(html, /<img src=x/)
  assert.doesNotMatch(html.match(/<textarea[\s\S]*?<\/textarea>/)[0], /Priya|<img/)
})

test('selected applicants render a provenance-labelled personalized offer preview', () => {
  const html = toHtml(renderApplications(stateWith('en-US')))
  assert.match(html, /Personalized admissions offer/)
  assert.match(html, /Dietrich School of Arts and Sciences/)
  assert.match(html, /Next steps/)
  assert.match(html, /Sources:/)
  assert.match(html, /Response deadline:/)
})

test('workflow, rubric, ranking and suppressed cohort counts are visible behind the review action', () => {
  const html = toHtml(renderApplications(stateWith('en-US')))
  assert.match(html, /Admissions evaluation/)
  assert.match(html, /Run scheduled admissions workflow/)
  assert.match(html, /Scoring rubric v1/)
  assert.match(html, /gpa: 30 points/)
  assert.doesNotMatch(html, /Applicant ranking by score/)
})

test('received files expose attachment review controls', () => {
  const html = toHtml(renderApplications(stateWith('en-US')))
  assert.match(html, /data-action="open-admissions-attachment"[^>]*data-item="transcript"/)
  assert.match(html, /data-action="open-admissions-attachment"[^>]*data-item="essay"/)
  assert.match(html, /data-action="open-admissions-attachment"[^>]*data-item="recommendation"/)
})
