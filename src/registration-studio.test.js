import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRegistrationMatchBrief, normalizeRegistrationStudioState, REGISTRATION_STUDIO_VIEWS, renderRegistrationStudio } from './registration-studio.js'

test('registration studio separates guided, flexible, and operational decisions', () => {
  assert.deepEqual(REGISTRATION_STUDIO_VIEWS.map((view) => view.id), ['explore', 'guided', 'flexible', 'operations'])
  assert.equal(normalizeRegistrationStudioState({ registrationStudioView: 'flexible', primaryPlanId: 'plan-b' }).primaryPlanId, 'plan-b')
})

test('exploration refuses personal failure predictions and teacher popularity ranking', () => {
  const html = renderRegistrationStudio({ scheduleOptions: [], preferences: {}, escapeHtml: String })
  assert.match(html, /No fit score\. No failure prediction\./)
  assert.match(html, /not a popularity contest/)
})

test('flexible registration never presents an invalid plan as selectable', () => {
  const html = renderRegistrationStudio({
    preferences: { registrationStudioView: 'flexible' },
    scheduleOptions: [{ id: 'plan-a', label: 'Schedule A', status: 'Failed validation', fit: 'Best fit', risk: 'Fails rules', classes: ['BIO-220'], restrictionOutcome: 'Blocked', passed: false }],
    escapeHtml: String,
  })
  assert.match(html, /disabled/)
  assert.match(html, /Rules re-check on every edit/)
})

test('matching uses approved academic context and names its guardrails', () => {
  const match = buildRegistrationMatchBrief({
    consent: true,
    user: { academicProfile: { program: 'Engineering', completedCourses: ['MATH-120'] }, schedulePreferences: { preferredModalities: ['Hybrid'] } },
    options: [{ id: 'plan-b', label: 'Schedule B', passed: true, preferenceStrength: 'Fits stated preference', restrictionOutcome: 'Valid' }],
  })
  assert.equal(match.candidates.length, 1)
  assert.match(match.exclusions.join(' '), /protected traits/)
  assert.match(match.exclusions.join(' '), /pass or fail/)
})

test('students can switch a schedule to calendar view while roster access stays role-scoped', () => {
  const calendar = renderRegistrationStudio({
    preferences: { registrationStudioView: 'flexible', registrationScheduleDisplay: 'calendar' },
    scheduleOptions: [{ id: 'plan-a', label: 'Schedule A', status: 'Ready', fit: 'Fit', risk: 'Low', classes: ['BIO-220 Mon/Wed 11:00 AM'], restrictionOutcome: 'Valid', passed: true }],
    escapeHtml: String,
  })
  assert.match(calendar, /weekly schedule/)
  assert.doesNotMatch(calendar, /Assigned-student access/)
})
