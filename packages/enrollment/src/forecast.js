/**
 * The enrollment forecast the executive tunes (8.16.4): a simple, explainable model from counts, computed here so the screen shows
 * the server's figures. Aid and outreach lift yield, seats cap the result. No student record is read: the inputs are the planning
 * counts below and the three settings. A request outside the limits is brought to them and says which value moved.
 */
export const FORECAST_BASE = Object.freeze({ admits: 3200, yieldPct: 31, seats: 1000, tuition: 14200, aidPct: 38, seatsPerSection: 60 })
export const FORECAST_LIMITS = Object.freeze({ aidPct: { min: 30, max: 50 }, outreach: { min: 0, max: 3 }, sections: { min: 0, max: 6 } })
export const FORECAST_DEFAULT = Object.freeze({ aidPct: 38, outreach: 1, sections: 0 })
export const FORECAST_FIELDS = Object.freeze(['aidPct', 'outreach', 'sections'])
export const SAVED_SCENARIO_LIMIT = 2

const clamp = (value, { min, max }, fallback) => Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : fallback)))

/** The three settings from a query or payload (strings allowed), each inside its limit; `clamped` names any that moved. */
export const normaliseForecastSettings = (input = {}) => {
  const settings = {}, clamped = []
  for (const field of FORECAST_FIELDS) {
    const raw = input[field] === undefined || input[field] === '' ? FORECAST_DEFAULT[field] : Number(input[field])
    settings[field] = clamp(raw, FORECAST_LIMITS[field], FORECAST_DEFAULT[field])
    if (Number.isFinite(raw) && Math.round(raw) !== settings[field]) clamped.push(field)
  }
  return { settings, clamped }
}

export const runForecast = (input = FORECAST_DEFAULT) => {
  const { settings } = normaliseForecastSettings(input)
  const yieldPct = FORECAST_BASE.yieldPct + 0.45 * (settings.aidPct - FORECAST_BASE.aidPct) + 0.9 * (settings.outreach - 1)
  const demand = Math.round(FORECAST_BASE.admits * (yieldPct / 100))
  const seats = FORECAST_BASE.seats + settings.sections * FORECAST_BASE.seatsPerSection
  const spread = 0.07
  const expected = Math.min(demand, seats)
  const netPerStudent = FORECAST_BASE.tuition * (1 - (settings.aidPct / 100) * 0.6)
  const unmet = Math.max(0, demand - seats)
  return {
    settings, demand, seats, expected, unmet,
    low: Math.min(Math.round(demand * (1 - spread)), seats), high: Math.min(Math.round(demand * (1 + spread)), seats),
    yieldPct: Math.round(yieldPct * 10) / 10, utilizationPct: Math.round((expected / seats) * 100),
    netRevenueM: Math.round((expected * netPerStudent) / 1e5) / 10, sectionsNeeded: Math.ceil(unmet / FORECAST_BASE.seatsPerSection),
    aidPoints: Math.round(0.45 * (settings.aidPct - FORECAST_BASE.aidPct) * 10) / 10, outreachPoints: Math.round(0.9 * (settings.outreach - 1) * 10) / 10,
  }
}

/** What the forecast read returns: the run, the current-settings run to compare against, and the basis the figures carry. */
export const forecastAnswer = (query, asOf) => {
  const { settings, clamped } = normaliseForecastSettings(query)
  return { found: true, basis: 'modeled', asOf, base: FORECAST_BASE, limits: FORECAST_LIMITS, scenario: settings, clamped, result: runForecast(settings), current: runForecast(FORECAST_DEFAULT) }
}
