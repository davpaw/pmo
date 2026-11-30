import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APPLICATION_STATUS_OPTIONS,
  APPLICATION_STATUS_VIEWS,
  buildApplicationStatusCohort,
  CORRESPONDENCE_TEMPLATE_FIELDS,
  normalizeApplicationStatusCohortState,
  populateCorrespondenceTemplate,
  renderApplicationStatusCohorts,
} from './application-status-cohorts.js'

test('application status cohorts cover decision and continuation states', () => {
  assert.deepEqual(APPLICATION_STATUS_VIEWS.map((view) => view.id), ['builder', 'editor', 'preview', 'workflow'])
  assert.ok(APPLICATION_STATUS_OPTIONS.some((status) => status.id === 'waitlisted'))
  assert.ok(APPLICATION_STATUS_OPTIONS.some((status) => status.id === 'denied'))
  assert.equal(buildApplicationStatusCohort({ status: 'denied', program: 'business' }).count, 48)
})

test('sign-off and delivery cannot be normalized as ready without a successful simulation', () => {
  const unsafe = normalizeApplicationStatusCohortState({ signedOff: true, handoffPrepared: true })
  assert.equal(unsafe.signedOff, false)
  assert.equal(unsafe.handoffPrepared, false)
  const safe = normalizeApplicationStatusCohortState({ simulated: true, signedOff: true, handoffPrepared: true })
  assert.equal(safe.handoffPrepared, true)
})

test('status correspondence UI marks previews and simulations as non-mutating', () => {
  const html = renderApplicationStatusCohorts({ escapeHtml: String })
  assert.match(html, /Create status cohort/)
  assert.match(html, /Edit correspondence/)
  assert.match(html, /simulate it, then sign off/)
})

test('approved correspondence placeholders populate a synthetic preview without resolving unknown fields', () => {
  const preview = populateCorrespondenceTemplate('Hello {{first_name}} · {{unknown_field}}', { first_name: 'Avery' })
  assert.equal(preview, 'Hello Avery · {{unknown_field}}')
  const state = normalizeApplicationStatusCohortState({ templateSubject: 'Decision {{application_status}}', templateBody: 'Hello {{first_name}}', editorTarget: 'subject' })
  assert.equal(state.editorTarget, 'subject')
  assert.match(state.templateSubject, /{{application_status}}/)
})

test('status correspondence carries no gendered language and no fabricated pronoun field', () => {
  const gendered = /\b(he|him|his|she|her|hers|himself|herself)\b/i
  // Every canned decision message, next step, and workflow label must read the same for any person.
  for (const status of APPLICATION_STATUS_OPTIONS) {
    for (const text of [status.label, status.workflow, status.message, status.next]) {
      assert.equal(gendered.test(text), false, `gendered language in status "${status.id}": ${text}`)
    }
  }
  // The populated sample document, across every cohort view, names the person only by their chosen first name.
  for (const status of APPLICATION_STATUS_OPTIONS) {
    const cohort = buildApplicationStatusCohort({ status: status.id })
    const subject = populateCorrespondenceTemplate(cohort.templateSubject, cohort.fieldValues)
    const body = populateCorrespondenceTemplate(cohort.templateBody, cohort.fieldValues)
    assert.equal(gendered.test(subject), false, `gendered subject for "${status.id}": ${subject}`)
    assert.equal(gendered.test(body), false, `gendered body for "${status.id}": ${body}`)
  }
  for (const view of APPLICATION_STATUS_VIEWS) {
    const store = new Map([['highered-application-status-cohorts-v1', JSON.stringify({ view: view.id, simulated: true, signedOff: true, handoffPrepared: true })]])
    globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
    try {
      const html = renderApplicationStatusCohorts({ escapeHtml: String })
      assert.equal(gendered.test(html.replace(/<[^>]+>/g, ' ')), false, `gendered language in the ${view.id} view`)
    } finally {
      delete globalThis.localStorage
    }
  }
  // The only person-name placeholder is the chosen first name; there is no gendered-pronoun field to fabricate.
  const keys = CORRESPONDENCE_TEMPLATE_FIELDS.map((field) => field.key)
  assert.ok(keys.includes('first_name'))
  assert.equal(keys.some((key) => /pronoun|gender|he_him|she_her|salutation|honorific|title/.test(key)), false)
})

