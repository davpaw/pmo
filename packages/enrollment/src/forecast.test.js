import test from 'node:test'
import assert from 'node:assert/strict'
import { createEnrollmentLifecycleOwner } from './lifecycle.js'
import { FORECAST_DEFAULT, FORECAST_LIMITS, SAVED_SCENARIO_LIMIT, createEnrollmentReadHandlers, forecastAnswer, normaliseForecastSettings, runForecast } from './index.js'

// Step 8.16.4: the server forecast and an executive's own saved scenarios.
const fixtureStore = () => {
  let tables = {}
  return () => ({ tables: () => structuredClone(tables), revision: (value) => JSON.stringify(value).length.toString(16) + JSON.stringify(value).replace(/\W/g, '').slice(0, 30), execute(call, decide) {
    const result = decide({ tables: structuredClone(tables), payload: call.step.payload, subject: call.subject, actor: { id: call.subject }, at: call.at ?? '2026-12-12T10:00:00Z' })
    tables = { ...tables, ...result.tables }
    return result.result
  } })
}
const save = (owner, subject, payload, at) => owner.actionHandlers['highered.enrollment.forecast-scenario']({ subject, step: { payload }, at })
const list = (owner, subject, actor = { id: subject }) => owner.readHandlers['highered.enrollment.saved-scenarios']({ subject, actor })

test('the forecast raises yield with aid and outreach, caps at seats, and states its basis', () => {
  const base = runForecast(FORECAST_DEFAULT)
  assert.equal(base.expected, 992)
  assert.ok(runForecast({ aidPct: 50, outreach: 3, sections: 0 }).demand > base.demand)
  const capped = runForecast({ aidPct: 50, outreach: 3, sections: 0 })
  assert.ok(capped.expected <= capped.seats && capped.unmet > 0 && capped.sectionsNeeded >= 1)
  const answer = forecastAnswer({ aidPct: '35', sections: '1' }, '2026-10-18')
  assert.equal(answer.basis, 'modeled'); assert.equal(answer.asOf, '2026-10-18')
  assert.deepEqual(answer.scenario, { aidPct: 35, outreach: 1, sections: 1 })
  assert.deepEqual(answer.limits, FORECAST_LIMITS)
  assert.equal(answer.current.expected, 992, 'the current-settings run comes with it')
})

test('settings outside the limits are brought to them and named', () => {
  const { settings, clamped } = normaliseForecastSettings({ aidPct: '99', outreach: -4, sections: 'x' })
  assert.deepEqual(settings, { aidPct: 50, outreach: 0, sections: 0 })
  assert.deepEqual(clamped, ['aidPct', 'outreach'])
})

test('the forecast read is the executive\'s and the enrollment roles\', and no student role', () => {
  const unit = createEnrollmentReadHandlers()['highered.enrollment.forecast']
  assert.ok(unit.roles.includes('executive') && unit.roles.includes('enrollment-manager'))
  assert.ok(!unit.roles.includes('student'))
  assert.equal(createEnrollmentReadHandlers()['highered.enrollment.yield-scenario'].roles.includes('executive'), false, 'the executive does not read the yield scenario')
})

test('an executive saves two scenarios of their own, a third is refused, and one can be removed', () => {
  const owner = createEnrollmentLifecycleOwner({ createStore: fixtureStore() })
  save(owner, 'exec-1', { label: 'More aid', settings: { aidPct: 44, outreach: 1, sections: 0 } }, '2026-12-12T10:00:00Z')
  save(owner, 'exec-1', { label: 'One more section', settings: { aidPct: 38, outreach: 1, sections: 1 } }, '2026-12-12T10:05:00Z')
  assert.equal(list(owner, 'exec-1').scenarios.length, SAVED_SCENARIO_LIMIT)
  assert.throws(() => save(owner, 'exec-1', { label: 'Third', settings: { aidPct: 40, outreach: 2, sections: 0 } }, '2026-12-12T10:10:00Z'), { code: 'SCENARIO_LIMIT' })
  const first = list(owner, 'exec-1').scenarios[0]
  assert.deepEqual(first.settings, { aidPct: 44, outreach: 1, sections: 0 })
  assert.equal(first.result.expected, runForecast(first.settings).expected, 'each saved scenario comes with its run, so the screen compares the server\'s figures')
  save(owner, 'exec-1', { remove: first.id }, '2026-12-12T10:15:00Z')
  assert.equal(list(owner, 'exec-1').scenarios.length, 1)
  save(owner, 'exec-1', { label: 'Third', settings: { aidPct: 40, outreach: 2, sections: 0 } }, '2026-12-12T10:20:00Z')
  assert.equal(list(owner, 'exec-1').scenarios.length, 2)
})

test('saved scenarios are owner-only, and a bad one is refused without being stored', () => {
  const owner = createEnrollmentLifecycleOwner({ createStore: fixtureStore() })
  save(owner, 'exec-1', { label: 'Mine', settings: { aidPct: 44, outreach: 1, sections: 0 } }, '2026-12-12T10:00:00Z')
  assert.equal(list(owner, 'exec-2').scenarios.length, 0, 'another executive sees none of them')
  assert.equal(list(owner, 'exec-1', { id: 'exec-2' }).found, false, 'a caller cannot list for another subject')
  for (const bad of [{ label: '', settings: { aidPct: 44, outreach: 1, sections: 0 } }, { label: 'x', settings: { aidPct: 99, outreach: 1, sections: 0 } }, { label: 'x', settings: { aidPct: 44, outreach: 1, sections: 0, studentId: 'p1' } }, { label: 'x' }, { label: 'x', settings: { aidPct: 44.5, outreach: 1, sections: 0 } }]) {
    assert.throws(() => save(owner, 'exec-1', bad, '2026-12-12T10:30:00Z'), { code: 'SCENARIO_INPUT_INVALID' })
  }
  assert.throws(() => save(owner, 'exec-1', { remove: 'scn-nope' }, '2026-12-12T10:31:00Z'), { code: 'SCENARIO_NOT_FOUND' })
  assert.throws(() => save(owner, 'exec-2', { remove: list(owner, 'exec-1').scenarios[0].id }, '2026-12-12T10:32:00Z'), { code: 'SCENARIO_NOT_FOUND' }, 'one executive cannot remove another\'s')
  assert.equal(list(owner, 'exec-1').scenarios.length, 1)
})
