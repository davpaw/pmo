import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULT_FORECAST_THRESHOLDS, buildBacktestReport, createForecastRegistry } from './forecast-registry.js'
import { validateDemandForecast } from './forecasting.js'
import { buildOptimizedSchedules } from './schedule-optimizer.js'
import { CONTRACT_FIXTURES } from './engine-contract-fixtures.js'

const SOURCES = ['historical_enrollment', 'declared_interest', 'waitlist_history']

/** Cases whose predictions are close to actuals, with intervals that cover about four in five of them. */
const goodCases = (count = 20) => Array.from({ length: count }, (_, index) => {
  const actual = 20 + (index % 5) * 4
  const predicted = actual + (index % 2 ? 1 : -1)
  const miss = index % 5 === 4
  return { offeringId: `C-${index}`, termId: '2026-fall', segment: index % 2 ? 'lab' : 'lecture', predicted, low: predicted - 3, high: miss ? predicted + 0 : predicted + 4, actual: miss ? predicted + 9 : actual }
})
const biased = () => goodCases().map((item) => ({ ...item, predicted: item.actual * 2, low: item.actual * 2 - 3, high: item.actual * 2 + 3 }))

let clock
const registry = (options = {}) => {
  clock = Date.parse('2027-01-12T00:00:00Z')
  return createForecastRegistry({ now: () => new Date(clock).toISOString(), ...options })
}
const model = (version, overrides = {}) => ({ modelId: 'enrollment-demand', version, trainingDataVersion: `snapshot-${version}`, featureSources: SOURCES, dataAsOf: '2027-01-10T00:00:00Z', registeredBy: 'Analyst', ...overrides })
const predictions = [{ offeringId: 'ENGR-101', predictedDemand: 34, lowDemand: 27, highDemand: 42 }, { offeringId: 'ENGR-101-LAB', predictedDemand: 18, lowDemand: 14, highDemand: 24 }]
const approved = (reg, version, cases = goodCases()) => {
  assert.deepEqual(reg.registerModel(model(version)).errors, [])
  assert.deepEqual(reg.recordBacktest('enrollment-demand', version, cases).errors, [])
  const result = reg.approveModel('enrollment-demand', version, { approvedBy: 'Registrar Lee', note: 'Reviewed.' })
  assert.deepEqual(result.errors, [])
  return result.model
}

test('a back-test reports error, bias and interval coverage overall and by segment, and judges them against thresholds', () => {
  const { report, errors } = buildBacktestReport(goodCases(), {})
  assert.deepEqual(errors, [])
  assert.equal(report.caseCount, 20)
  assert.deepEqual(report.bySegment.map((item) => item.segment), ['lab', 'lecture'])
  for (const key of ['n', 'mae', 'wape', 'bias', 'coverage', 'calibrationGap']) assert.ok(key in report.overall, key)
  assert.equal(report.overall.coverage, 0.8)
  assert.equal(report.overall.calibrationGap, 0)
  assert.equal(report.passes, true)
  const bad = buildBacktestReport(biased(), {}).report
  assert.equal(bad.passes, false)
  assert.equal(bad.checks.accuracy, false)
  assert.equal(bad.checks.bias, false)
  assert.equal(bad.checks.calibration, false)
})

test('a segment that fails on enough cases is flagged', () => {
  const cases = [...goodCases(), ...Array.from({ length: 6 }, (_, index) => ({ offeringId: `D-${index}`, termId: '2026-fall', segment: 'online', predicted: 10, low: 8, high: 12, actual: 30 }))]
  const { report } = buildBacktestReport(cases, {})
  assert.deepEqual(report.flaggedSegments, ['online'])
  assert.ok(report.bySegment.find((item) => item.segment === 'online').failedChecks.includes('accuracy'))
})

test('back-test input is validated and keeps only aggregate fields', () => {
  assert.ok(buildBacktestReport([], {}).errors.length)
  assert.match(buildBacktestReport([{ offeringId: 'A', predicted: 5, low: 6, high: 9, actual: 5 }], {}).errors[0], /interval must contain/)
  assert.match(buildBacktestReport([{ offeringId: 'A', predicted: 'x', low: 1, high: 2, actual: 1 }], {}).errors[0], /numbers/)
  assert.match(buildBacktestReport(goodCases(), { segmentBy: 'Race' }).errors[0], /prohibited attribute/)
  const reg = registry()
  reg.registerModel(model('1.0.0'))
  reg.recordBacktest('enrollment-demand', '1.0.0', goodCases().map((item) => ({ ...item, studentId: 's-123', email: 'a@b.edu' })))
  assert.ok(!JSON.stringify(reg.snapshot()).match(/s-123|a@b\.edu/))
})

