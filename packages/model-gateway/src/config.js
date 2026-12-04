/**
 * Where the models are and how to reach them. Read from the server's
 * environment only; nothing here is meant for a browser bundle, so none of the
 * names carry the VITE_ prefix.
 *
 *   HIGHERED_AI_PRIMARY_*   the default direct connection
 *   HIGHERED_AI_BACKUP_*    a second direct connection, tried when the first fails
 *   HIGHERED_AI_AIROUTER_*  AIRouter, one more option, off unless enabled
 *
 * A direct connection is an OpenAI-compatible HTTP API (BASE_URL, API_KEY and
 * at least one of MODEL for text, SPEECH_MODEL for speech to text, VOICE_MODEL
 * for text to speech). HIGHERED_AI_ORDER says which connections take part and
 * in what order; the default is primary, backup, airouter.
 *
 * A key is held behind a function, so a connection can be logged, serialized or
 * spread without carrying it.
 *
 * Each connection may name the agreement that lets it receive a person's free text (step 3.5.8):
 * <ROLE>_AGREEMENT_REFERENCE (a school-official arrangement, and a business associate agreement where HIPAA
 * applies) and <ROLE>_AGREEMENT_REVIEW (the date, YYYY-MM-DD, by which it must be reviewed again). A connection
 * without a current agreement still serves system text, but the gateway never sends it what a person typed or said.
 */
