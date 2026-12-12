import { FORECAST_FIELDS, FORECAST_LIMITS, FORECAST_DEFAULT, normaliseForecastSettings } from './forecast.js'

/**
 * Reading a scenario sentence with the model, on the server only (8.16.5, G-023, G-037). The model is reached through a `complete`
 * function the platform server provides; what it gets is the executive's sentence and the three numeric settings, never a record,
 * a name or a count from the college (G-006). Its answer is only a suggestion: it is parsed, kept to the three known controls, and
 * brought to the scenario limits on the server before it leaves. The executive confirms it on the screen; nothing here saves or
 * changes anything. Each use goes to `audit` with the outcome and the controls named, never the sentence.
 */
export const SENTENCE_ACTION = 'enrollment.forecast_sentence'
export const SENTENCE_LIMIT = 280
export const SENTENCE_ROLES = ['executive']
export const SENTENCE_INSTRUCTIONS = `Read one sentence about an enrollment forecast scenario. Reply with JSON only, whole numbers, naming only the controls the sentence changes: {"aidPct":number,"outreach":number,"sections":number}. aidPct is the aid discount percent (${FORECAST_LIMITS.aidPct.min} to ${FORECAST_LIMITS.aidPct.max}), outreach is the level 0 none, 1 standard, 2 enhanced, 3 maximum, sections is the number of extra sections (${FORECAST_LIMITS.sections.min} to ${FORECAST_LIMITS.sections.max}). Use the current settings you are given to read relative words such as "one more". If the sentence names none of the controls, reply {}. Never answer anything else.`

const failure = (code, message) => ({ found: false, code, message })
const MESSAGES = {
  SENTENCE_INVALID: 'Write one short sentence about the aid discount, outreach or extra sections.',
  ASSISTANT_OFFLINE: 'The model is not available right now. Use the sliders, or the plain-rule reading.',
  MODEL_REFUSED: 'The model could not read that sentence. Use the sliders, or the plain-rule reading.',
  MODEL_UNREADABLE: 'The model answer could not be used. Use the sliders, or the plain-rule reading.',
  NO_CONTROL: 'That sentence does not name the aid discount, outreach or extra sections.',
}

export const createForecastSentenceReader = ({ complete, audit = () => {}, now = () => new Date().toISOString() } = {}) => ({
  roles: SENTENCE_ROLES,
  run: async (call = {}) => {
    const actorId = typeof call.actor?.id === 'string' && call.actor.id.trim() ? call.actor.id : null
    const record = (outcome, extra = {}) => { try { audit({ action: SENTENCE_ACTION, actorId, at: now(), outcome, ...extra }) } catch { /* an audit failure never carries the sentence */ } }
    if (!actorId) return failure('ACTOR_REQUIRED', 'Sign in to read a scenario sentence.')
    const query = call.query ?? {}
    const sentence = typeof query.sentence === 'string' ? query.sentence.trim() : ''
    if (!sentence || sentence.length > SENTENCE_LIMIT) { record('refused', { code: 'SENTENCE_INVALID' }); return failure('SENTENCE_INVALID', MESSAGES.SENTENCE_INVALID) }
    if (typeof complete !== 'function') { record('refused', { code: 'ASSISTANT_OFFLINE' }); return failure('ASSISTANT_OFFLINE', MESSAGES.ASSISTANT_OFFLINE) }
    const { settings: current } = normaliseForecastSettings(query)
    let reply
    try { reply = await complete({ instructions: SENTENCE_INSTRUCTIONS, sentence, current }) } catch (error) {
      const code = error?.code === 'ASSISTANT_OFFLINE' ? 'ASSISTANT_OFFLINE' : 'MODEL_REFUSED'
      record('refused', { code }); return failure(code, MESSAGES[code])
    }
    if (!reply || typeof reply !== 'object' || Array.isArray(reply)) { record('unreadable'); return failure('MODEL_UNREADABLE', MESSAGES.MODEL_UNREADABLE) }
    const keys = Object.keys(reply)
    const named = FORECAST_FIELDS.filter((field) => reply[field] !== undefined)
    if (keys.some((key) => !FORECAST_FIELDS.includes(key)) || named.some((field) => typeof reply[field] !== 'number' || !Number.isFinite(reply[field]))) { record('unreadable'); return failure('MODEL_UNREADABLE', MESSAGES.MODEL_UNREADABLE) }
    if (!named.length) { record('no-control'); return failure('NO_CONTROL', MESSAGES.NO_CONTROL) }
    const { settings, clamped } = normaliseForecastSettings({ ...current, ...Object.fromEntries(named.map((field) => [field, reply[field]])) })
    const changes = named.filter((field) => settings[field] !== current[field])
    record('suggested', { controls: named, clamped })
    return { found: true, basis: 'model-suggestion', settings, current, changes, clamped: clamped.filter((field) => named.includes(field)), limits: FORECAST_LIMITS, defaults: FORECAST_DEFAULT }
  },
})
