import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

import { renderRegistrationDecisionStudios } from '../src/registration-workspace-composition.js'

test('registration composition keeps planning, class context, and seat actions together', () => {
  const html = renderRegistrationDecisionStudios({
    user: {
      roles: ['student'],
      status: {},
      academicProfile: { program: 'Engineering', completedCourses: [] },
      schedulePreferences: {},
    },
    scheduleOptions: [{ id: 'plan-a', label: 'Recommended plan', classes: [], passed: true, fit: 'Good fit', restrictionOutcome: 'Eligible' }],
    courses: [{ code: 'ENGR-101', title: 'Engineering Foundations', subject: 'Engineering', format: 'In person', credits: 3, seats: 8, notes: 'Open to Engineering.', status: 'Open', programEligibility: ['Engineering'] }],
    escapeHtml: (value) => String(value),
  })

  assert.match(html, /Explore with confidence/)
  assert.match(html, /Class schedule workspace/)
  assert.match(html, /Course-to-seat flow/)
})

test('the shell lazy-loads registration decision studios instead of importing them at startup', async () => {
  const source = await readFile(new URL('../src/registration-workspace.js', import.meta.url), 'utf8')
  assert.match(source, /import\('\.\/registration-workspace-composition\.js'\)/)
  assert.doesNotMatch(source, /^import \{ renderRegistrationDecisionStudios \} from '.\/registration-workspace-composition\.js'$/m)
})