test('a model needs identity, lineage and permitted features to be registered, once', () => {
  const reg = registry()
  assert.ok(reg.registerModel({}).errors.length >= 4)
  assert.match(reg.registerModel(model('1.0.0', { featureSources: ['historical_enrollment', 'Disability'] })).errors[0], /prohibited feature sources/)
  assert.deepEqual(reg.registerModel(model('1.0.0')).errors, [])
  assert.match(reg.registerModel(model('1.0.0')).errors[0], /already registered/)
  assert.match(reg.registerModel(model('1.0.1', { dataAsOf: 'soon' })).errors[0], /dataAsOf/)
})

test('each model version needs a passing back-test and calibration report and a named approver before approval', () => {
  const reg = registry()
  reg.registerModel(model('1.0.0'))
  assert.match(reg.approveModel('enrollment-demand', '1.0.0', { approvedBy: 'Lee' }).errors[0], /back-test and calibration report is required/)
  reg.recordBacktest('enrollment-demand', '1.0.0', biased())
  assert.match(reg.approveModel('enrollment-demand', '1.0.0', { approvedBy: 'Lee' }).errors[0], /does not pass: accuracy, bias, calibration/)
  reg.recordBacktest('enrollment-demand', '1.0.0', goodCases())
  assert.match(reg.approveModel('enrollment-demand', '1.0.0', {}).errors[0], /approvedBy is required/)
  const result = reg.approveModel('enrollment-demand', '1.0.0', { approvedBy: 'Registrar Lee' })
  assert.equal(result.model.status, 'approved')
  assert.equal(result.model.approval.backtestId, 'enrollment-demand@1.0.0#backtest-2')
  assert.match(reg.approveModel('enrollment-demand', '1.0.0', { approvedBy: 'Lee' }).errors[0], /only a registered model/)
  assert.deepEqual(reg.getModel('enrollment-demand', '1.0.0').audit.map((item) => item.type), ['model_registered', 'backtest_recorded', 'backtest_recorded', 'model_approved'])
})

test('an unapproved model cannot supply a forecast to the optimizer', () => {
  const reg = registry()
  reg.registerModel(model('1.0.0'))
  reg.recordBacktest('enrollment-demand', '1.0.0', goodCases())
  const refused = reg.supplyForecast({ modelId: 'enrollment-demand', predictions })
  assert.equal(refused.forecast, null)
  assert.equal(refused.fallback, 'planning_assumptions')
  assert.match(refused.errors[0], /no approved version/)
  reg.rejectModel('enrollment-demand', '1.0.0', { rejectedBy: 'Lee', reason: 'Not needed.' })
  assert.equal(reg.supplyForecast({ modelId: 'enrollment-demand', version: '1.0.0', predictions }).forecast, null)
})

test('the optimizer refuses a forecast that names the registry without an approval', () => {
  const input = { ...structuredClone(CONTRACT_FIXTURES[0].input) }
  const reg = registry()
  approved(reg, '1.0.0')
  const { forecast } = reg.supplyForecast({ modelId: 'enrollment-demand', predictions })
  assert.deepEqual(validateDemandForecast(forecast), [])
  assert.deepEqual(buildOptimizedSchedules({ ...input, demandForecast: forecast }).errors, [])
  for (const registryField of [{ ...forecast.registry, status: 'registered' }, { ...forecast.registry, approvedBy: '' }, {}, null]) {
    const result = buildOptimizedSchedules({ ...input, demandForecast: { ...forecast, registry: registryField } })
    assert.deepEqual(result.scenarios, [])
    assert.ok(result.errors.includes('forecast model is not approved in the registry'))
  }
  assert.deepEqual(buildOptimizedSchedules(input).errors, [])
})

test('an approved model supplies a forecast with its lineage and calibration', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  const { forecast, errors, fallback } = reg.supplyForecast({ modelId: 'enrollment-demand', predictions })
  assert.deepEqual(errors, [])
  assert.equal(fallback, null)
  assert.deepEqual(forecast.model, { id: 'enrollment-demand', version: '1.0.0' })
  assert.equal(forecast.trainingDataVersion, 'snapshot-1.0.0')
  assert.equal(forecast.registry.approvedBy, 'Registrar Lee')
  assert.equal(forecast.registry.calibration.coverage, 0.8)
  assert.ok(forecast.predictions.every((item) => item.confidence === 0.8))
  assert.deepEqual(forecast.featureSources, SOURCES)
})

