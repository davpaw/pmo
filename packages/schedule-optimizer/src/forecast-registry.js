/**
 * Demand-forecast model registry: versioned models with a back-test and calibration report, a human approval
 * gate, drift and freshness checks, and one-step rollback. Only an approved, current model can supply a forecast
 * to the optimizer; otherwise the caller gets explicit planning assumptions, never a silent substitute.
 *
 * The registry holds aggregate numbers only. Back-test cases are reduced to offering, term, segment and counts,
 * so no student-level data is kept, and protected traits are rejected as features and as segment dimensions.
 * State is in memory; the owner of persistence wraps `snapshot()`.
 */
import { PROHIBITED_FORECAST_FEATURES, validateDemandForecast } from './forecasting.js'

export const DEFAULT_FORECAST_THRESHOLDS = Object.freeze({
  nominalCoverage: 0.8,
  minCases: 10,
  minSegmentCases: 5,
  maxCoverageGap: 0.1,
  maxWape: 0.25,
  maxAbsBias: 0.1,
  maxAgeDays: 120,
  drift: Object.freeze({ minCases: 5, maxCoverageGap: 0.2, maxAbsBias: 0.15 }),
})

const text = (value) => String(value ?? '').trim()
const finite = (value) => value !== null && value !== '' && Number.isFinite(Number(value))
const round = (value) => Number(value.toFixed(4))
const clone = (value) => JSON.parse(JSON.stringify(value))
const isDate = (value) => text(value) !== '' && !Number.isNaN(Date.parse(value))
const sum = (values) => values.reduce((total, value) => total + value, 0)
const within = (value, limit) => value !== null && Math.abs(value) <= limit
const keyOf = (modelId, version) => `${modelId}@${version}`

/** Error, bias and interval-coverage metrics for a set of cases. A ratio over zero actual demand is null, which fails every check. */
export const summarizeForecastCases = (cases, nominalCoverage) => {
  const n = cases.length
  if (!n) return { n: 0, mae: null, wape: null, bias: null, coverage: null, calibrationGap: null }
  const actual = sum(cases.map((item) => item.actual))
  const absolute = sum(cases.map((item) => Math.abs(item.predicted - item.actual)))
  const signed = sum(cases.map((item) => item.predicted - item.actual))
  const coverage = cases.filter((item) => item.low <= item.actual && item.actual <= item.high).length / n
  return {
    n,
    mae: round(absolute / n),
    wape: actual ? round(absolute / actual) : (absolute ? null : 0),
    bias: actual ? round(signed / actual) : (signed ? null : 0),
    coverage: round(coverage),
    calibrationGap: round(Math.abs(coverage - nominalCoverage)),
  }
}

/** Keep only the aggregate fields of each case, and reject cases that cannot be scored. */
const normalizeCases = (cases) => {
  const errors = []
  if (!Array.isArray(cases) || !cases.length) return { cases: [], errors: ['back-test cases are required'] }
  const kept = cases.map((item, index) => {
    const row = { offeringId: text(item?.offeringId), termId: text(item?.termId), segment: text(item?.segment) || 'all', predicted: Number(item?.predicted), low: Number(item?.low), high: Number(item?.high), actual: Number(item?.actual) }
    const label = `case ${index + 1}`
    if (!row.offeringId) errors.push(`${label}: offeringId is required`)
    if (![item?.predicted, item?.low, item?.high, item?.actual].every(finite) || row.actual < 0 || row.low < 0) errors.push(`${label}: predicted, low, high and actual must be numbers of zero or more`)
    else if (row.low > row.predicted || row.predicted > row.high) errors.push(`${label}: the interval must contain the prediction`)
    return row
  })
  return { cases: kept, errors }
}

