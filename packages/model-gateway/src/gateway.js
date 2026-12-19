import { agreementCurrent, describeModelConfig } from './config.js'
import { freeTextSensitivity, minimizeFreeText } from '../../../src/contracts/ai-context.js'
import { ADAPTERS, AUDIO_MIME_TYPES, ProviderError } from './protocols.js'
import { buildExplainRequest, normalizeFacts, normalizeSources, parseExplanation } from './explain.js'
import { MAX_TEXT, buildUnderstandRequest, matchByExamples, normalizeCatalog, parseUnderstanding, redactText } from './understand.js'

/**
 * The gateway for speech and text. A request goes to the first configured
 * connection that can do the operation; if that fails it goes to the next, and
 * the answer says which one answered and whether it was not the first choice.
 * A connection that fails is rested for a while so a dead provider is not
 * retried on every request. Provider failures never throw: they come back as
 * `{ ok: false, code }`.
 *
 * Operations: transcribe (speech to text), understand (text to the service it
 * is for), complete (text in, text out), speak (text to speech).
 *
 * A person's free text (what they typed or said) goes only to a connection with a
 * current agreement (config.js); the others are skipped, and with none left the
 * answer is AI_AGREEMENT_REQUIRED. Free text that mentions a restricted matter is
 * never sent: understand answers it with the built-in reader, and complete
 * refuses it with AI_SENSITIVE_TEXT. Consent is checked by the caller.
 */
const MAX_SPOKEN = 1000
const REST_MS = Object.freeze({ auth: 10 * 60_000, rate_limited: 60_000, server: 60_000, timeout: 30_000, unreachable: 30_000, bad_response: 30_000, bad_request: 0 })

