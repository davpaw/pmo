/** Auditable ML forecast contracts. Models supply estimates; they never publish schedules. */
export const PROHIBITED_FORECAST_FEATURES = Object.freeze([
  'race', 'ethnicity', 'religion', 'gender_identity', 'sexual_orientation', 'disability', 'citizenship', 'immigration_status',
])

const text = (value) => String(value ?? '').trim()
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : null
const unique = (values = []) => [...new Set((Array.isArray(values) ? values : []).map(text).filter(Boolean))]

export const validateDemandForecast = (forecast = {}) => {
  const errors = []
  if (!text(forecast.model?.id)) errors.push('forecast.model.id is required')
  if (!text(forecast.model?.version)) errors.push('forecast.model.version is required')
  if (!text(forecast.dataAsOf)) errors.push('forecast.dataAsOf is required')
  if (!Array.isArray(forecast.featureSources) || !forecast.featureSources.length) errors.push('forecast.featureSources are required')
  const prohibited = unique(forecast.featureSources).filter((feature) => PROHIBITED_FORECAST_FEATURES.includes(feature.toLowerCase()))
  if (prohibited.length) errors.push(`forecast uses prohibited feature sources: ${prohibited.join(', ')}`)
  if (!Array.isArray(forecast.predictions) || !forecast.predictions.length) errors.push('forecast.predictions are required')
  // A forecast that names the model registry must come from an approved, back-tested model version.
  if (forecast.registry !== undefined && !(forecast.registry?.status === 'approved' && text(forecast.registry.approvedBy) && text(forecast.registry.backtestId))) {
    errors.push('forecast model is not approved in the registry')
  }
  for (const prediction of forecast.predictions || []) {
    const predicted = number(prediction.predictedDemand)
    const low = number(prediction.lowDemand)
    const high = number(prediction.highDemand)
    const confidence = number(prediction.confidence)
    if (!text(prediction.offeringId)) errors.push('forecast prediction.offeringId is required')
    if (predicted === null || predicted < 0) errors.push(`${prediction.offeringId || 'forecast prediction'}: predictedDemand must be zero or greater`)
    if (low === null || high === null || low < 0 || high < low || (predicted !== null && (predicted < low || predicted > high))) {
      errors.push(`${prediction.offeringId || 'forecast prediction'}: demand interval must contain predictedDemand`)
    }
    if (confidence === null || confidence < 0 || confidence > 1) errors.push(`${prediction.offeringId || 'forecast prediction'}: confidence must be between zero and one`)
  }
  return errors
}

export const getDemandEstimate = (offering = {}, forecast = null) => {
  const prediction = forecast?.predictions?.find((item) => item.offeringId === offering.id)
  const expected = number(prediction?.predictedDemand) ?? number(offering.expectedDemand) ?? 0
  const low = number(prediction?.lowDemand) ?? Math.max(0, Math.floor(expected * 0.8))
  const high = number(prediction?.highDemand) ?? Math.ceil(expected * 1.2)
  return {
    expected,
    low,
    high,
    confidence: number(prediction?.confidence) ?? null,
    model: prediction ? { id: forecast.model.id, version: forecast.model.version, dataAsOf: forecast.dataAsOf, featureSources: unique(forecast.featureSources) } : null,
  }
}
