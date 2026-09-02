import test from 'node:test'
import assert from 'node:assert/strict'

// Import the actual lifecycle model from workspace
import { STUDENT_LIFECYCLE_STATE_MODEL } from '../../../src/contracts/student-lifecycle.js'

// Import the portal lifecycle function
import { buildPortalLifecycleStatus } from './lifecycle-status.js'
import { buildDormSelectionModel } from './dorm-selection.js'

// Create a mock for the STUDENT_LIFECYCLE_STATE_MODEL that the module needs
// We'll need to check how the module actually uses this

// First, let's test with the actual module structure by examining what it exports
test('buildPortalLifecycleStatus handles empty student object', () => {
  // This test verifies the function can handle minimal input
  const student = {}
  
  const result = buildPortalLifecycleStatus(student)
  
  // Verify the result has the expected structure
  assert.ok(result.hasOwnProperty('workflowType'))
  assert.ok(result.hasOwnProperty('lifecycle'))
  assert.ok(result.hasOwnProperty('stageMeta'))
  assert.ok(result.hasOwnProperty('actionCards'))
  assert.ok(Array.isArray(result.actionCards))
})

test('lifecycle-status module exports buildPortalLifecycleStatus function', () => {
  assert.equal(typeof buildPortalLifecycleStatus, 'function')
})

// Test the application-status module separately
import { buildStudentApplicationStatus, studentPortalApplicationStatus } from './application-status.js'

test('buildStudentApplicationStatus creates proper status object', () => {
  const result = buildStudentApplicationStatus({
    lifecycleStage: 'applicant',
    nextAction: 'Review the admissions checklist',
    missingItems: ['Final transcript', 'Proof of residency'],
    holdCount: 1,
    decision: 'under_review'
  })

  assert.equal(result.title, 'Application status')
  assert.equal(result.lifecycleStage, 'applicant')
  assert.equal(result.nextAction, 'Review the admissions checklist')
  assert.deepEqual(result.missingItems, ['Final transcript', 'Proof of residency'])
  assert.equal(result.holdCount, 1)
  assert.equal(result.decision, 'under_review')
  assert.equal(typeof result.summary, 'string')
  assert.equal(typeof result.readiness, 'object')
})

test('buildStudentApplicationStatus uses default values when not provided', () => {
  const result = buildStudentApplicationStatus({})

  assert.equal(result.lifecycleStage, 'applicant')
  assert.equal(result.nextAction, 'Admissions is reviewing your file and an update will be sent when the next step is ready.')
  assert.deepEqual(result.missingItems, [])
  assert.equal(result.holdCount, 0)
  assert.equal(result.decision, 'under_review')
})

test('studentPortalApplicationStatus is pre-configured instance', () => {
  const status = studentPortalApplicationStatus

  assert.equal(status.title, 'Application status')
  assert.equal(status.lifecycleStage, 'applicant')
  assert.equal(status.nextAction, 'Review the admissions checklist and upload any remaining documents.')
  assert.deepEqual(status.missingItems, ['Final transcript', 'Proof of residency'])
  assert.equal(status.holdCount, 1)
  assert.equal(status.decision, 'under_review')
})

// Test constants that should be available
import {
  STUDENT_MODULE_WIDGET_IDS,
  WIDGET_REGISTRY,
  DEFAULT_WIDGETS,
  THEME_REGISTRY,
  PHASE_LABELS
} from './constants.js'

test('constants are properly exported', () => {
  assert.ok(Array.isArray(WIDGET_REGISTRY))
  assert.ok(WIDGET_REGISTRY.length > 0)
  assert.ok(WIDGET_REGISTRY.some(w => w.id === 'classes'))
  
  assert.ok(Array.isArray(DEFAULT_WIDGETS))
  assert.ok(DEFAULT_WIDGETS.includes('classes'))
  
  assert.ok(Array.isArray(THEME_REGISTRY))
  assert.ok(THEME_REGISTRY.some(t => t.id === 'white'))
  
  assert.ok(STUDENT_MODULE_WIDGET_IDS instanceof Set)
  assert.ok(STUDENT_MODULE_WIDGET_IDS.has('admissions'))
  
  assert.equal(PHASE_LABELS.add_drop, 'Start of semester')
})

// Test utility functions
import {
  toDisplayLabelFromId,
  hashCode,
  escapeHtml,
  formatCurrency,
  toMonthDayNumber,
  normalizeDomain
} from './utils.js'

test('toDisplayLabelFromId converts kebab-case to title case', () => {
  assert.equal(toDisplayLabelFromId('student-id'), 'Student Id')
  assert.equal(toDisplayLabelFromId('financial-aid'), 'Financial Aid')
  assert.equal(toDisplayLabelFromId('academic-records'), 'Academic Records')
  assert.equal(toDisplayLabelFromId(''), '')
})

test('hashCode generates consistent values', () => {
  const hash1 = hashCode('test')
  const hash2 = hashCode('test')
  assert.equal(hash1, hash2)
  
  const hash3 = hashCode('different')
  assert.notEqual(hash1, hash3)
})

test('escapeHtml prevents XSS attacks', () => {
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;')
  assert.equal(escapeHtml('normal text'), 'normal text')
  assert.equal(escapeHtml('a & b'), 'a &amp; b')
  assert.equal(escapeHtml('"quoted"'), '&quot;quoted&quot;')
})

test('formatCurrency formats numbers as USD', () => {
  assert.equal(formatCurrency(100), '$100.00')
  assert.equal(formatCurrency(1234.56), '$1,234.56')
  assert.equal(formatCurrency(0), '$0.00')
  assert.equal(formatCurrency(-50), '-$50.00')
  assert.equal(formatCurrency('invalid'), '$0.00')
  assert.equal(formatCurrency(null), '$0.00')
  assert.equal(formatCurrency(undefined), '$0.00')
})

test('toMonthDayNumber converts date to MMDD format', () => {
  const date1 = new Date(2023, 0, 15) // January 15
  assert.equal(toMonthDayNumber(date1), 115) // 01 (month) + 15 (day) = 115
  
  const date2 = new Date(2023, 11, 25) // December 25
  assert.equal(toMonthDayNumber(date2), 1225) // 12 (month) + 25 (day) = 1225
})

test('normalizeDomain handles various domain formats', () => {
  assert.equal(normalizeDomain('example.com'), 'example.com')
  assert.equal(normalizeDomain('https://example.com'), 'example.com')
  assert.equal(normalizeDomain('http://www.example.com'), 'example.com')
  assert.equal(normalizeDomain('EXAMPLE.COM'), 'example.com')
  assert.equal(normalizeDomain(''), '')
  assert.equal(normalizeDomain('   '), '')
  assert.equal(normalizeDomain('not-a-domain'), '')
})

test('buildDormSelectionModel returns campus-first residence options with rank order', () => {
  const model = buildDormSelectionModel({
    student: { id: 's-100', name: 'Ava Chen' },
    selectedDormId: 'north-hall',
    preferredRanks: ['north-hall', 'oak-terrace'],
  })

  assert.ok(Array.isArray(model.options))
  assert.ok(model.options.length >= 3)
  assert.ok(model.options.some((option) => option.id === 'north-hall'))
  assert.equal(model.campusSummary.location, 'Oakland Campus')
  assert.ok(model.rankChoice.includes('north-hall'))
  assert.ok(model.rankChoice.includes('oak-terrace'))
  assert.ok(model.mapLabel.includes('Campus'))
})

console.log('✅ All Student Portal tests completed')
