import test from 'node:test'
import assert from 'node:assert/strict'
import { REGISTRATION_CALENDAR_ENV, REGISTRATION_CALENDAR_PROMPTS as P, REGISTRATION_CALENDAR_SHAPE, registrationCalendarSetupAdapter as adapter } from './registration-calendar-adapter.js'

test('the registration calendar is not configured until the owning office is named and confirms the dates', () => {
  assert.equal(adapter.install({}).errors.length, 2)
  assert.equal(adapter.getPrompts({ answers: {} }).length, 2)
  assert.equal(adapter.install({ answers: { [P.owner]: 'registrar' } }).errors.length, 1)
  assert.equal(adapter.validate({ moduleConfig: { 'registration-calendar': { owner: 'registrar', confirmed: 'true' } } }).length, 1)
})

test('it records where the dates come from and how the source is changed, holding no secret', () => {
  const answers = { [P.owner]: 'registrar', [P.confirmed]: 'confirmed' }
  assert.deepEqual(adapter.getPrompts({ answers }), [])
  const { resources } = adapter.install({ answers })
  assert.deepEqual(resources.envKeys, [REGISTRATION_CALENDAR_ENV.calendar])
  assert.deepEqual(resources.credentialReferences, {})
  assert.equal(resources.owner, 'registrar')
  assert.match(resources.instructions, /registrar edits the setting/)
  assert.match(resources.instructions, /restarts the platform/)
  assert.match(resources.instructions, /nothing is rotated/)
  assert.doesNotThrow(() => JSON.parse(REGISTRATION_CALENDAR_SHAPE))
})

test('detection reports presence only and never the text', () => {
  const found = adapter.detect({ env: { REGISTRATION_CALENDAR_JSON: '{"terms":[]}' } })
  assert.deepEqual(found.detections, { registrationCalendarPresent: true })
  assert.doesNotMatch(JSON.stringify(found), /terms/)
  assert.equal(adapter.detect({ env: {} }).detections.registrationCalendarPresent, false)
})