test('rollback to the prior approved model is one action', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  approved(reg, '2.0.0')
  assert.equal(reg.activeVersion('enrollment-demand'), '2.0.0')
  assert.equal(reg.rollbackTarget('enrollment-demand'), '1.0.0')
  assert.equal(reg.getModel('enrollment-demand', '1.0.0').status, 'superseded')
  assert.equal(reg.supplyForecast({ modelId: 'enrollment-demand', version: '1.0.0', predictions }).forecast, null)
  const result = reg.rollback('enrollment-demand', { by: 'Registrar Lee', reason: 'Forecast overshot in 2027.' })
  assert.deepEqual(result.errors, [])
  assert.equal(result.active.version, '1.0.0')
  assert.equal(result.rolledBack.status, 'rolled_back')
  assert.equal(reg.activeVersion('enrollment-demand'), '1.0.0')
  assert.equal(reg.supplyForecast({ modelId: 'enrollment-demand', predictions }).forecast.model.version, '1.0.0')
  assert.equal(reg.supplyForecast({ modelId: 'enrollment-demand', version: '2.0.0', predictions }).forecast, null)
  assert.match(reg.rollback('enrollment-demand', { by: 'Lee', reason: 'again' }).errors[0], /no prior approved model/)
  assert.match(reg.approveModel('enrollment-demand', '2.0.0', { approvedBy: 'Lee' }).errors[0], /only a registered model/)
})

test('rollback names who and why, and needs a prior version', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  assert.match(reg.rollback('enrollment-demand', { by: 'Lee', reason: 'x' }).errors[0], /no prior approved model/)
  approved(reg, '2.0.0')
  assert.match(reg.rollback('enrollment-demand', {}).errors[0], /by and reason are required/)
  assert.equal(reg.activeVersion('enrollment-demand'), '2.0.0')
})

test('stale data or drift withholds the forecast and falls back to explicit planning assumptions', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  clock = Date.parse('2027-07-01T00:00:00Z')
  const stale = reg.supplyForecast({ modelId: 'enrollment-demand', predictions })
  assert.equal(stale.forecast, null)
  assert.equal(stale.fallback, 'planning_assumptions')
  assert.match(stale.reasons[0], /older than 120 days/)
  clock = Date.parse('2027-01-12T00:00:00Z')

  assert.equal(reg.assessDrift('enrollment-demand', goodCases(6)).drift.status, 'ok')
  assert.equal(reg.assessDrift('enrollment-demand', goodCases(3)).drift.status, 'insufficient_data')
  const drifted = reg.assessDrift('enrollment-demand', biased().slice(0, 8))
  assert.equal(drifted.drift.status, 'drifted')
  const withheld = reg.supplyForecast({ modelId: 'enrollment-demand', predictions })
  assert.equal(withheld.forecast, null)
  assert.deepEqual(withheld.reasons, ['model drift exceeds the threshold'])
  assert.equal(reg.assessDrift('enrollment-demand', goodCases(6)).drift.status, 'ok')
  assert.ok(reg.supplyForecast({ modelId: 'enrollment-demand', predictions }).forecast)
  assert.match(reg.assessDrift('unknown', goodCases(6)).errors[0], /no approved version/)
})

test('an invalid prediction set is reported, not supplied', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  const result = reg.supplyForecast({ modelId: 'enrollment-demand', predictions: [{ offeringId: 'A', predictedDemand: 5, lowDemand: 9, highDemand: 12 }] })
  assert.equal(result.forecast, null)
  assert.match(result.errors[0], /interval must contain/)
  assert.match(reg.supplyForecast({ modelId: 'enrollment-demand', predictions, dataAsOf: 'never' }).errors[0], /dataAsOf/)
})

test('thresholds can be tightened per registry and the defaults are not shared', () => {
  const strict = registry({ thresholds: { maxWape: 0.001 } })
  strict.registerModel(model('1.0.0'))
  assert.equal(strict.recordBacktest('enrollment-demand', '1.0.0', goodCases()).report.passes, false)
  assert.equal(DEFAULT_FORECAST_THRESHOLDS.maxWape, 0.25)
  assert.ok(Object.isFrozen(DEFAULT_FORECAST_THRESHOLDS))
})

test('the snapshot is a copy: changing it does not change the registry', () => {
  const reg = registry()
  approved(reg, '1.0.0')
  const snapshot = reg.snapshot()
  snapshot.models[0].status = 'rejected'
  snapshot.active['enrollment-demand'] = '9'
  assert.equal(reg.getModel('enrollment-demand', '1.0.0').status, 'approved')
  assert.equal(reg.activeVersion('enrollment-demand'), '1.0.0')
})
