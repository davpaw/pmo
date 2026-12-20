const PROHIBITED = ['race', 'ethnicity', 'religion', 'gender_identity', 'sexual_orientation', 'disability', 'citizenship', 'immigration_status']
const num = (value) => (value === null || value === '' || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value))
const text = (value) => String(value ?? '').trim()
/**
 * The demand-forecast contract of schedule-optimizer (forecasting.js validateDemandForecast), kept here so the server takes no new package
 * dependency: a named model and version, a data date, feature sources free of protected characteristics, an approved registry entry when one
 * is named, and predictions whose interval contains the estimate. Returns the reasons it is refused; none means usable.
 */
export const forecastProblems = (forecast = {}) => {
  const errors = []
  if (!text(forecast.model?.id) || !text(forecast.model?.version)) errors.push('forecast.model id and version are required')
  if (!text(forecast.dataAsOf)) errors.push('forecast.dataAsOf is required')
  if (!Array.isArray(forecast.featureSources) || !forecast.featureSources.length) errors.push('forecast.featureSources are required')
  const prohibited = (Array.isArray(forecast.featureSources) ? forecast.featureSources : []).map(text).filter((item) => PROHIBITED.includes(item.toLowerCase()))
  if (prohibited.length) errors.push(`forecast uses prohibited feature sources: ${prohibited.join(', ')}`)
  if (!Array.isArray(forecast.predictions) || !forecast.predictions.length) errors.push('forecast.predictions are required')
  if (forecast.registry !== undefined && !(forecast.registry?.status === 'approved' && text(forecast.registry.approvedBy) && text(forecast.registry.backtestId))) errors.push('forecast model is not approved in the registry')
  for (const item of Array.isArray(forecast.predictions) ? forecast.predictions : []) {
    const predicted = num(item.predictedDemand), low = num(item.lowDemand), high = num(item.highDemand), confidence = num(item.confidence)
    if (!text(item.offeringId)) errors.push('forecast prediction.offeringId is required')
    if (predicted === null || predicted < 0) errors.push(`${item.offeringId || 'forecast prediction'}: predictedDemand must be zero or greater`)
    if (low === null || high === null || low < 0 || high < low || (predicted !== null && (predicted < low || predicted > high))) errors.push(`${item.offeringId || 'forecast prediction'}: demand interval must contain predictedDemand`)
    if (confidence === null || confidence < 0 || confidence > 1) errors.push(`${item.offeringId || 'forecast prediction'}: confidence must be between zero and one`)
  }
  return errors
}

/**
 * Required-course capacity for the registrar (8.23.19): per course, the seats the college published, the students enrolled,
 * the forecast demand when an approved forecast was supplied, and the graduating students who still need the course when the
 * college's degree-requirement read was supplied. Each input is stated as available or not, and a figure that came from an input
 * that was not available is `null`, never zero: a shortage is only ever computed from a forecast, and it is labelled as one.
 *
 *   seats      the published sections' capacity, counted by course for one term
 *   forecast   { model: { id, version }, dataAsOf, featureSources, predictions: [{ offeringId, predictedDemand, lowDemand, highDemand, confidence }] }
 *              where `offeringId` is the course id; it must pass the demand-forecast contract (kept in forecastProblems) (a registered, approved model, no prohibited feature)
 *   needs      { [courseId]: number }, graduating students who still need the course
 *
 * Students are counted, never named. The read is for the registrar's office only; the route enforces the role.
 */
export const CAPACITY_LIMIT = 25
const key = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const ENROLLED = new Set(['registered', 'enrolled'])

export const courseCapacity = ({ sectionRows = [], enrollmentRows = [], term = null, forecast = null, needs = null, limit = CAPACITY_LIMIT } = {}) => {
  const terms = [...new Set(sectionRows.map((row) => String(row.term_code)))].sort()
  const chosen = term ?? terms.at(-1) ?? null
  const sections = sectionRows.filter((row) => String(row.term_code) === chosen)
  const forecastErrors = forecast ? forecastProblems(forecast) : null
  const usable = forecast && !forecastErrors.length ? forecast : null
  const predicted = new Map((usable?.predictions ?? []).map((item) => [key(item.offeringId), item]))
  const byCourse = new Map()
  for (const row of sections) {
    const course = key(row.course_code), capacity = Number(row.capacity)
    const held = byCourse.get(course) ?? { courseId: course, sections: 0, seats: 0, seatsKnown: true }
    held.sections += 1
    if (Number.isFinite(capacity) && capacity > 0) held.seats += capacity; else held.seatsKnown = false
    byCourse.set(course, held)
  }
  const enrolled = new Map()
  for (const row of enrollmentRows) if (String(row.term_code) === chosen && ENROLLED.has(String(row.status).toLowerCase())) enrolled.set(key(row.course_code), (enrolled.get(key(row.course_code)) ?? 0) + 1)
  const rows = [...byCourse.values()].map((item) => {
    const estimate = predicted.get(item.courseId), seats = item.seatsKnown ? item.seats : null, taken = enrolled.get(item.courseId) ?? 0
    const demand = estimate ? Number(estimate.predictedDemand) : null
    const need = needs && Object.hasOwn(needs, item.courseId) ? Number(needs[item.courseId]) : needs ? 0 : null
    return {
      courseId: item.courseId, sections: item.sections, seats, enrolled: taken, available: seats === null ? null : Math.max(0, seats - taken),
      forecastDemand: demand, forecastLow: estimate ? Number(estimate.lowDemand) : null, forecastHigh: estimate ? Number(estimate.highDemand) : null,
      // Surplus (positive) or shortage (negative) of seats against the forecast; null without both a seat count and a forecast.
      gap: seats !== null && demand !== null ? seats - demand : null,
      graduatingNeed: need,
    }
  })
  // Rank what the registrar should look at first: a shortage against the forecast, then a graduating need, then the fewest seats left.
  rows.sort((a, b) => (a.gap ?? Infinity) - (b.gap ?? Infinity) || (b.graduatingNeed ?? -1) - (a.graduatingNeed ?? -1) || (a.available ?? Infinity) - (b.available ?? Infinity) || a.courseId.localeCompare(b.courseId))
  return {
    term: chosen,
    inputs: { seats: sections.length ? 'available' : 'not_available', forecast: usable ? 'available' : forecast ? 'refused' : 'not_available', graduating: needs ? 'available' : 'not_available' },
    forecast: usable ? { model: { id: usable.model.id, version: usable.model.version }, dataAsOf: usable.dataAsOf } : null,
    forecastErrors: forecastErrors?.length ? forecastErrors.slice(0, 5) : [],
    total: rows.length, truncated: rows.length > limit, rows: rows.slice(0, limit),
  }
}