const clean = (value, limit) => String(value ?? '').replace(/[^\p{L}\p{N} .,&/'()-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
const fail = (code, message, route = null) => ({ ok: false, code, message, route })

const toBytes = (audio) => {
  if (audio instanceof Uint8Array) return audio
  if (typeof audio === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return new Uint8Array(Buffer.from(audio, 'base64'))
  return null
}

/**
 * `maskingRules` is the college's own masking rules, derived from its data dictionary (see ai-context.js and the platform
 * server): a function returning them, or a list. The delivered rules are always applied; these are added, so a rule that is
 * missing or fails to load can never mean no masking. `setMaskingRules` lets the server that owns the dictionary supply them
 * after the gateway is built.
 */
export const createModelGateway = ({ config, fetch = globalThis.fetch, now = () => Date.now(), maskingRules = () => [] } = {}) => {
  if (!config?.connections) throw new TypeError('createModelGateway needs a config from resolveModelConfig.')
  const io = { fetch, timeoutMs: config.timeoutMs }
  let provider = maskingRules
  /** The college's rules right now; a provider that throws or returns anything but a list gives none, and the delivered rules still apply. */
  const rules = () => {
    try {
      const value = typeof provider === 'function' ? provider() : provider
      return Array.isArray(value) ? value : []
    } catch { return [] }
  }
  const resting = new Map()

  const today = () => new Date(now()).toISOString().slice(0, 10)

  const run = async (operation, attempt, { freeText = false } = {}) => {
    const able = config.connections.filter((item) => item.operations.includes(operation))
    if (!able.length) return fail('AI_NOT_CONFIGURED', `No model is configured for ${operation}.`)
    const day = today()
    const candidates = freeText ? able.filter((item) => agreementCurrent(item, day)) : able
    const unagreed = able.filter((item) => !candidates.includes(item)).map((item) => ({ connection: item.role, ok: false, skipped: 'no_agreement' }))
    if (!candidates.length) {
      return fail('AI_AGREEMENT_REQUIRED', 'No model provider has a current agreement for free text, so it was not sent.', { connection: null, kind: null, fallbackUsed: false, attempts: unagreed })
    }
    const ready = candidates.filter((item) => (resting.get(item.role)?.until ?? 0) <= now())
    // Everything is resting: try anyway, so one bad minute does not become a permanent outage.
    const tryOrder = ready.length ? ready : candidates
    const attempts = [...unagreed, ...candidates.filter((item) => !tryOrder.includes(item)).map((item) => ({ connection: item.role, ok: false, skipped: 'resting' }))]
    for (const connection of tryOrder) {
      try {
        const data = await attempt(connection)
        resting.delete(connection.role)
        attempts.push({ connection: connection.role, ok: true })
        return {
          ok: true,
          data,
          route: { connection: connection.role, kind: connection.kind, fallbackUsed: connection !== candidates[0], attempts },
        }
      } catch (error) {
        const code = error instanceof ProviderError ? error.code : 'unreachable'
        const rest = REST_MS[code] ?? 30_000
        if (rest) resting.set(connection.role, { until: now() + rest, code })
        attempts.push({ connection: connection.role, ok: false, code })
      }
    }
    return fail('AI_UNAVAILABLE', 'No model could answer.', { connection: null, kind: null, fallbackUsed: true, attempts })
  }

  /**
   * Text in, text out. Set `freeText` when `user` carries what a person typed: then only a connection with a current
   * agreement receives it, a restricted matter is refused, and identifiers, amounts and titled names are masked.
   */
  const complete = async ({ system, user, task, preferredModel, freeText = false } = {}) => {
    if (typeof system !== 'string' || typeof user !== 'string' || !user.trim()) return fail('AI_INPUT_INVALID', 'Send a system prompt and a user message.')
    if (freeText && freeTextSensitivity(user) === 'restricted') return fail('AI_SENSITIVE_TEXT', 'The text mentions a restricted matter, so it is not sent to a model.')
    const sent = freeText ? minimizeFreeText(user, { names: false, rules: rules() }) : user
    return run('complete', (connection) => ADAPTERS[connection.kind].complete(connection, { system, user: sent, task, preferredModel }, io), { freeText })
  }

  /**
   * A complete AIRouter request, minimized by the caller, to AIRouter itself. Only an AIRouter connection can do this,
   * so a server without one answers AI_NOT_CONFIGURED and the caller keeps its local answer. The token stays here.
   */
  const relay = async ({ request } = {}) => {
    if (!request || typeof request !== 'object' || Array.isArray(request)) return fail('AI_INPUT_INVALID', 'Send the request as an object.')
    // The request is minimized by the caller (ai-context), history included, but it is still a person's text.
    const done = await run('relay', (connection) => ADAPTERS[connection.kind].relay(connection, { body: request }, io), { freeText: true })
    return done.ok ? { ...done, data: done.data.body } : done
  }

  /**
   * A short explanation of one screen from the services the platform says the person may read. No typed text is sent: only the
   * screen name and those labels. The answer is text and the ids it used, or a failure the caller turns into "not available".
   */
  const explain = async ({ screen, sources, facts, language, preferredModel } = {}) => {
    const known = normalizeSources(sources)
    if (!clean(screen, 80) || !known.length) return fail('AI_INPUT_INVALID', 'Send the screen and the sources to explain it from.')
    const request = buildExplainRequest({ screen, sources: known, facts: normalizeFacts(facts, known), language })
    const done = await run('complete', (connection) => ADAPTERS[connection.kind].complete(connection, { ...request, preferredModel }, io))
    if (!done.ok) return done
    const reading = parseExplanation(done.data.text, known)
    return reading ? { ok: true, data: reading, route: done.route } : fail('AI_UNAVAILABLE', 'The model did not give a usable explanation.', done.route)
  }

  const transcribe = async ({ audio, mime, language } = {}) => {
    if (!AUDIO_MIME_TYPES.includes(mime)) return fail('AI_INPUT_INVALID', `Audio must be one of ${AUDIO_MIME_TYPES.join(', ')}.`)
    const bytes = toBytes(audio)
    if (!bytes || !bytes.length) return fail('AI_INPUT_INVALID', 'Send the audio as bytes or base64.')
    if (bytes.length > config.maxAudioBytes) return fail('AI_INPUT_INVALID', `Audio is larger than ${config.maxAudioBytes} bytes.`)
    const lang = typeof language === 'string' && /^[a-z]{2,3}$/.test(language) ? language : undefined
    const done = await run('transcribe', (connection) => ADAPTERS[connection.kind].transcribe(connection, { bytes, mime, language: lang }, io), { freeText: true })
    return done.ok ? { ...done, data: { text: done.data.text, language: done.data.language } } : done
  }

  const speak = async ({ text, voice } = {}) => {
    const spoken = typeof text === 'string' ? text.trim().slice(0, MAX_SPOKEN) : ''
    if (!spoken) return fail('AI_INPUT_INVALID', 'Send the text to speak.')
    const done = await run('speak', (connection) => ADAPTERS[connection.kind].speak(connection, { text: spoken, voice: typeof voice === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(voice) ? voice : undefined }, io))
    return done.ok ? { ...done, data: { audio: Buffer.from(done.data.bytes).toString('base64'), mime: done.data.mime, bytes: done.data.bytes.length } } : done
  }

  /**
   * Text to a service. With a model the choice is the model's, checked against the catalog; without one
   * (not configured, `useModel: false`, or every model failed) the built-in reader chooses by the services'
   * own examples. Either way the answer is a suggestion.
   */
  const understand = async ({ text, catalog, useModel = true, preferredModel } = {}) => {
    const asked = typeof text === 'string' ? text.trim() : ''
    if (!asked || asked.length > MAX_TEXT) return fail('AI_INPUT_INVALID', `Send between 1 and ${MAX_TEXT} characters.`)
    const services = normalizeCatalog(catalog)
    if (!services.length) return fail('AI_INPUT_INVALID', 'Send the services to choose from.')
    let trail = null
    const restricted = freeTextSensitivity(asked) === 'restricted'
    if (restricted) {
      // Never sent: the built-in reader answers, and the route says why no model was asked.
      return { ok: true, data: matchByExamples(asked, services), route: { connection: 'rules', kind: 'rules', fallbackUsed: false, withheld: 'restricted_text', attempts: [] } }
    }
    if (useModel && config.connections.some((item) => item.operations.includes('understand'))) {
      const request = buildUnderstandRequest({ text: asked, catalog: services, rules: rules() })
      const done = await run('understand', (connection) => ADAPTERS[connection.kind].complete(connection, { ...request, task: 'nlp', preferredModel }, io), { freeText: true })
      trail = done.route
      if (done.ok) {
        const reading = parseUnderstanding(done.data.text, services)
        if (reading) return { ok: true, data: reading, route: done.route }
        trail = { ...done.route, attempts: [...done.route.attempts, { connection: done.route.connection, ok: false, code: 'bad_response' }] }
      }
    }
    return { ok: true, data: matchByExamples(asked, services), route: { connection: 'rules', kind: 'rules', fallbackUsed: Boolean(trail), attempts: trail?.attempts ?? [] } }
  }

  /** Speech or text in, a chosen service out. */
  const route = async ({ text, audio, mime, language, catalog, useModel = true, preferredModel } = {}) => {
    let spoken = null
    let said = text
    if (audio !== undefined && audio !== null) {
      const heard = await transcribe({ audio, mime, language })
      if (!heard.ok) return heard
      spoken = heard
      said = heard.data.text
      if (!said) return fail('AI_INPUT_INVALID', 'No speech was heard in the audio.', heard.route)
    }
    const read = await understand({ text: said, catalog, useModel, preferredModel })
    if (!read.ok) return read
    return { ok: true, data: { transcript: spoken ? said : null, understanding: read.data }, route: { transcribe: spoken?.route ?? null, understand: read.route } }
  }

  return Object.freeze({
    transcribe, speak, understand, complete, relay, route, explain,
    setMaskingRules(next) { provider = next },
    /** What an operator may see: the connections, what each can do, and which are resting and why. */
    status: () => ({
      ...describeModelConfig(config),
      resting: [...resting].filter(([, value]) => value.until > now()).map(([role, value]) => ({ connection: role, code: value.code, secondsLeft: Math.ceil((value.until - now()) / 1000) })),
    }),
  })
}

/**
 * Adapts the gateway to anything that wants `propose(request) => text`, such as the
 * report designer. The request is sent as JSON; the instructions become the system prompt.
 */
export const asProposer = (gateway, { system = 'Follow the instructions and reply with one JSON object only.' } = {}) => async (request) => {
  const { instructions, preferredModel, task, ...rest } = request || {}
  const done = await gateway.complete({
    system: Array.isArray(instructions) ? `${system} ${instructions.join(' ')}` : system,
    user: JSON.stringify(rest),
    task,
    preferredModel,
    freeText: true,
  })
  if (!done.ok) throw new Error(done.message)
  return done.data.text
}

export { redactText }
