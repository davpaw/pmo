import test from 'node:test'
import assert from 'node:assert/strict'
import { ADJUSTABLE_FIELDS, MAX_STEP_CHANGES, adjustSteps } from './index.js'

const UNIT = 'highered.schedule-optimizer.planning-input'
const steps = () => [{ workUnitId: UNIT, summary: 'Open sections', payload: { sectionsToOpen: 3, seatsPerSection: 30, note: 'keep' } }]

test('an allowed field changes on a copy and the original is untouched', () => {
  const original = steps()
  const got = adjustSteps(original, [{ stepIndex: 0, field: 'sectionsToOpen', value: 2 }], { actorId: 'registrar-1' })
  assert.equal(got.ok, true)
  assert.deepEqual(got.steps[0].payload, { sectionsToOpen: 2, seatsPerSection: 30, note: 'keep' })
  assert.match(got.steps[0].summary, /adjusted by registrar-1/)
  assert.equal(original[0].payload.sectionsToOpen, 3)
})

test('numbers typed into a form arrive as text and are accepted when they are whole numbers in range', () => {
  assert.equal(adjustSteps(steps(), [{ stepIndex: '0', field: 'seatsPerSection', value: '45' }]).steps[0].payload.seatsPerSection, 45)
  for (const value of ['', ' ', '4.5', '1e2', '0x4', 'ten', null, undefined, true, [4], {}, NaN, Infinity, 11, -1]) {
    assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field: 'sectionsToOpen', value }]).code, 'INVALID_CHANGE', String(value))
  }
  assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field: 'sectionsToOpen', value: 0 }]).ok, true)
  assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field: 'sectionsToOpen', value: 10 }]).ok, true)
  assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field: 'seatsPerSection', value: 200 }]).ok, true)
  assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field: 'seatsPerSection', value: 201 }]).ok, false)
})

test('only listed fields on listed work units change, and names from the prototype chain are not fields', () => {
  for (const field of ['note', 'summary', 'workUnitId', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '', 7, null]) {
    assert.equal(adjustSteps(steps(), [{ stepIndex: 0, field, value: 1 }]).code, 'NOT_ADJUSTABLE', String(field))
  }
  assert.equal(adjustSteps([{ workUnitId: 'constructor', payload: {} }], [{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }]).code, 'NOT_ADJUSTABLE')
  assert.equal(adjustSteps([{ workUnitId: 'highered.other', payload: {} }], [{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }]).code, 'NOT_ADJUSTABLE')
  for (const stepIndex of [1, -1, 1.5, 'x', '9999', null, undefined]) {
    assert.equal(adjustSteps(steps(), [{ stepIndex, field: 'sectionsToOpen', value: 1 }]).code, 'NOT_ADJUSTABLE', String(stepIndex))
  }
  assert.equal(Object.prototype.polluted, undefined)
})

test('nothing is applied when any one change is refused, and the number of changes is capped', () => {
  const got = adjustSteps(steps(), [{ stepIndex: 0, field: 'sectionsToOpen', value: 1 }, { stepIndex: 0, field: 'seatsPerSection', value: 999 }])
  assert.equal(got.ok, false)
  assert.equal(got.steps, undefined)
  for (const changes of [undefined, null, {}, 'x', []]) assert.equal(adjustSteps(steps(), changes).code, 'NO_CHANGES')
  for (const change of [null, 'x', 4, []]) assert.equal(adjustSteps(steps(), [change]).code, 'NOT_ADJUSTABLE')
  const many = Array.from({ length: MAX_STEP_CHANGES + 1 }, () => ({ stepIndex: 0, field: 'sectionsToOpen', value: 1 }))
  assert.equal(adjustSteps(steps(), many).code, 'INVALID_CHANGE')
})

test('the limits are published for the screens and cannot be edited', () => {
  assert.deepEqual(ADJUSTABLE_FIELDS[UNIT].sectionsToOpen, { min: 0, max: 10, label: 'Sections to open' })
  assert.ok(Object.isFrozen(ADJUSTABLE_FIELDS) && Object.isFrozen(ADJUSTABLE_FIELDS[UNIT]) && Object.isFrozen(ADJUSTABLE_FIELDS[UNIT].sectionsToOpen))
})