export const OPERATIONS = Object.freeze(['transcribe', 'speak', 'understand', 'complete', 'relay'])
export const CONNECTION_ROLES = Object.freeze(['primary', 'backup', 'airouter'])
export const DEFAULT_ORDER = Object.freeze(['primary', 'backup', 'airouter'])
export const DEFAULT_TIMEOUT_MS = 15_000
export const DEFAULT_MAX_AUDIO_BYTES = 5 * 1024 * 1024

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** An https URL, or http for a model server on this machine. No credentials, query or fragment. */
export const parseBaseUrl = (value) => {
  let url
  try { url = new URL(String(value).trim()) } catch { return { error: 'is not a URL' } }
  if (url.username || url.password) return { error: 'must not carry a user name or password' }
  if (url.search || url.hash) return { error: 'must not carry a query or fragment' }
  const local = LOCAL_HOSTS.has(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return { error: 'must use https' }
  return { url: `${url.origin}${url.pathname.replace(/\/+$/, '')}` }
}

const positiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const hold = (value) => () => value

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** The agreement a connection records, or null. A review date that is not a date is reported and ignored. */
const readAgreement = (read, prefix, role, issues) => {
  const reference = read(`${prefix}AGREEMENT_REFERENCE`)
  const review = read(`${prefix}AGREEMENT_REVIEW`)
  if (review && !(DATE.test(review) && !Number.isNaN(Date.parse(`${review}T00:00:00Z`)))) issues.push(`${role}: the agreement review date is not a YYYY-MM-DD date, so it is ignored.`)
  if (!reference) {
    if (review) issues.push(`${role}: an agreement review date is set without an agreement reference, so free text is not sent to it.`)
    return null
  }
  return Object.freeze({ reference, reviewBy: review && DATE.test(review) ? review : null })
}

/**
 * Whether a connection may receive a person's free text on a given day: it records an agreement, and the agreement's
 * review date, if set, has not passed.
 */
export const agreementCurrent = (connection, today) => Boolean(connection?.agreement && (!connection.agreement.reviewBy || connection.agreement.reviewBy >= today))

/** What a caller may ask for: a fast, balanced or careful answer. A direct connection maps each to a model by name. */
export const MODEL_TIERS = Object.freeze(['fast', 'balanced', 'careful'])
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/

export const resolveModelConfig = (env = {}) => {
  const issues = []
  const read = (name) => (typeof env[name] === 'string' ? env[name].trim() : '')

  const direct = (role) => {
    const prefix = `HIGHERED_AI_${role.toUpperCase()}_`
    const raw = {
      baseUrl: read(`${prefix}BASE_URL`),
      apiKey: read(`${prefix}API_KEY`),
      model: read(`${prefix}MODEL`),
      speechModel: read(`${prefix}SPEECH_MODEL`),
      voiceModel: read(`${prefix}VOICE_MODEL`),
      voice: read(`${prefix}VOICE`) || 'alloy',
    }
    if (!raw.baseUrl && !raw.apiKey && !raw.model && !raw.speechModel && !raw.voiceModel) return null
    const problems = []
    if (!raw.apiKey) problems.push('needs an API key')
    const parsed = raw.baseUrl ? parseBaseUrl(raw.baseUrl) : { error: 'is missing' }
    if (parsed.error) problems.push(`base URL ${parsed.error}`)
    if (!raw.model && !raw.speechModel && !raw.voiceModel) problems.push('needs a model')
    if (problems.length) {
      issues.push(`${role}: ${problems.join('; ')}, so it is not used.`)
      return null
    }
    // A caller asks for a tier (fast, balanced, careful); a connection may map each to its own model. Names are not secrets.
    const tiers = {}
    for (const tier of MODEL_TIERS) {
      const name = read(`${prefix}MODEL_${tier.toUpperCase()}`)
      if (!name) continue
      if (MODEL_NAME.test(name)) tiers[tier] = name
      else issues.push(`${role}: the ${tier} model name is not a plain model name, so the main model is used for it.`)
    }
    const operations = [
      ...(raw.model ? ['understand', 'complete'] : []),
      ...(raw.speechModel ? ['transcribe'] : []),
      ...(raw.voiceModel ? ['speak'] : []),
    ]
    return Object.freeze({
      role, kind: 'direct', baseUrl: parsed.url, model: raw.model, speechModel: raw.speechModel,
      voiceModel: raw.voiceModel, voice: raw.voice, tiers: Object.freeze(tiers), operations: Object.freeze(operations), secret: hold(raw.apiKey),
      agreement: readAgreement(read, prefix, role, issues),
    })
  }

  const airouter = () => {
    if (read('HIGHERED_AI_AIROUTER_ENABLED') !== 'true') return null
    const parsed = read('HIGHERED_AI_AIROUTER_BASE_URL') ? parseBaseUrl(read('HIGHERED_AI_AIROUTER_BASE_URL')) : { error: 'is missing' }
    const path = read('HIGHERED_AI_AIROUTER_ENDPOINT_PATH') || '/ai/complete'
    const scheme = read('HIGHERED_AI_AIROUTER_AUTH_SCHEME') || 'Bearer'
    const problems = []
    if (parsed.error) problems.push(`base URL ${parsed.error}`)
    if (!/^\/[A-Za-z0-9/_.-]*$/.test(path) || path.includes('..')) problems.push('endpoint path is not a plain path')
    if (!/^[A-Za-z]{1,20}$/.test(scheme)) problems.push('auth scheme is not a word')
    if (problems.length) {
      issues.push(`airouter: ${problems.join('; ')}, so it is not used.`)
      return null
    }
    return Object.freeze({
      role: 'airouter', kind: 'airouter', baseUrl: parsed.url, endpointPath: path, authScheme: scheme,
      model: 'chosen-by-airouter', speechModel: '', voiceModel: '', voice: '',
      operations: Object.freeze(['understand', 'complete', 'relay']), secret: hold(read('HIGHERED_AI_AIROUTER_TOKEN')),
      agreement: readAgreement(read, 'HIGHERED_AI_AIROUTER_', 'airouter', issues),
    })
  }

  const byRole = { primary: direct('primary'), backup: direct('backup'), airouter: airouter() }

  const requested = read('HIGHERED_AI_ORDER')
  let order = [...DEFAULT_ORDER]
  if (requested) {
    order = []
    for (const token of requested.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean)) {
      if (!CONNECTION_ROLES.includes(token)) issues.push(`HIGHERED_AI_ORDER names “${token}”, which is not primary, backup or airouter.`)
      else if (!order.includes(token)) order.push(token)
    }
    if (!order.length) order = [...DEFAULT_ORDER]
  }
  const connections = order.map((role) => byRole[role]).filter(Boolean)

  const coverage = Object.fromEntries(OPERATIONS.map((operation) => [operation, connections.filter((item) => item.operations.includes(operation)).map((item) => item.role)]))
  const warnings = []
  if (!connections.length) warnings.push('No model is configured, so requests are read by the built-in rules only and speech is unavailable.')
  else {
    if (!coverage.transcribe.length) warnings.push('No connection has a speech model, so spoken requests cannot be transcribed.')
    if (!coverage.speak.length) warnings.push('No connection has a voice model, so replies cannot be spoken.')
    if (!connections.some((item) => item.kind === 'direct' && item.role === 'backup')) warnings.push('There is no backup model; if the primary fails, the built-in rules answer.')
    const [first, second] = [byRole.primary, byRole.backup]
    if (first && second && first.baseUrl === second.baseUrl && first.model === second.model && first.speechModel === second.speechModel) warnings.push('The backup is the same endpoint and model as the primary, so it will not help if that service is down.')
    const unagreed = connections.filter((item) => !item.agreement).map((item) => item.role)
    if (unagreed.length) warnings.push(`${unagreed.join(', ')} ${unagreed.length > 1 ? 'have' : 'has'} no recorded agreement, so no one's free text is sent to ${unagreed.length > 1 ? 'them' : 'it'}; requests are read by the built-in rules instead.`)
  }

  return Object.freeze({
    order: Object.freeze(order),
    connections: Object.freeze(connections),
    coverage: Object.freeze(coverage),
    issues: Object.freeze(issues),
    warnings: Object.freeze(warnings),
    timeoutMs: positiveInt(read('HIGHERED_AI_TIMEOUT_MS'), DEFAULT_TIMEOUT_MS),
    maxAudioBytes: positiveInt(read('HIGHERED_AI_MAX_AUDIO_BYTES'), DEFAULT_MAX_AUDIO_BYTES),
  })
}

/** What an operator may see: the host, the models and what each connection can do. Never a key or a path. */
export const describeModelConfig = (config) => ({
  order: [...config.order],
  connections: config.connections.map((item) => ({
    role: item.role,
    kind: item.kind,
    host: new URL(item.baseUrl).host,
    model: item.kind === 'airouter' ? 'chosen by AIRouter' : item.model || null,
    tiers: { ...(item.tiers || {}) },
    speechModel: item.speechModel || null,
    voiceModel: item.voiceModel || null,
    agreement: item.agreement ? { reference: item.agreement.reference, reviewBy: item.agreement.reviewBy } : null,
    operations: [...item.operations],
    keyConfigured: item.secret() !== '',
  })),
  coverage: Object.fromEntries(Object.entries(config.coverage).map(([key, value]) => [key, [...value]])),
  issues: [...config.issues],
  warnings: [...config.warnings],
})
