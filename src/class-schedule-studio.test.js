import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CLASS_INSTRUCTIONAL_ROLES,
  CLASS_SCHEDULE_VIEWS,
  FACULTY_APPOINTMENT_TYPES,
  FACULTY_EMPLOYMENT_STATUSES,
  buildClassScheduleView,
  renderClassScheduleStudio,
} from './class-schedule-studio.js'

test('class schedules distinguish a section role from faculty appointment and tenure status', () => {
  assert.ok(CLASS_INSTRUCTIONAL_ROLES.includes('substitute_instructor'))
  assert.ok(FACULTY_APPOINTMENT_TYPES.includes('full_professor'))
  assert.ok(FACULTY_APPOINTMENT_TYPES.includes('graduate_teaching_assistant'))
  assert.ok(FACULTY_EMPLOYMENT_STATUSES.includes('tenured'))
  assert.deepEqual(CLASS_SCHEDULE_VIEWS.map((view) => view.id), ['sections', 'staffing', 'roster'])
})

test('class schedule stages substitute coverage without treating it as an employment change', () => {
  const view = buildClassScheduleView({ state: { selectedSectionId: 'ENGR-340-01', coverageStagedIds: ['ENGR-340-01'] }, user: { roles: ['registrar'] } })
  assert.equal(view.stagedCoverage, true)
  assert.equal(view.team.at(-1).role, 'substitute_instructor')
  assert.match(renderClassScheduleStudio({ state: { view: 'staffing', selectedSectionId: 'ENGR-340-01' }, user: { roles: ['registrar'] }, escapeHtml: String }), /never changes a faculty member’s employment record/)
})

test('students do not receive peer roster names while authorized staff do', () => {
  const state = { view: 'roster' }
  const student = renderClassScheduleStudio({ state, user: { roles: ['student'] }, escapeHtml: String })
  const staff = renderClassScheduleStudio({ state, user: { roles: ['educator'] }, escapeHtml: String })
  assert.match(student, /Peer names and detailed rosters are visible only/)
  assert.doesNotMatch(student, /Ava Chen/)
  assert.match(staff, /Ava Chen/)
})
