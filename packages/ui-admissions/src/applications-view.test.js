import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHost } from '@highered/ui-kernel'
import { seedApplications, reviewTrace } from '@highered/ui-lifecycle'
import { ADMISSIONS_MESSAGES } from './admissions-copy.js'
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
  assert.doesNotMatch(toHtml(renderApplications(stateWith('es-US'))), /Grade average|Ready to decide/)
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

// Step 8.9.20: each rule is a neutral check and the finding is in its note, so a name never claims what its outcome contradicts.
const marcus = (language, edit = (apps) => apps) => ({ ...stateWith(language, edit), selectedApplicationId: 'app-marcus' })
const rowsOf = (state) => [...toHtml(renderApplications(state)).matchAll(/<li data-rule="(\w+)">(.*?)<\/li>/gs)].map(([, id, body]) => ({ id, text: body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() }))

test('a missing item reads as Needs review with File completeness and names what is missing, in both languages', () => {
  const en = rowsOf(marcus('en-US'))
  assert.match(en.find((row) => row.id === 'file').text, /Needs review\s+File completeness\s+Missing: Recommendation letter$/)
  const es = rowsOf(marcus('es-US'))
  assert.match(es.find((row) => row.id === 'file').text, /Expediente completo\s+Falta: Carta de recomendación$/)
  assert.doesNotMatch(es.map((row) => row.text).join(' '), /File completeness|Grade average|Seats|Missing:/)
})

test('a complete file reads Pass with All 3 items received; grades and seats show their finding and minimum', () => {
  const rows = rowsOf(stateWith('en-US'))
  assert.match(rows.find((row) => row.id === 'file').text, /Pass\s+File completeness\s+All 3 items received$/)
  assert.match(rows.find((row) => row.id === 'grades').text, /Grade average\s+3\.9 \(minimum 3\.0\)$/)
  assert.match(rows.find((row) => row.id === 'seats').text, /Seats\s+\d+ left$/)
  assert.match(rowsOf(stateWith('en-US'))[3].text, /A reviewer cannot decide their own application$/)
})

test('rule names never claim a result, whatever the outcomes, and every rule message has es-US parity', () => {
  const app = seedApplications().find((item) => item.id === 'app-lena')
  const seen = new Set()
  for (const complete of [true, false]) for (const gpaOk of [true, false]) for (const seats of [3, 0]) {
    const candidate = { ...structuredClone(app), gpa: gpaOk ? 3.5 : 2.5, file: complete ? app.file : { ...app.file, recommendation: false } }
    const trace = reviewTrace(candidate, seats)
    assert.deepEqual(trace.map((row) => row.id), ['file', 'grades', 'seats', 'reviewer'])
    for (const row of trace) { assert.ok(['pass', 'needs-review'].includes(row.outcome)); seen.add(row.rule) }
    assert.equal(trace[0].outcome, complete ? 'pass' : 'needs-review')
    assert.equal(trace[1].outcome, gpaOk ? 'pass' : 'needs-review')
    assert.equal(trace[2].outcome, seats ? 'pass' : 'needs-review')
    assert.equal(trace[2].note, seats ? '3 left' : 'None left')
  }
  assert.deepEqual([...seen].sort(), ['A reviewer cannot decide their own application', 'File completeness', 'Grade average', 'Seats'])
  const keys = (language) => Object.keys(ADMISSIONS_MESSAGES[language]).filter((key) => key.startsWith('rule.')).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
  assert.ok(keys('en-US').length >= 8)
})