/** Back-test report from scored cases, by segment, with pass/fail checks against the thresholds. */
export const buildBacktestReport = (cases, { thresholds = DEFAULT_FORECAST_THRESHOLDS, segmentBy = 'course_type' } = {}) => {
  const normalized = normalizeCases(cases)
  const errors = [...normalized.errors]
  if (PROHIBITED_FORECAST_FEATURES.includes(text(segmentBy).toLowerCase())) errors.push(`segmentBy uses a prohibited attribute: ${segmentBy}`)
  if (errors.length) return { report: null, errors }
  const nominal = thresholds.nominalCoverage
  const verdict = (metrics, minimum) => ({
    sample: metrics.n >= minimum,
    accuracy: within(metrics.wape, thresholds.maxWape),
    bias: within(metrics.bias, thresholds.maxAbsBias),
    calibration: metrics.calibrationGap !== null && metrics.calibrationGap <= thresholds.maxCoverageGap,
  })
  const overall = summarizeForecastCases(normalized.cases, nominal)
  const checks = verdict(overall, thresholds.minCases)
  const names = [...new Set(normalized.cases.map((item) => item.segment))].sort()
  const bySegment = names.map((segment) => {
    const metrics = summarizeForecastCases(normalized.cases.filter((item) => item.segment === segment), nominal)
    const failed = Object.entries(verdict(metrics, thresholds.minSegmentCases)).filter(([name, ok]) => name !== 'sample' && !ok).map(([name]) => name)
    return { segment, ...metrics, flagged: metrics.n >= thresholds.minSegmentCases && failed.length > 0, failedChecks: metrics.n >= thresholds.minSegmentCases ? failed : [] }
  })
  return {
    report: {
      segmentBy, nominalCoverage: nominal, thresholds: clone(thresholds), caseCount: normalized.cases.length,
      overall, bySegment, flaggedSegments: bySegment.filter((item) => item.flagged).map((item) => item.segment),
      checks, passes: Object.values(checks).every(Boolean),
    },
    errors: [],
  }
}

