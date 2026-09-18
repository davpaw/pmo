import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APPLICATION_STATUS_OPTIONS,
  APPLICATION_STATUS_VIEWS,
  buildApplicationStatusCohort,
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