export const createForecastRegistry = ({ thresholds = {}, now = () => new Date().toISOString() } = {}) => {
  const limits = { ...DEFAULT_FORECAST_THRESHOLDS, ...thresholds, drift: { ...DEFAULT_FORECAST_THRESHOLDS.drift, ...thresholds.drift } }
  const models = new Map()
  const history = new Map()

  const audit = (model, type, actor, detail) => model.audit.push({ type, at: now(), actor: text(actor) || null, detail })
  const activeOf = (modelId) => (history.get(modelId) ?? []).at(-1) ?? null
  const view = (model) => clone({ ...model, backtest: model.backtests.at(-1) ?? null })
  const lookup = (modelId, version) => models.get(keyOf(modelId, version))

  const registerModel = (record = {}) => {
    const errors = []
    for (const field of ['modelId', 'version', 'trainingDataVersion']) if (!text(record[field])) errors.push(`${field} is required`)
    if (!isDate(record.dataAsOf)) errors.push('dataAsOf must be a date')
    const sources = [...new Set((Array.isArray(record.featureSources) ? record.featureSources : []).map(text).filter(Boolean))]
    if (!sources.length) errors.push('featureSources are required')
    const prohibited = sources.filter((source) => PROHIBITED_FORECAST_FEATURES.includes(source.toLowerCase()))
    if (prohibited.length) errors.push(`model uses prohibited feature sources: ${prohibited.join(', ')}`)
    if (!errors.length && models.has(keyOf(record.modelId, record.version))) errors.push(`${keyOf(record.modelId, record.version)} is already registered`)
    if (errors.length) return { model: null, errors }
    const model = {
      key: keyOf(text(record.modelId), text(record.version)), modelId: text(record.modelId), version: text(record.version),
      trainingDataVersion: text(record.trainingDataVersion), featureSources: sources, dataAsOf: new Date(record.dataAsOf).toISOString(),
      description: text(record.description), status: 'registered', registeredAt: now(), approval: null, drift: null, backtests: [], audit: [],
    }
    audit(model, 'model_registered', record.registeredBy, `Registered ${model.key}.`)
    models.set(model.key, model)
    return { model: view(model), errors: [] }
  }

  const recordBacktest = (modelId, version, cases, options = {}) => {
    const model = lookup(modelId, version)
    if (!model) return { report: null, errors: [`${keyOf(modelId, version)} is not registered`] }
    const built = buildBacktestReport(cases, { thresholds: limits, ...options })
    if (built.errors.length) return { report: null, errors: built.errors }
    const report = { id: `${model.key}#backtest-${model.backtests.length + 1}`, modelKey: model.key, generatedAt: now(), ...built.report }
    model.backtests.push(report)
    audit(model, 'backtest_recorded', null, `${report.id}: ${report.passes ? 'passes' : 'fails'} (WAPE ${report.overall.wape}, coverage ${report.overall.coverage}).`)
    return { report: clone(report), errors: [] }
  }

  const approveModel = (modelId, version, { approvedBy, note = '' } = {}) => {
    const model = lookup(modelId, version)
    if (!model) return { model: null, errors: [`${keyOf(modelId, version)} is not registered`] }
    const errors = []
    if (model.status !== 'registered') errors.push(`only a registered model can be approved; ${model.key} is ${model.status}`)
    if (!text(approvedBy)) errors.push('approvedBy is required')
    const report = model.backtests.at(-1)
    if (!report) errors.push('a back-test and calibration report is required before approval')
    else if (!report.passes) errors.push(`the latest back-test does not pass: ${Object.entries(report.checks).filter(([, ok]) => !ok).map(([name]) => name).join(', ')}`)
    if (errors.length) return { model: null, errors }
    const previous = activeOf(model.modelId)
    if (previous) { const prior = lookup(model.modelId, previous); prior.status = 'superseded'; audit(prior, 'model_superseded', approvedBy, `Superseded by ${model.key}.`) }
    model.status = 'approved'
    model.approval = { approvedBy: text(approvedBy), approvedAt: now(), note: text(note), backtestId: report.id }
    history.set(model.modelId, [...(history.get(model.modelId) ?? []), model.version])
    audit(model, 'model_approved', approvedBy, text(note) || `Approved with ${report.id}.`)
    return { model: view(model), errors: [] }
  }

  const rejectModel = (modelId, version, { rejectedBy, reason } = {}) => {
    const model = lookup(modelId, version)
    if (!model) return { model: null, errors: [`${keyOf(modelId, version)} is not registered`] }
    if (model.status !== 'registered') return { model: null, errors: [`only a registered model can be rejected; ${model.key} is ${model.status}`] }
    if (!text(rejectedBy) || !text(reason)) return { model: null, errors: ['rejectedBy and reason are required'] }
    model.status = 'rejected'
    audit(model, 'model_rejected', rejectedBy, text(reason))
    return { model: view(model), errors: [] }
  }

  /** One action: the prior approved version becomes active and the current one is marked rolled back. */
  const rollback = (modelId, { by, reason } = {}) => {
    const stack = history.get(modelId) ?? []
    if (stack.length < 2) return { active: null, rolledBack: null, errors: ['there is no prior approved model to roll back to'] }
    if (!text(by) || !text(reason)) return { active: null, rolledBack: null, errors: ['by and reason are required'] }
    const current = lookup(modelId, stack.at(-1))
    const target = lookup(modelId, stack.at(-2))
    current.status = 'rolled_back'
    target.status = 'approved'
    history.set(modelId, stack.slice(0, -1))
    audit(current, 'model_rolled_back', by, text(reason))
    audit(target, 'model_restored', by, `Restored after rolling back ${current.key}.`)
    return { active: view(target), rolledBack: view(current), errors: [] }
  }

  /** Compare recent scored cases for the active model with the drift thresholds. */
  const assessDrift = (modelId, cases) => {
    const version = activeOf(modelId)
    if (!version) return { drift: null, errors: [`${modelId} has no approved version`] }
    const model = lookup(modelId, version)
    const normalized = normalizeCases(cases)
    if (normalized.errors.length) return { drift: null, errors: normalized.errors }
    const metrics = summarizeForecastCases(normalized.cases, limits.nominalCoverage)
    const enough = metrics.n >= limits.drift.minCases
    const checks = { calibration: metrics.calibrationGap !== null && metrics.calibrationGap <= limits.drift.maxCoverageGap, bias: within(metrics.bias, limits.drift.maxAbsBias) }
    const drift = { modelKey: model.key, checkedAt: now(), metrics, checks, status: enough && !Object.values(checks).every(Boolean) ? 'drifted' : (enough ? 'ok' : 'insufficient_data') }
    model.drift = drift
    audit(model, 'drift_assessed', null, `${drift.status} over ${metrics.n} case(s).`)
    return { drift: clone(drift), errors: [] }
  }

  /**
   * The only way to obtain a registry forecast. Returns the `demandForecast` payload for the optimizer when the active
   * model is approved, current and not drifted; otherwise `forecast: null` with `fallback: 'planning_assumptions'`.
   */
  const supplyForecast = ({ modelId, version, predictions, dataAsOf } = {}) => {
    const active = activeOf(modelId)
    if (!active) return { forecast: null, fallback: 'planning_assumptions', reasons: ['no approved model'], errors: [`${text(modelId) || 'model'} has no approved version`] }
    if (version !== undefined && text(version) !== active) {
      const requested = lookup(modelId, version)
      return { forecast: null, fallback: 'planning_assumptions', reasons: ['requested version is not active'], errors: [`${keyOf(modelId, version)} is ${requested ? requested.status : 'not registered'}, not the active approved version`] }
    }
    const model = lookup(modelId, active)
    const asOf = dataAsOf ?? model.dataAsOf
    const reasons = []
    if (!isDate(asOf)) return { forecast: null, fallback: 'planning_assumptions', reasons: ['dataAsOf is not a date'], errors: ['dataAsOf must be a date'] }
    if ((Date.parse(now()) - Date.parse(asOf)) / 86_400_000 > limits.maxAgeDays) reasons.push(`data is older than ${limits.maxAgeDays} days`)
    if (model.drift?.status === 'drifted') reasons.push('model drift exceeds the threshold')
    if (reasons.length) return { forecast: null, fallback: 'planning_assumptions', reasons, errors: [] }
    const report = model.backtests.find((item) => item.id === model.approval.backtestId)
    const forecast = {
      model: { id: model.modelId, version: model.version }, dataAsOf: new Date(asOf).toISOString(), featureSources: [...model.featureSources],
      trainingDataVersion: model.trainingDataVersion,
      predictions: (predictions ?? []).map((item) => ({ ...item, confidence: item.confidence ?? report.overall.coverage })),
      registry: {
        status: 'approved', modelKey: model.key, backtestId: report.id, approvedBy: model.approval.approvedBy, approvedAt: model.approval.approvedAt,
        calibration: { nominalCoverage: report.nominalCoverage, coverage: report.overall.coverage, gap: report.overall.calibrationGap },
      },
    }
    const errors = validateDemandForecast(forecast)
    return errors.length ? { forecast: null, fallback: 'planning_assumptions', reasons: ['forecast payload is invalid'], errors } : { forecast: clone(forecast), fallback: null, reasons: [], errors: [] }
  }

  return Object.freeze({
    thresholds: limits,
    registerModel, recordBacktest, approveModel, rejectModel, rollback, assessDrift, supplyForecast,
    getModel: (modelId, version) => { const model = lookup(modelId, version); return model ? view(model) : null },
    activeVersion: (modelId) => activeOf(modelId),
    rollbackTarget: (modelId) => (history.get(modelId) ?? []).at(-2) ?? null,
    snapshot: () => ({ models: [...models.values()].map(view), active: Object.fromEntries([...history].map(([id, stack]) => [id, stack.at(-1)])) }),
  })
}
